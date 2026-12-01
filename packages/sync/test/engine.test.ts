// 共通シナリオに載せない PC だけの決まり(同時実行・lease)と、定数の表。置き場は偽の Drive(fakeDrive.ts)
import { readFileSync } from 'node:fs'
import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import { LogStore, UserOps, type SqlDb } from '../../logstore/src/index'
import * as S from '../src/index'
import { FAKE_DRIVE_TOKEN, FakeDrive } from './fakeDrive'

const migrations = (await import('node:fs')).readdirSync(new URL('../../logstore/migrations/', import.meta.url)).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(new URL(`../../logstore/migrations/${f}`, import.meta.url), 'utf-8'))
const SQL = await initSqlJs()

function newDb(): SqlDb {
  const db = new SQL.Database()
  for (const m of migrations) db.exec(m)
  const conv = (sql: string) => sql.replace(/\$(\d+)/g, '?$1')
  return {
    async execute(sql, params = []) {
      db.run(conv(sql), params as initSqlJs.BindParams)
    },
    async select<T>(sql: string, params: unknown[] = []) {
      const st = db.prepare(conv(sql))
      st.bind(params as initSqlJs.BindParams)
      const rows: T[] = []
      while (st.step()) rows.push(st.getAsObject() as T)
      st.free()
      return rows
    },
    async batch(statements) {
      db.exec('BEGIN')
      try {
        for (const s of statements) db.run(conv(s.sql), (s.params ?? []) as initSqlJs.BindParams)
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
  }
}

const thread = (key: string) => ({ connectorId: '2ch-compat', boardUrl: 'https://a.5ch.io/x/', key, title: `t${key}`, postCount: 0, order: 0 })

/** 変更の一覧(changes.list)の要求か。確認(changes/startPageToken)は数えない */
const isPull = (r: S.SyncRequest) => r.method === 'GET' && /\/changes\?/.test(r.url)

function setup(o: { lease?: string; db?: SqlDb; now?: () => number; drive?: FakeDrive; /** Drive は端末ごとのファイルに書くので、同じ置き場を使う 2 台目は別の ID にする */ deviceId?: string; wrap?: (t: S.SyncTransport) => S.SyncTransport; onRequest?: (r: S.SyncRequest) => void; adapters?: (db: SqlDb) => S.SyncAdapter[] } = {}) {
  let now = 1_800_000_000_000
  const clock = o.now ?? (() => now)
  const drive = o.drive ?? new FakeDrive(clock)
  const db = o.db ?? newDb()
  let material: S.SyncKeyMaterial | null = null
  const base: S.SyncTransport = {
    async send(req) {
      o.onRequest?.(req)
      return drive.handle({ method: req.method, url: req.url, headers: req.headers, body: req.body })
    },
  }
  const transport = o.wrap ? o.wrap(base) : base
  const engine = new S.SyncEngine({
    db,
    keyStore: { load: async () => material, save: async (v) => void (material = v), clear: async () => void (material = null) },
    remote: S.driveRemote({ transport, accessToken: async () => FAKE_DRIVE_TOKEN }),
    adapters: o.adapters?.(db) ?? [new S.FavoriteThreadAdapter(db, (u) => ({ boardUrl: u, connectorId: '2ch-compat' }))],
    now: clock,
    newDeviceId: () => o.deviceId ?? 'dev',
    leaseOwner: o.lease,
  })
  return { engine, db, drive, store: new LogStore(db), advance: (ms: number) => (now += ms), setKeys: (m: S.SyncKeyMaterial) => (material = m) }
}

const K = new Uint8Array(32).fill(7)

describe('sync-config.json', () => {
  const cfg = JSON.parse(readFileSync(new URL('../../conformance/sync-config.json', import.meta.url), 'utf-8'))
  it('定数が表と同じ', () => {
    for (const [k, v] of Object.entries(cfg.constants)) expect((S as unknown as Record<string, unknown>)[k], k).toBe(v)
  })
  it.each(cfg.backoff as { attempt: number; jitter: number; ms: number }[])('待ち時間 $attempt $jitter', (c) => {
    expect(S.backoffDelayMs(c.attempt, c.jitter)).toBe(c.ms)
  })
})

describe('同時実行の防止', () => {
  it('走っている間のきっかけは「もう 1 周」にまとまり、通信が重ならない', async () => {
    let release: () => void = () => {}
    let gate: Promise<void> | null = new Promise((r) => (release = r))
    let active = 0
    let peak = 0
    let pulls = 0
    const s = setup({
      wrap: (t) => ({
        async send(req) {
          active++
          peak = Math.max(peak, active)
          if (isPull(req)) pulls++
          if (gate) await gate
          const r = await t.send(req)
          active--
          return r
        },
      }),
    })
    await s.engine.pair(K)
    const first = s.engine.runCycle({ manual: true })
    const others = [s.engine.runCycle({ manual: true }), s.engine.runCycle({ manual: true }), s.engine.runCycle({ manual: true })]
    await new Promise((r) => setTimeout(r, 0))
    gate = null
    release()
    await Promise.all([first, ...others])
    expect(peak).toBe(1)
    // 初回の周と、まとまった 1 周だけ読む(4 つのきっかけで 4 周にはならない)
    expect(pulls).toBeLessThanOrEqual(2)
  })

  it('別の起動が lease を持っている間は動かず、期限が切れたら動く', async () => {
    const db = newDb()
    let now = 1_800_000_000_000
    const drive = new FakeDrive(() => now)
    const a = setup({ db, lease: 'a', now: () => now, drive })
    const b = setup({ db, lease: 'b', now: () => now, drive })
    await a.engine.pair(K)
    b.setKeys({ k: K, deviceId: 'dev' })
    expect((await a.engine.runCycle({ manual: true })).state).toBe('idle')
    const r = await b.engine.runCycle({ manual: true })
    expect(r.skipped).toBe('lease')
    now += S.LEASE_MS + 1
    expect((await b.engine.runCycle({ manual: true })).state).toBe('idle')
    expect((await a.engine.runCycle({ manual: true })).skipped).toBe('lease')
  })

  it('pull は自動のきっかけなら 10 秒あける。手動は例外', async () => {
    let pulls = 0
    const s = setup({ onRequest: (r) => void (isPull(r) && pulls++) })
    await s.engine.pair(K)
    await s.engine.runCycle({ manual: true })
    pulls = 0
    await s.engine.runCycle()
    expect(pulls).toBe(0)
    s.advance(S.PULL_MIN_GAP_MS)
    await s.engine.runCycle()
    expect(pulls).toBe(1)
    await s.engine.runCycle({ manual: true })
    expect(pulls).toBe(2)
  })

  it('適用と利用者の操作が入れ違っても、後の操作が勝って手元が揃う', async () => {
    const db = newDb()
    let now = 1_800_000_000_000
    const drive = new FakeDrive(() => now)
    const other = setup({ now: () => now, drive, deviceId: 'other' })
    await other.engine.pair(K)
    await new UserOps(other.store).favoriteThreadAdd(thread('1'), now)
    await other.engine.runCycle({ manual: true })
    now += 1000
    // 適用の直前に、利用者が同じスレを足してすぐ外した
    let interfered = false
    const wrapped: SqlDb = {
      ...db,
      select: db.select,
      execute: db.execute,
      async batch(st) {
        if (!interfered && st.some((x) => x.sql.includes('INSERT OR IGNORE INTO favorite_threads'))) {
          interfered = true
          await new UserOps(new LogStore(db)).favoriteThreadRemove(thread('1'), now)
        }
        return db.batch(st)
      },
    }
    const me = setup({ db: wrapped, now: () => now, drive })
    await me.engine.pair(K)
    await me.engine.runCycle({ manual: true })
    expect(interfered).toBe(true)
    // 入れ違いの直後は適用が行を書く。次の周で操作が処理され、全端末で消える
    now += 1000
    await me.engine.runCycle({ manual: true })
    now += 1000
    await other.engine.runCycle({ manual: true })
    expect(await me.store.listFavoriteThreads()).toEqual([])
    expect(await other.store.listFavoriteThreads()).toEqual([])
  })
})

describe('既読の送信待ち', () => {
  it('読んでから消すまでの間に既読が進んでも、進んだ値を送らずに消さない', async () => {
    const db = newDb()
    const resolve = (u: string) => ({ boardUrl: u, connectorId: '2ch-compat' })
    const t = thread('1')
    let interfere = false
    const wrapped: SqlDb = {
      ...db,
      execute: db.execute,
      batch: db.batch,
      async select<T>(sql: string, params?: unknown[]) {
        const rows = await db.select<T>(sql, params)
        // drain が送信待ちを読んだ直後に、スクロールで同じスレの既読が進む
        if (interfere && sql.includes('FROM sync_ops WHERE op IN')) {
          interfere = false
          await new UserOps(new LogStore(db)).markRead(t, 80, 1_800_000_000_500)
        }
        return rows
      },
    }
    const s = setup({ db: wrapped, adapters: (d) => S.historyAdapters(d, { resolve, retentionDays: () => 0, newResetId: () => 'r' }) })
    await s.engine.pair(K)
    await s.engine.runCycle({ manual: true })
    await db.execute('INSERT INTO threads (board_url, key, connector_id, title) VALUES ($1, $2, $3, $4)', [t.boardUrl, t.key, '2ch-compat', 't1'])
    await new UserOps(new LogStore(db)).markRead(t, 50, 1_800_000_000_000)
    interfere = true
    await s.engine.runCycle({ manual: true })
    expect(interfere).toBe(false)
    expect(await db.select('SELECT num FROM sync_ops')).toEqual([])
    const [dev] = await db.select<{ payload: string }>("SELECT payload FROM sync_records WHERE kind = 'read_dev'")
    expect((JSON.parse(dev.payload) as { body: { pos: number } }).body.pos).toBe(80)
  })
})

describe('通信の口', () => {
  it('要求の本文に平文を載せない。トークンはヘッダーだけ', async () => {
    const bodies: string[] = []
    const s = setup({ onRequest: (r) => void (r.body && bodies.push(r.body)) })
    await s.engine.pair(K)
    await new UserOps(s.store).favoriteThreadAdd({ ...thread('1'), title: 'ひみつのスレタイ' }, 1)
    await s.engine.runCycle({ manual: true })
    const all = bodies.join('\n')
    expect(all).toContain('ciphertext')
    expect(all).not.toContain('ひみつ')
    expect(all).not.toContain('a.5ch.io')
    expect(all).not.toContain(S.toHex(S.deriveKeys(K).auth_token))
  })
})

describe('送信の結果', () => {
  it('version の並びの判定', () => {
    const ok = (v: number[]) => v.map((version) => ({ status: 200, version }))
    expect(S.pushedRun(ok([4, 3, 5]), 3, 2)).toBe(5)
    expect(S.pushedRun(ok([3]), 1, 2)).toBe(3)
    expect(S.pushedRun(ok([3, 5]), 2, 2)).toBeNull()
    expect(S.pushedRun(ok([4]), 1, 2)).toBeNull()
    expect(S.pushedRun(ok([3]), 2, 2)).toBeNull()
    expect(S.pushedRun([{ status: 200, version: 3 }, { status: 409 }], 2, 2)).toBeNull()
    expect(S.pushedRun([], 0, 2)).toBeNull()
  })
})
