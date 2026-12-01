// 自動の同期を本物のエンジンと偽の Drive でつなぐ。偽の時計で進め、要求を数える
import { describe, expect, it } from 'vitest'
import { LogStore, UserOps } from '../../logstore/src/index'
import * as S from '../src/index'
import { FAKE_DRIVE_TOKEN, FakeDrive } from './fakeDrive'
import { testDb } from './scenarioRunner'

const K = new Uint8Array(32).fill(7)
const K2 = new Uint8Array(32).fill(9)
const BOARD = 'https://a.5ch.io/x/'
const thread = (key: string) => ({ connectorId: '2ch-compat', boardUrl: BOARD, key, title: `t${key}`, postCount: 0, order: 0 })
const tick = async () => {
  for (let i = 0; i < 400; i++) await Promise.resolve()
}

class Clock {
  now = 1_800_000_000_000
  private seq = 0
  timers = new Map<number, { at: number; f: () => void }>()
  setTimer = (f: () => void, ms: number) => {
    this.timers.set(++this.seq, { at: this.now + ms, f })
    return this.seq
  }
  clearTimer = (t: unknown) => void this.timers.delete(t as number)
  async advance(ms: number) {
    const end = this.now + ms
    for (;;) {
      const next = [...this.timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
      if (!next) break
      this.timers.delete(next[0])
      this.now = next[1].at
      next[1].f()
      await new Promise((r) => setImmediate(r))
      await tick()
    }
    this.now = end
    await new Promise((r) => setImmediate(r))
  }
}

/** Google の部品の偽物。ログインは通り、トークンは偽の Drive のものを返す */
function fakeAuth(transport: S.SyncTransport): S.DriveAuth {
  return {
    unavailable: async () => null,
    login: async () => ({ account: 'acct-1' }),
    account: async () => ({ account: 'acct-1', email: 'a@example.test' }),
    forget: async () => undefined,
    revoke: async () => undefined,
    pairingToken: async () => 'rt-1',
    adopt: async () => ({ account: 'acct-1', email: 'a@example.test' }),
    remote: S.driveRemote({ transport, accessToken: async () => FAKE_DRIVE_TOKEN }),
  }
}

function device(name: string, clock: Clock, drive: FakeDrive, idleStops: boolean, wrap?: (t: S.SyncTransport) => S.SyncTransport) {
  const db = testDb()
  let material: S.SyncKeyMaterial | null = null
  const requests: string[] = []
  const base: S.SyncTransport = {
    async send(req) {
      const res = drive.handle({ method: req.method, url: req.url, headers: req.headers, body: req.body })
      requests.push(`${req.method} ${new URL(req.url).pathname} ${res.status}`)
      return res
    },
  }
  const transport = wrap ? wrap(base) : base
  const store = new LogStore(db)
  const resolve = (u: string) => ({ boardUrl: u, connectorId: '2ch-compat' })
  const adapters = [new S.PostAdapter(db, resolve), ...S.historyAdapters(db, { resolve, retentionDays: () => 0, newResetId: () => `r${name}` })]
  const keyStore: S.SyncKeyStore = { load: async () => material, save: async (v) => void (material = v), clear: async () => void (material = null) }
  const ctl = new S.SyncController({
    db,
    keyStore,
    drive: fakeAuth(transport),
    adapters,
    now: () => clock.now,
    keyHint: () => material !== null,
  })
  const scheduler = new S.SyncScheduler({
    now: () => clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    enabled: () => ctl.autoEnabled(),
    cycle: (reason) => ctl.autoCycle(reason),
    check: () => ctl.autoCheck(),
    hasChanges: () => ctl.hasChanges(),
    pace: () => ctl.pace(),
    idleStops,
  })
  const engine = new S.SyncEngine({ db, keyStore, remote: S.driveRemote({ transport, accessToken: async () => FAKE_DRIVE_TOKEN }), adapters, now: () => clock.now, newDeviceId: () => name })
  return { db, store, ops: new UserOps(store), ctl, scheduler, engine, requests, material: () => material }
}

async function open(store: LogStore, key: string) {
  await store.db.execute('INSERT OR IGNORE INTO threads (board_url, key, connector_id, title) VALUES ($1, $2, $3, $4)', [BOARD, key, '2ch-compat', `t${key}`])
}

describe('自動の同期', () => {
  it('裏では要求を出さない', async () => {
    const clock = new Clock()
    const drive = new FakeDrive(() => clock.now)
    const a = device('pc', clock, drive, true)
    await a.engine.pair(K)
    await a.engine.runCycle({ manual: true })
    await a.scheduler.foreground()
    await a.scheduler.background()
    a.requests.length = 0
    await clock.advance(3_600_000)
    expect(a.requests).toEqual([])
    expect(clock.timers.size).toBe(0)
  })

})

describe('leave と周回の排他', () => {
  it('周の途中で別の領域へ移っても、古い領域の受信が混ざらない', async () => {
    const clock = new Clock()
    const drive = new FakeDrive(() => clock.now)
    const other = device('old', clock, drive, false)
    await other.engine.pair(K)
    await open(other.store, '9')
    await other.ops.markRead(thread('9'), 3, clock.now)
    await other.engine.runCycle({ manual: true })

    let release: (() => void) | null = null
    let holding = false
    const a = device('pc', clock, drive, false, (t) => ({
      async send(req) {
        const res = await t.send(req)
        if (holding && req.url.includes('/changes')) {
          holding = false
          await new Promise<void>((r) => (release = r))
        }
        return res
      },
    }))
    await a.engine.pair(K)
    holding = true
    const running = a.engine.runCycle({ manual: true })
    for (let i = 0; i < 50 && !release; i++) await new Promise((r) => setImmediate(r))
    expect(release).not.toBeNull()
    const leaving = a.engine.leave()
    await tick()
    ;(release as unknown as () => void)()
    await running
    await leaving
    expect(await a.db.select('SELECT record_id FROM sync_records')).toEqual([])
    expect(await a.db.select('SELECT key FROM sync_state')).toEqual([])
    await a.engine.pair(K2)
    await a.engine.runCycle({ manual: true })
    expect(await a.db.select('SELECT record_id FROM sync_records')).toEqual([])
    expect(await a.db.select('SELECT read_no FROM threads')).toEqual([])
  })

  it('周の後の leave で 2 周目が走らない', async () => {
    const clock = new Clock()
    const drive = new FakeDrive(() => clock.now)
    const a = device('pc', clock, drive, false)
    await a.engine.pair(K)
    const first = a.engine.runCycle({ manual: true })
    void a.engine.runCycle({ manual: true })
    await a.engine.leave()
    await first
    expect(a.engine.state).toBe('off')
    expect(await a.db.select('SELECT key FROM sync_state')).toEqual([])
    expect(a.material()).toBeNull()
  })
})
