//! メインの窓の位置と大きさを、データフォルダに覚える。
//! tauri-plugin-window-state は置き場が決め打ちで、ZIP 版の data\ に置けないので自前で持つ。
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::{Manager, PhysicalPosition, PhysicalSize, WebviewWindow, WindowEvent};

const FILE: &str = "window-state.json";
const SAVE_DELAY: Duration = Duration::from_millis(500);
const MIN_WIDTH: u32 = 400;
const MIN_HEIGHT: u32 = 300;
/// 画面の外に消えないよう、窓の上の帯がこれだけ見えていること
const VISIBLE_WIDTH: i64 = 100;
const VISIBLE_HEIGHT: i64 = 40;

#[derive(serde::Serialize, serde::Deserialize, Clone, Copy, PartialEq, Debug)]
struct Saved {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    maximized: bool,
}

#[derive(Clone, Copy)]
struct Area {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

/// 窓の上の帯が、どれかの画面に十分見えるか(外した画面に置いたままだと、窓を見失う)
fn reachable(s: &Saved, screens: &[Area]) -> bool {
    screens.iter().any(|a| {
        let overlap = |start: i32, len: u32, other: i32, other_len: u32| {
            let from = i64::from(start).max(i64::from(other));
            let to = (i64::from(start) + i64::from(len)).min(i64::from(other) + i64::from(other_len));
            to - from
        };
        let band = (s.height as i64).min(VISIBLE_HEIGHT) as u32;
        overlap(s.x, s.width, a.x, a.width) >= VISIBLE_WIDTH && overlap(s.y, band, a.y, a.height) >= i64::from(band)
    })
}

fn usable(s: &Saved, screens: &[Area]) -> bool {
    s.width >= MIN_WIDTH && s.height >= MIN_HEIGHT && reachable(s, screens)
}

fn path_of(window: &WebviewWindow) -> Option<PathBuf> {
    Some(crate::data_dir(window.app_handle()).ok()?.join(FILE))
}

fn read(path: &Path) -> Option<Saved> {
    serde_json::from_slice(&std::fs::read(path).ok()?).ok()
}

/// 途中で落ちても壊れたファイルを残さない
fn write(path: &Path, s: &Saved) {
    let Ok(json) = serde_json::to_vec(s) else { return };
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let tmp = path.with_extension("tmp");
    if std::fs::write(&tmp, json).is_ok() {
        let _ = std::fs::rename(&tmp, path);
    }
}

/// 最大化した窓の形か(どれかの画面の幅いっぱい。Windows の枠なし窓の最大化は、画面より 8px ずつ外にはみ出した大きさになる)。
/// 最大化の途中は is_maximized がまだ false のまま、この形の Moved が先に届く。これを「元の大きさ」として覚えると、
/// 次の起動で元の大きさが画面いっぱいになり、最大化を解いても戻れない・最大化が効かないように見えた
/// 覚えの値だけで見るとき(どの画面か分からない): どれかの画面の幅以上なら最大化の形(枠なしの大きさは画面と同じ幅、前の版の枠込みは +16)
fn looks_maximized(width: u32, screens: &[Area]) -> bool {
    screens.iter().any(|a| width >= a.width)
}

/// 今の窓の形が最大化の形か(窓のある画面と比べる)。左上が画面の端かその外にあり、幅が画面いっぱい。
/// 画面の幅だけで見ると、2 つの画面で小さい方より広いふつうの窓まで最大化の形と見て、元の大きさを一度も覚えなくなる
/// (起動時の「最大化していた」のまま閉じて、次も最大化で開いていた)
fn is_maximized_shape(x: i32, y: i32, width: u32, monitor: &Area) -> bool {
    x <= monitor.x && y <= monitor.y && width >= monitor.width
}

fn screens_of(window: &WebviewWindow) -> Vec<Area> {
    window
        .available_monitors()
        .unwrap_or_default()
        .iter()
        .map(|m| Area { x: m.position().x, y: m.position().y, width: m.size().width, height: m.size().height })
        .collect()
}

/// 画面の使える範囲(タスクバーなどを除いた work area)
fn work_areas_of(window: &WebviewWindow) -> Vec<Area> {
    window
        .available_monitors()
        .unwrap_or_default()
        .iter()
        .map(|m| {
            let r = m.work_area();
            Area { x: r.position.x, y: r.position.y, width: r.size.width, height: r.size.height }
        })
        .collect()
}

/// 窓の左上がある画面(なければ最初の画面)
fn area_at<'a>(x: i32, y: i32, areas: &'a [Area]) -> Option<&'a Area> {
    areas
        .iter()
        .find(|a| x >= a.x && x < a.x + a.width as i32 && y >= a.y && y < a.y + a.height as i32)
        .or_else(|| areas.first())
}

/// 窓を画面の使える範囲に収める(タスクバーの裏に下の端が行かないように)。大きければ縮め、はみ出していれば中へ寄せる。
/// 0.1.15 までは覚えるときに枠込みの大きさ(outer)を使い、戻すときに枠なしの大きさ(inner)として当てていたので、
/// 起動のたびに 16px ずつ大きくなり、下の端(書き込み欄)がタスクバーの裏へ行っていた。その状態のファイルもここで直る
fn fit(s: Saved, work: &Area) -> Saved {
    let right = i64::from(work.x) + i64::from(work.width);
    let bottom = i64::from(work.y) + i64::from(work.height);
    let width = s.width.min(work.width);
    let height = s.height.min(work.height);
    let mut x = i64::from(s.x);
    let mut y = i64::from(s.y);
    if x + i64::from(width) > right {
        x = right - i64::from(width);
    }
    if y + i64::from(height) > bottom {
        y = bottom - i64::from(height);
    }
    x = x.max(i64::from(work.x));
    y = y.max(i64::from(work.y));
    Saved { x: x as i32, y: y as i32, width, height, maximized: s.maximized }
}

/// 覚えていた位置と大きさへ戻す(窓はまだ隠れている)。戻した値(元の大きさ。最大化していたなら maximized が true)を返す。
/// 最大化していたときは、元の大きさが使えなくても(画面の外・最大化の形で覚わっていた)最大化は戻す(元の大きさは既定の大きさに置き直す)。
/// 前は元の大きさの検査(usable)で先に抜けていたので、最大化の形(-8,-8。上の帯の見える幅が 40px に足りない)で覚わっていると
/// 大きさも最大化も戻らなかった
fn apply_saved(window: &WebviewWindow) -> Option<Saved> {
    let saved = path_of(window).and_then(|p| read(&p))?;
    let screens = screens_of(window);
    let rect = if saved.maximized && (looks_maximized(saved.width, &screens) || !usable(&saved, &screens)) {
        default_rect(window)
    } else if usable(&saved, &screens) {
        saved
    } else {
        return None;
    };
    // 画面の使える範囲(タスクバーを除く)に収める
    let works = work_areas_of(window);
    let rect = match area_at(rect.x, rect.y, &works) {
        Some(w) => fit(rect, w),
        None => rect,
    };
    // set_size は枠なしの大きさ(inner)を当てる。覚えるときも inner_size(capture)なので、起動のたびに大きくならない
    let _ = window.set_size(PhysicalSize::new(rect.width, rect.height));
    let _ = window.set_position(PhysicalPosition::new(rect.x, rect.y));
    Some(Saved { maximized: saved.maximized, ..rect })
}

/// 出したあとに、中身(枠を除いた部分)の実際の位置と大きさを読んで、画面の使える範囲(タスクバーを除く)からはみ出していれば直す。
/// 覚えた値は枠込みの位置 + 枠なしの大きさで、見えない枠が上下左右に何 px あるかは環境で違うので、戻した結果を見て合わせる。
/// 下や右にはみ出していれば上・左へ寄せ、寄せても入らなければ縮める。上・左にはみ出していれば中へ
fn fit_after_show(window: &WebviewWindow) {
    let (Ok(pos), Ok(size), Ok(outer)) = (window.inner_position(), window.inner_size(), window.outer_position()) else { return };
    let works = work_areas_of(window);
    let Some(work) = area_at(pos.x + size.width as i32 / 2, pos.y + 20, &works).copied() else { return };
    let visible = Saved { x: pos.x, y: pos.y, width: size.width, height: size.height, maximized: false };
    let fitted = fit(visible, &work);
    if fitted == visible {
        return;
    }
    // 位置は枠込みの左上で当てるので、中身の動いた分だけ動かす
    let dx = fitted.x - visible.x;
    let dy = fitted.y - visible.y;
    if fitted.width != visible.width || fitted.height != visible.height {
        let _ = window.set_size(PhysicalSize::new(fitted.width, fitted.height));
    }
    if dx != 0 || dy != 0 {
        let _ = window.set_position(PhysicalPosition::new(outer.x + dx, outer.y + dy));
    }
}

/// 出したあとに最大化する。効いていなければ少し待ってやり直す(出した直後の maximize が効かないことがある)
fn maximize_after_show(window: &WebviewWindow) {
    let _ = window.maximize();
    let w = window.clone();
    tauri::async_runtime::spawn(async move {
        for wait in [150u64, 600, 1500] {
            tokio::time::sleep(Duration::from_millis(wait)).await;
            if w.is_maximized().unwrap_or(true) {
                return;
            }
            let _ = w.maximize();
        }
    });
}

/// 最大化したまま覚えるものがないとき(初めての起動ですぐ最大化した)に使う、元に戻したときの大きさ(tauri.conf.json の既定と同じ)
const DEFAULT_WIDTH: u32 = 1280;
const DEFAULT_HEIGHT: u32 = 800;

/// 最大化中の窓の、元に戻したときの大きさの代わり: 既定の大きさを、今の画面の真ん中に置いたもの
fn default_rect(window: &WebviewWindow) -> Saved {
    let (x, y) = window
        .current_monitor()
        .ok()
        .flatten()
        .map(|m| {
            let p = m.position();
            let z = m.size();
            (p.x + (z.width as i32 - DEFAULT_WIDTH as i32).max(0) / 2, p.y + (z.height as i32 - DEFAULT_HEIGHT as i32).max(0) / 2)
        })
        .unwrap_or((0, 0));
    Saved { x, y, width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT, maximized: true }
}

/// 今の状態を current へ写す。最小化中は位置が画面の外の値になるので写さない。最大化中は元の大きさを残す。
/// 最大化中でまだ元の大きさを知らないとき(初めての起動ですぐ最大化した・覚え書きがなかった)は、既定の大きさを添えて
/// 「最大化していた」ことだけは覚える(前はここで何も書かず、最大化したまま閉じると次の起動で戻らなかった)
/// closing: 閉じると決まったとき(動きの途中ではないので、形の検査をせずに今の値をそのまま使う)
fn capture(window: &WebviewWindow, current: &Mutex<Option<Saved>>, closing: bool) -> Option<Saved> {
    if window.is_minimized().unwrap_or(false) {
        return None;
    }
    let mut slot = current.lock().ok()?;
    let maximized = window.is_maximized().unwrap_or(false);
    let next = if maximized {
        let mut s = (*slot).unwrap_or_else(|| default_rect(window));
        s.maximized = true;
        s
    } else {
        let p = window.outer_position().ok()?;
        // 大きさは枠なし(inner)で覚える。set_size が当てるのも inner なので、覚えた値をそのまま戻せる(outer で覚えると枠の分ずつ大きくなる)
        let z = window.inner_size().ok()?;
        // 最大化の途中(形は最大化、印はまだ)は、元の大きさとして覚えない(窓のある画面と比べる)
        if !closing {
            let on_screen = window.current_monitor().ok().flatten().map(|m| Area { x: m.position().x, y: m.position().y, width: m.size().width, height: m.size().height });
            if on_screen.is_some_and(|m| is_maximized_shape(p.x, p.y, z.width, &m)) {
                return None;
            }
        }
        Saved { x: p.x, y: p.y, width: z.width, height: z.height, maximized: false }
    };
    *slot = Some(next);
    Some(next)
}

/// 起動時に前回の位置と大きさへ戻して窓を出し、以後の変化を覚える。窓は tauri.conf.json で隠して作る(動いて見えないように)
pub fn setup(app: &tauri::AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return };
    let restored = apply_saved(&window);
    let _ = window.show();
    // 隠れている間の maximize は効かないことがあるので、出してから(効かなければやり直す)
    if restored.is_some_and(|s| s.maximized) {
        maximize_after_show(&window);
    } else if restored.is_some() {
        // 中身の実際の位置で、タスクバーの裏などにはみ出していないかを確かめて直す(出た直後と、画面の DPI が決まったあと)
        fit_after_show(&window);
        let w = window.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_millis(300)).await;
            if !w.is_maximized().unwrap_or(false) {
                fit_after_show(&w);
            }
        });
    }
    let Some(path) = path_of(&window) else { return };
    // 最大化中の「元の大きさ」は、戻した値から始める(置き直した既定の大きさを含む。ファイルの古い値を引き継がない)
    let current = Arc::new(Mutex::new(restored));
    if let Some(s) = restored {
        write(&path, &s);
    }
    let generation = Arc::new(AtomicU64::new(0));
    // 閉じると決まったあとの動き・大きさの変化は見ない。Windows は窓を壊す途中で「最大化を解いた大きさ」の Resized を送ってくるので、
    // それを拾うと最大化したまま閉じたのに maximized=false で上書きされ、次の起動で最大化に戻らなかった
    let closing = Arc::new(AtomicBool::new(false));
    let watched = window.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
            if closing.load(Ordering::SeqCst) {
                return;
            }
            let Some(next) = capture(&watched, &current, false) else { return };
            // 動かしている間は書かず、止まってから 1 回だけ書く
            let mine = generation.fetch_add(1, Ordering::SeqCst) + 1;
            let (generation, path) = (generation.clone(), path.clone());
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(SAVE_DELAY).await;
                if generation.load(Ordering::SeqCst) == mine {
                    write(&path, &next);
                }
            });
        }
        WindowEvent::CloseRequested { .. } => {
            closing.store(true, Ordering::SeqCst);
            if let Some(next) = capture(&watched, &current, true) {
                // 待っている書き込みは取り消し、今の状態を最後の 1 回として書く
                generation.fetch_add(1, Ordering::SeqCst);
                write(&path, &next);
            }
        }
        _ => {}
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Area = Area { x: 0, y: 0, width: 1920, height: 1080 };
    const SECOND: Area = Area { x: 1920, y: 0, width: 1280, height: 1024 };
    const fn saved(x: i32, y: i32) -> Saved {
        Saved { x, y, width: 1280, height: 800, maximized: false }
    }

    #[test]
    fn 画面の中なら戻す() {
        assert!(usable(&saved(100, 100), &[SCREEN]));
        assert!(usable(&saved(2000, 50), &[SCREEN, SECOND]));
    }

    #[test]
    fn 外した画面の位置には戻さない() {
        assert!(!usable(&saved(2000, 50), &[SCREEN]));
        assert!(!usable(&saved(-5000, 100), &[SCREEN]));
    }

    #[test]
    fn 上の帯が画面の外なら戻さない() {
        assert!(!usable(&saved(100, -200), &[SCREEN]));
        assert!(!usable(&saved(100, 1060), &[SCREEN]));
    }

    #[test]
    fn 右へはみ出しても帯が見えれば戻す() {
        assert!(usable(&saved(1800, 100), &[SCREEN]));
        assert!(!usable(&saved(1860, 100), &[SCREEN]));
    }

    #[test]
    fn 最大化の形は上の帯が足りず使えない_だから最大化は別に戻す() {
        // 本人の環境の値(2560x1440 の画面で最大化した枠なし窓)。usable では落ちる = 前はここで何も戻らなかった
        let polluted = Saved { x: -8, y: -8, width: 2576, height: 1408, maximized: true };
        assert!(!usable(&polluted, &[Area { x: 0, y: 0, width: 2560, height: 1440 }]));
        assert!(looks_maximized(polluted.width, &[Area { x: 0, y: 0, width: 2560, height: 1440 }]));
    }

    #[test]
    fn 最大化の形は元の大きさとして扱わない() {
        assert!(looks_maximized(2576, &[Area { x: 0, y: 0, width: 2560, height: 1440 }]));
        assert!(looks_maximized(1936, &[SCREEN, SECOND]));
        assert!(!looks_maximized(1280, &[SCREEN]));
        // 今の窓の形: 画面の端より内側から始まるふつうの窓は、幅が広くても最大化の形ではない(2 つ目の画面より広いだけの窓)
        assert!(is_maximized_shape(-8, -8, 1936, &SCREEN));
        assert!(!is_maximized_shape(100, 60, 1700, &SCREEN));
        assert!(!is_maximized_shape(1920, 0, 1296, &SECOND) || is_maximized_shape(1912, -8, 1296, &SECOND));
    }

    #[test]
    fn 画面の使える範囲に収める() {
        // タスクバー 40px の画面(work area は 1440-40)。下にはみ出した窓は上へ寄せ、大きすぎれば縮める
        let work = Area { x: 0, y: 0, width: 2560, height: 1400 };
        let drifted = Saved { x: 100, y: 300, width: 1296, height: 1216, maximized: false };
        assert_eq!(fit(drifted, &work), Saved { x: 100, y: 184, width: 1296, height: 1216, maximized: false });
        let huge = Saved { x: -8, y: -8, width: 3000, height: 2000, maximized: false };
        assert_eq!(fit(huge, &work), Saved { x: 0, y: 0, width: 2560, height: 1400, maximized: false });
        let fine = saved(100, 100);
        assert_eq!(fit(fine, &work), fine);
        // 2 つ目の画面の窓は、その画面の範囲で見る
        assert_eq!(area_at(2000, 50, &[SCREEN, SECOND]).map(|a| a.x), Some(1920));
        assert_eq!(area_at(-5000, 50, &[SCREEN, SECOND]).map(|a| a.x), Some(0));
    }

    #[test]
    fn 小さすぎる値は戻さない() {
        assert!(!usable(&Saved { x: 0, y: 0, width: 10, height: 10, maximized: false }, &[SCREEN]));
    }

    #[test]
    fn 壊れたファイルは読まない() {
        let dir = std::env::temp_dir().join(format!("obb-window-state-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join(FILE);
        std::fs::write(&path, "{").unwrap();
        assert_eq!(read(&path), None);
        let s = saved(1, 2);
        write(&path, &s);
        assert_eq!(read(&path), Some(s));
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
