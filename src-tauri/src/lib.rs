mod app_blocker;
mod auth;
mod backup;
mod dns_blocker;
mod focus_assist;
mod models;
mod power;
mod updater;

use crate::app_blocker::DesktopAppBlocker;
use crate::auth::DesktopAuthManager;
use crate::dns_blocker::LocalDnsBlocker;
use crate::focus_assist::WindowsFocusAssist;
use crate::power::SleepBlocker;
use crate::models::{
    AppBlockerPatch, AppBlockerPreset, AppBlockerStatus, BackupExportPayload, BackupExportResult,
    BackupImportResult, DesktopAuthUser, DnsActionResult, DnsPresetSite, DnsStatus,
    FocusDndStatus, MiniTimerSyncPayload, NotificationPayload, SimpleResult, UpdaterStatus,
    WindowStatePayload,
};
use crate::updater::AppUpdater;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::window::{ProgressBarState, ProgressBarStatus};
use tauri::{
    AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as AutostartExt};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_notification::NotificationExt;

const TRAY_ID: &str = "main-tray";

pub struct AppState {
    pub is_strict_locked: Arc<AtomicBool>,
    pub is_user_pinned: AtomicBool,
    pub is_quitting: AtomicBool,
    pub last_timer_state: Mutex<MiniTimerSyncPayload>,
    pub dns_blocker: LocalDnsBlocker,
    pub app_blocker: DesktopAppBlocker,
    pub focus_assist: WindowsFocusAssist,
    pub sleep_blocker: SleepBlocker,
    pub auth: DesktopAuthManager,
    pub updater: AppUpdater,
}

fn format_time(seconds: f64, hide_seconds: bool) -> String {
    let s = seconds.max(0.0).floor() as u64;
    let hrs = s / 3600;
    let mins = (s % 3600) / 60;
    let secs = s % 60;
    if hide_seconds {
        let total_mins = (s + 59) / 60;
        return format!("{}m", total_mins);
    }
    if hrs > 0 {
        format!("{}:{:02}:{:02}", hrs, mins, secs)
    } else {
        format!("{:02}:{:02}", mins, secs)
    }
}

fn mode_label(mode: &str) -> &'static str {
    match mode {
        "shortBreak" => "Short Break",
        "longBreak" => "Long Break",
        _ => "Focus",
    }
}

fn show_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

fn enforce_strict_focus(app: &AppHandle, state: &AppState) {
    if !state.is_strict_locked.load(Ordering::Relaxed) {
        return;
    }
    if let Some(win) = app.get_webview_window("main") {
        if win.is_minimized().unwrap_or(false) {
            let _ = win.unminimize();
        }
        if !win.is_visible().unwrap_or(true) {
            let _ = win.show();
        }
        if !win.is_fullscreen().unwrap_or(false) {
            let _ = win.set_fullscreen(true);
        }
        let _ = win.set_always_on_top(true);
        if !win.is_focused().unwrap_or(false) {
            let _ = win.set_focus();
        }
    }
}

fn emit_window_state(app: &AppHandle, state: &AppState) {
    if let Some(win) = app.get_webview_window("main") {
        let payload = WindowStatePayload {
            is_maximized: win.is_maximized().unwrap_or(false),
            is_full_screen: win.is_fullscreen().unwrap_or(false),
            is_strict_locked: state.is_strict_locked.load(Ordering::Relaxed),
            is_always_on_top: Some(state.is_user_pinned.load(Ordering::Relaxed)),
        };
        let _ = win.emit("window:state-change", &payload);
    }
}

fn send_action_to_renderer(app: &AppHandle, action: &str) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.emit("timer:action", action);
    }
}

fn toggle_main_window(app: &AppHandle, state: &AppState) {
    if state.is_strict_locked.load(Ordering::Relaxed) {
        enforce_strict_focus(app, state);
        return;
    }
    if let Some(win) = app.get_webview_window("main") {
        let visible = win.is_visible().unwrap_or(false);
        let focused = win.is_focused().unwrap_or(false);
        if visible && focused {
            let _ = win.hide();
        } else {
            show_main_window(app);
        }
    }
}

fn open_mini_window(app: &AppHandle, state: &AppState) -> bool {
    if state.is_strict_locked.load(Ordering::Relaxed) {
        return false;
    }
    if let Some(mini) = app.get_webview_window("mini") {
        let _ = mini.show();
        let _ = mini.set_focus();
        return true;
    }

    let win_w = 284.0;
    let win_h = 112.0;

    let mut builder = WebviewWindowBuilder::new(app, "mini", WebviewUrl::App("index.html#mini".into()))
        .title("KairosFlow Mini")
        .inner_size(win_w, win_h)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .resizable(false)
        .skip_taskbar(true)
        .shadow(false);

    if let Ok(Some(monitor)) = app.primary_monitor() {
        let work = monitor.work_area();
        let scale = monitor.scale_factor();
        let x = work.position.x + work.size.width as i32 - (win_w * scale) as i32 - (24.0 * scale) as i32;
        let y = work.position.y + work.size.height as i32 - (win_h * scale) as i32 - (24.0 * scale) as i32;
        builder = builder.position(x as f64 / scale, y as f64 / scale);
    }

    if let Ok(mini) = builder.build() {
        let _ = mini.set_always_on_top(true);
        let current_timer = state.last_timer_state.lock().unwrap().clone();
        let mini_clone = mini.clone();
        let app_clone = app.clone();
        mini.on_window_event(move |event| {
            if let WindowEvent::Destroyed = event {
                if let Some(st) = app_clone.try_state::<AppState>() {
                    update_tray_menu(&app_clone, &st);
                }
            }
        });
        let _ = mini_clone.emit("timer:state", &current_timer);
        update_tray_menu(app, state);
        return true;
    }
    false
}

fn toggle_mini_timer(app: &AppHandle, state: &AppState, force_state: Option<bool>) -> bool {
    if state.is_strict_locked.load(Ordering::Relaxed) {
        return false;
    }
    let is_open = app.get_webview_window("mini").is_some();
    let should_open = force_state.unwrap_or(!is_open);
    if should_open {
        open_mini_window(app, state)
    } else if let Some(mini) = app.get_webview_window("mini") {
        let _ = mini.close();
        update_tray_menu(app, state);
        false
    } else {
        false
    }
}

fn cleanup_before_exit(app: &AppHandle, state: &AppState) {
    if state.sleep_blocker.is_active() {
        state.sleep_blocker.set_active(false);
    }
    if state.app_blocker.is_active() {
        state.app_blocker.stop(app);
    }
    if state.dns_blocker.is_active() {
        state.dns_blocker.stop(app);
    }
    if state.focus_assist.is_active() {
        state.focus_assist.disable_dnd(Some(app));
    }
}

fn update_tray_menu(app: &AppHandle, state: &AppState) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return;
    };

    let timer = state.last_timer_state.lock().unwrap().clone();
    let is_strict = state.is_strict_locked.load(Ordering::Relaxed);
    let dns_active = state.dns_blocker.is_active();
    let is_mini_open = app.get_webview_window("mini").is_some();
    let auto_launch = app.autolaunch().is_enabled().unwrap_or(false);
    let upd = state.updater.get_status();

    let time_text = format_time(timer.time_left, timer.hide_seconds);
    let status_text = format!("{} · {}", mode_label(&timer.mode), time_text);

    let suffix = if is_strict {
        " [Strict Locked]"
    } else if dns_active {
        " [Class DNS Active]"
    } else {
        ""
    };
    let tooltip = format!(
        "KairosFlow — {}{}{}",
        status_text,
        if timer.is_running { "" } else { " (Paused)" },
        suffix
    );
    let _ = tray.set_tooltip(Some(&tooltip));

    let Ok(header_item) = MenuItem::with_id(
        app,
        "tray_status",
        format!("KairosFlow · {}", status_text),
        false,
        None::<&str>,
    ) else {
        return;
    };

    let toggle_label = if timer.is_running {
        "Pause Timer"
    } else {
        "Start / Resume Timer"
    };
    let Ok(toggle_item) = MenuItem::with_id(app, "tray_toggle", toggle_label, !is_strict, None::<&str>) else {
        return;
    };
    let Ok(reset_item) = MenuItem::with_id(app, "tray_reset", "Reset Timer", !is_strict, None::<&str>) else {
        return;
    };
    let mini_label = if is_mini_open {
        "Hide Mini Timer"
    } else {
        "Show Mini Timer"
    };
    let Ok(mini_item) = MenuItem::with_id(app, "tray_mini", mini_label, !is_strict, None::<&str>) else {
        return;
    };
    let Ok(show_item) = MenuItem::with_id(app, "tray_show", "Show KairosFlow", true, None::<&str>) else {
        return;
    };

    let update_label = match upd.state.as_str() {
        "downloaded" => format!(
            "Restart & Update{}",
            upd.available_version
                .as_ref()
                .map(|v| format!(" (v{})", v))
                .unwrap_or_default()
        ),
        "available" => format!(
            "Download Update (v{})",
            upd.available_version.as_deref().unwrap_or("")
        ),
        "downloading" => format!("Downloading Update ({}%)...", upd.progress.unwrap_or(0)),
        "checking" => "Checking for Updates...".into(),
        _ => format!("Check for Updates (v{})", upd.current_version),
    };
    let update_enabled = !is_strict && upd.state != "checking" && upd.state != "downloading";
    let Ok(update_item) =
        MenuItem::with_id(app, "tray_update", update_label, update_enabled, None::<&str>)
    else {
        return;
    };

    let Ok(autostart_item) = CheckMenuItem::with_id(
        app,
        "tray_autostart",
        "Launch on Startup",
        true,
        auto_launch,
        None::<&str>,
    ) else {
        return;
    };

    let quit_label = if is_strict {
        "Quit Locked (Strict Mode Active)"
    } else {
        "Quit KairosFlow"
    };
    let Ok(quit_item) = MenuItem::with_id(app, "tray_quit", quit_label, !is_strict, None::<&str>) else {
        return;
    };

    let Ok(sep1) = PredefinedMenuItem::separator(app) else { return; };
    let Ok(sep2) = PredefinedMenuItem::separator(app) else { return; };
    let Ok(sep3) = PredefinedMenuItem::separator(app) else { return; };
    let Ok(sep4) = PredefinedMenuItem::separator(app) else { return; };

    let mut items: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> = vec![&header_item];
    let strict_item_holder = if is_strict {
        MenuItem::with_id(app, "tray_strict_info", "Strict Window Lock Active", false, None::<&str>).ok()
    } else {
        None
    };
    let dns_item_holder = if dns_active {
        MenuItem::with_id(app, "tray_dns_info", "Class Mode DNS Whitelist Active", false, None::<&str>).ok()
    } else {
        None
    };
    if let Some(ref item) = strict_item_holder {
        items.push(item);
    }
    if let Some(ref item) = dns_item_holder {
        items.push(item);
    }

    items.extend_from_slice(&[
        &sep1,
        &toggle_item,
        &reset_item,
        &sep2,
        &mini_item,
        &show_item,
        &sep3,
        &update_item,
        &autostart_item,
        &sep4,
        &quit_item,
    ]);

    if let Ok(menu) = Menu::with_items(app, &items) {
        let _ = tray.set_menu(Some(menu));
    }
}

// ============================================================================
// Tauri Commands
// ============================================================================

#[tauri::command]
fn window_minimize(app: AppHandle, state: State<'_, AppState>) {
    if state.is_strict_locked.load(Ordering::Relaxed) {
        return;
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.minimize();
    }
}

#[tauri::command]
fn window_maximize_toggle(app: AppHandle, state: State<'_, AppState>) -> bool {
    if state.is_strict_locked.load(Ordering::Relaxed) {
        return false;
    }
    if let Some(win) = app.get_webview_window("main") {
        let currently = win.is_maximized().unwrap_or(false);
        if currently {
            let _ = win.unmaximize();
        } else {
            let _ = win.maximize();
        }
        emit_window_state(&app, &state);
        return win.is_maximized().unwrap_or(!currently);
    }
    false
}

#[tauri::command]
fn window_close(app: AppHandle, state: State<'_, AppState>) {
    if state.is_strict_locked.load(Ordering::Relaxed) {
        enforce_strict_focus(&app, &state);
        return;
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }
}

#[tauri::command]
fn window_show_main(app: AppHandle) {
    show_main_window(&app);
}

#[tauri::command]
fn window_set_fullscreen(app: AppHandle, state: State<'_, AppState>, enabled: bool) -> bool {
    if state.is_strict_locked.load(Ordering::Relaxed) && !enabled {
        enforce_strict_focus(&app, &state);
        return true;
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_fullscreen(enabled);
        emit_window_state(&app, &state);
        return win.is_fullscreen().unwrap_or(enabled);
    }
    false
}

#[tauri::command]
fn window_get_state(app: AppHandle, state: State<'_, AppState>) -> WindowStatePayload {
    let is_strict = state.is_strict_locked.load(Ordering::Relaxed);
    let is_pinned = state.is_user_pinned.load(Ordering::Relaxed);
    if let Some(win) = app.get_webview_window("main") {
        WindowStatePayload {
            is_maximized: win.is_maximized().unwrap_or(false),
            is_full_screen: win.is_fullscreen().unwrap_or(false),
            is_strict_locked: is_strict,
            is_always_on_top: Some(is_pinned),
        }
    } else {
        WindowStatePayload {
            is_maximized: false,
            is_full_screen: false,
            is_strict_locked: is_strict,
            is_always_on_top: Some(is_pinned),
        }
    }
}

#[tauri::command]
fn window_toggle_pin(
    app: AppHandle,
    state: State<'_, AppState>,
    force_state: Option<bool>,
) -> bool {
    let current = state.is_user_pinned.load(Ordering::Relaxed);
    if state.is_strict_locked.load(Ordering::Relaxed) {
        return current;
    }
    let next = force_state.unwrap_or(!current);
    state.is_user_pinned.store(next, Ordering::SeqCst);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_always_on_top(next);
    }
    next
}

#[tauri::command]
fn mini_toggle(app: AppHandle, state: State<'_, AppState>, force_state: Option<bool>) -> bool {
    toggle_mini_timer(&app, &state, force_state)
}

#[tauri::command]
fn mini_close(app: AppHandle, state: State<'_, AppState>) -> bool {
    toggle_mini_timer(&app, &state, Some(false))
}

#[tauri::command]
fn mini_is_open(app: AppHandle) -> bool {
    app.get_webview_window("mini").is_some()
}

#[tauri::command]
fn timer_get_state(state: State<'_, AppState>) -> MiniTimerSyncPayload {
    state.last_timer_state.lock().unwrap().clone()
}

#[tauri::command]
fn timer_state_update(app: AppHandle, app_state: State<'_, AppState>, state: MiniTimerSyncPayload) {
    let (running_changed, mode_changed) = {
        let mut last = app_state.last_timer_state.lock().unwrap();
        let rc = last.is_running != state.is_running;
        let mc = last.mode != state.mode;
        *last = state.clone();
        (rc, mc)
    };

    if let Some(mini) = app.get_webview_window("mini") {
        let _ = mini.emit("timer:state", &state);
    }

    if let Some(win) = app.get_webview_window("main") {
        let progress = state.progress.clamp(0.0, 1.0);
        let pct = (progress * 100.0).round() as u64;
        if state.is_running {
            let _ = win.set_progress_bar(ProgressBarState {
                status: Some(ProgressBarStatus::Normal),
                progress: Some(pct.max(1)),
            });
        } else if progress > 0.0 && progress < 1.0 {
            let _ = win.set_progress_bar(ProgressBarState {
                status: Some(ProgressBarStatus::Paused),
                progress: Some(pct),
            });
        } else {
            let _ = win.set_progress_bar(ProgressBarState {
                status: Some(ProgressBarStatus::None),
                progress: None,
            });
        }
    }

    if running_changed || mode_changed {
        let is_focus_running = state.is_running && state.mode == "work";
        if app_state.app_blocker.enabled_with_focus() {
            if is_focus_running && !app_state.app_blocker.is_active() {
                app_state.app_blocker.start(&app);
            } else if !is_focus_running && app_state.app_blocker.is_active() {
                app_state.app_blocker.stop(&app);
            }
        }
        if app_state.focus_assist.enabled_with_focus() {
            if is_focus_running && !app_state.focus_assist.is_active() {
                app_state.focus_assist.enable_dnd(&app);
            } else if !is_focus_running && app_state.focus_assist.is_active() {
                app_state.focus_assist.disable_dnd(Some(&app));
            }
        }
        update_tray_menu(&app, &app_state);
    } else if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let time_text = format_time(state.time_left, state.hide_seconds);
        let tooltip = format!(
            "KairosFlow — {} · {}{}",
            mode_label(&state.mode),
            time_text,
            if state.is_running { "" } else { " (Paused)" }
        );
        let _ = tray.set_tooltip(Some(&tooltip));
    }
}

#[tauri::command]
fn timer_action_from_mini(app: AppHandle, state: State<'_, AppState>, action: String) {
    match action.as_str() {
        "expand" => show_main_window(&app),
        "close-mini" => {
            toggle_mini_timer(&app, &state, Some(false));
        }
        other => send_action_to_renderer(&app, other),
    }
}

#[tauri::command]
fn strict_set_lock(app: AppHandle, state: State<'_, AppState>, locked: bool) {
    let prev = state.is_strict_locked.swap(locked, Ordering::SeqCst);
    if prev == locked {
        return;
    }

    if let Some(win) = app.get_webview_window("main") {
        if locked {
            if let Some(mini) = app.get_webview_window("mini") {
                let _ = mini.close();
            }
            let _ = win.set_closable(false);
            let _ = win.set_minimizable(false);
            let _ = win.set_resizable(false);
            let _ = win.set_always_on_top(true);
            let _ = win.set_fullscreen(true);
            let _ = win.show();
            let _ = win.set_focus();

            // Watchdog thread keeps main window focused during Strict Lock
            let lock_flag = state.is_strict_locked.clone();
            let app_clone = app.clone();
            thread::spawn(move || {
                while lock_flag.load(Ordering::Relaxed) {
                    if let Some(st) = app_clone.try_state::<AppState>() {
                        enforce_strict_focus(&app_clone, &st);
                    }
                    thread::sleep(Duration::from_millis(250));
                }
            });
        } else {
            let _ = win.set_closable(true);
            let _ = win.set_minimizable(true);
            let _ = win.set_resizable(true);
            let pinned = state.is_user_pinned.load(Ordering::Relaxed);
            let _ = win.set_always_on_top(pinned);
            let _ = win.set_fullscreen(false);
        }

        let _ = win.emit("strict:lock-state", locked);
        emit_window_state(&app, &state);
    }

    update_tray_menu(&app, &state);
}

#[tauri::command]
fn power_set_prevent_sleep(state: State<'_, AppState>, enabled: bool) -> bool {
    state.sleep_blocker.set_active(enabled)
}

#[tauri::command]
fn power_get_prevent_sleep(state: State<'_, AppState>) -> bool {
    state.sleep_blocker.is_active()
}

#[tauri::command]
fn auth_get_user(state: State<'_, AppState>) -> Option<DesktopAuthUser> {
    state.auth.get_user()
}

#[tauri::command]
fn auth_sign_in(app: AppHandle, state: State<'_, AppState>) -> bool {
    state.auth.sign_in_via_website(&app)
}

#[tauri::command]
fn auth_sign_out(app: AppHandle, state: State<'_, AppState>) -> bool {
    state.auth.sign_out(&app)
}

#[tauri::command]
fn dns_get_status(state: State<'_, AppState>) -> DnsStatus {
    state.dns_blocker.get_status()
}

#[tauri::command]
fn dns_get_presets() -> Vec<DnsPresetSite> {
    dns_blocker::get_presets()
}

#[tauri::command]
async fn dns_check_admin() -> bool {
    tauri::async_runtime::spawn_blocking(dns_blocker::check_is_admin)
        .await
        .unwrap_or(false)
}

#[tauri::command]
fn dns_relaunch_admin(app: AppHandle, state: State<'_, AppState>) -> bool {
    let ok = dns_blocker::relaunch_as_admin();
    if ok {
        cleanup_before_exit(&app, &state);
        state.is_quitting.store(true, Ordering::SeqCst);
        app.exit(0);
    }
    ok
}

#[tauri::command]
async fn dns_start(
    app: AppHandle,
    state: State<'_, AppState>,
    allowed_domains: Vec<String>,
) -> Result<DnsActionResult, String> {
    let res = state.dns_blocker.start(&app, allowed_domains);
    update_tray_menu(&app, &state);
    Ok(res)
}

#[tauri::command]
async fn dns_stop(app: AppHandle, state: State<'_, AppState>) -> Result<DnsActionResult, String> {
    let res = state.dns_blocker.stop(&app);
    update_tray_menu(&app, &state);
    Ok(res)
}

#[tauri::command]
fn dns_update_allowed(
    app: AppHandle,
    state: State<'_, AppState>,
    allowed_domains: Vec<String>,
) -> DnsStatus {
    state.dns_blocker.update_allowed_domains(&app, allowed_domains)
}

#[tauri::command]
fn appblocker_get_status(state: State<'_, AppState>) -> AppBlockerStatus {
    state.app_blocker.get_status()
}

#[tauri::command]
fn appblocker_get_presets() -> Vec<AppBlockerPreset> {
    app_blocker::get_presets()
}

#[tauri::command]
fn appblocker_update_config(
    app: AppHandle,
    state: State<'_, AppState>,
    patch: AppBlockerPatch,
) -> AppBlockerStatus {
    state.app_blocker.update_config(&app, patch)
}

#[tauri::command]
fn appblocker_start(app: AppHandle, state: State<'_, AppState>) -> AppBlockerStatus {
    state.app_blocker.start(&app)
}

#[tauri::command]
fn appblocker_stop(app: AppHandle, state: State<'_, AppState>) -> AppBlockerStatus {
    state.app_blocker.stop(&app)
}

#[tauri::command]
fn dnd_get_status(state: State<'_, AppState>) -> FocusDndStatus {
    state.focus_assist.get_status()
}

#[tauri::command]
fn dnd_set_auto(app: AppHandle, state: State<'_, AppState>, enabled: bool) -> FocusDndStatus {
    state.focus_assist.set_enabled_with_focus(&app, enabled)
}

#[tauri::command]
async fn dnd_enable(app: AppHandle, state: State<'_, AppState>) -> Result<FocusDndStatus, String> {
    Ok(state.focus_assist.enable_dnd(&app))
}

#[tauri::command]
async fn dnd_disable(app: AppHandle, state: State<'_, AppState>) -> Result<FocusDndStatus, String> {
    Ok(state.focus_assist.disable_dnd(Some(&app)))
}

#[tauri::command]
async fn backup_export_file(
    app: AppHandle,
    payload: BackupExportPayload,
) -> Result<BackupExportResult, String> {
    tauri::async_runtime::spawn_blocking(move || backup::export_file(&app, payload))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn backup_import_json(app: AppHandle) -> Result<BackupImportResult, String> {
    tauri::async_runtime::spawn_blocking(move || backup::import_json(&app))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn notify_show(app: AppHandle, payload: NotificationPayload) -> bool {
    let title = if payload.title.is_empty() {
        "KairosFlow"
    } else {
        &payload.title
    };
    app.notification()
        .builder()
        .title(title)
        .body(&payload.body)
        .show()
        .is_ok()
}

#[tauri::command]
fn app_get_auto_launch(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn app_set_auto_launch(app: AppHandle, state: State<'_, AppState>, enabled: bool) -> bool {
    let mgr = app.autolaunch();
    if enabled {
        let _ = mgr.enable();
    } else {
        let _ = mgr.disable();
    }
    update_tray_menu(&app, &state);
    mgr.is_enabled().unwrap_or(false)
}

#[tauri::command]
fn updater_get_status(state: State<'_, AppState>) -> UpdaterStatus {
    state.updater.get_status()
}

#[tauri::command]
async fn updater_check(app: AppHandle, state: State<'_, AppState>) -> Result<SimpleResult, String> {
    let res = state.updater.check(&app).await;
    update_tray_menu(&app, &state);
    Ok(res)
}

#[tauri::command]
async fn updater_download(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<SimpleResult, String> {
    let res = state.updater.download(&app).await;
    update_tray_menu(&app, &state);
    Ok(res)
}

#[tauri::command]
async fn updater_install(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<SimpleResult, String> {
    if state.is_strict_locked.load(Ordering::Relaxed) {
        return Ok(SimpleResult {
            ok: false,
            error: Some("Cannot install updates while Strict Mode is active.".into()),
        });
    }
    cleanup_before_exit(&app, &state);
    state.is_quitting.store(true, Ordering::SeqCst);
    Ok(state.updater.install(&app))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Request Administrator privileges right on startup (release Windows builds)
    // before single-instance lock so Class Mode DNS Blocker works immediately.
    #[cfg(all(target_os = "windows", not(debug_assertions)))]
    {
        let args: Vec<String> = std::env::args().collect();
        let skip_elevate = args
            .iter()
            .any(|a| a == "--elevate-attempted" || a == "--no-elevate");
        if !skip_elevate && !dns_blocker::check_is_admin() {
            if dns_blocker::relaunch_as_admin() {
                std::process::exit(0);
            }
        }
    }

    #[cfg(target_os = "macos")]
    let shortcut_mods = Modifiers::SUPER | Modifiers::SHIFT;
    #[cfg(not(target_os = "macos"))]
    let shortcut_mods = Modifiers::CONTROL | Modifiers::SHIFT;

    let shortcut_play_pause = Shortcut::new(Some(shortcut_mods), Code::KeyP);
    let shortcut_mini = Shortcut::new(Some(shortcut_mods), Code::KeyM);
    let shortcut_show_hide = Shortcut::new(Some(shortcut_mods), Code::KeyK);

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state != ShortcutState::Pressed {
                        return;
                    }
                    let Some(state) = app.try_state::<AppState>() else {
                        return;
                    };
                    if shortcut == &shortcut_play_pause {
                        if !state.is_strict_locked.load(Ordering::Relaxed) {
                            send_action_to_renderer(app, "toggle");
                        }
                    } else if shortcut == &shortcut_mini {
                        if !state.is_strict_locked.load(Ordering::Relaxed) {
                            toggle_mini_timer(app, &state, None);
                        }
                    } else if shortcut == &shortcut_show_hide {
                        toggle_main_window(app, &state);
                    }
                })
                .build(),
        )
        .setup(move |app| {
            let handle = app.handle().clone();
            let user_data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("kairosflow-desktop"));
            let _ = std::fs::create_dir_all(&user_data_dir);

            let dns_blocker = LocalDnsBlocker::new(user_data_dir.clone());
            dns_blocker.recover_from_crash_if_needed();

            let app_blocker = DesktopAppBlocker::new(user_data_dir.clone());

            let focus_assist = WindowsFocusAssist::new(user_data_dir.clone());
            focus_assist.recover_from_crash_if_needed();

            let sleep_blocker = SleepBlocker::new();

            let auth = DesktopAuthManager::start(user_data_dir, handle.clone());
            let current_version = app.package_info().version.to_string();
            let updater = AppUpdater::new(current_version);

            app.manage(AppState {
                is_strict_locked: Arc::new(AtomicBool::new(false)),
                is_user_pinned: AtomicBool::new(false),
                is_quitting: AtomicBool::new(false),
                last_timer_state: Mutex::new(MiniTimerSyncPayload::default()),
                dns_blocker,
                app_blocker,
                focus_assist,
                sleep_blocker,
                auth,
                updater,
            });

            // Register global shortcuts (best-effort)
            let gs = app.global_shortcut();
            let _ = gs.register(shortcut_play_pause);
            let _ = gs.register(shortcut_mini);
            let _ = gs.register(shortcut_show_hide);

            // Build System Tray
            let tray_icon = app
                .default_window_icon()
                .cloned()
                .expect("default window icon must be bundled");

            let _tray = TrayIconBuilder::with_id(TRAY_ID)
                .icon(tray_icon)
                .tooltip("KairosFlow Desktop")
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    } else if let TrayIconEvent::DoubleClick {
                        button: MouseButton::Left,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                })
                .on_menu_event(|app, event| {
                    let Some(state) = app.try_state::<AppState>() else {
                        return;
                    };
                    match event.id.as_ref() {
                        "tray_toggle" => {
                            if !state.is_strict_locked.load(Ordering::Relaxed) {
                                send_action_to_renderer(app, "toggle");
                            }
                        }
                        "tray_reset" => {
                            if !state.is_strict_locked.load(Ordering::Relaxed) {
                                send_action_to_renderer(app, "reset");
                            }
                        }
                        "tray_mini" => {
                            if !state.is_strict_locked.load(Ordering::Relaxed) {
                                toggle_mini_timer(app, &state, None);
                            }
                        }
                        "tray_show" => show_main_window(app),
                        "tray_autostart" => {
                            let mgr = app.autolaunch();
                            let enabled = mgr.is_enabled().unwrap_or(false);
                            if enabled {
                                let _ = mgr.disable();
                            } else {
                                let _ = mgr.enable();
                            }
                            update_tray_menu(app, &state);
                        }
                        "tray_update" => {
                            if state.is_strict_locked.load(Ordering::Relaxed) {
                                return;
                            }
                            let app_clone = app.clone();
                            let upd_state = state.updater.get_status().state;
                            tauri::async_runtime::spawn(async move {
                                let Some(st) = app_clone.try_state::<AppState>() else {
                                    return;
                                };
                                match upd_state.as_str() {
                                    "downloaded" => {
                                        cleanup_before_exit(&app_clone, &st);
                                        st.is_quitting.store(true, Ordering::SeqCst);
                                        st.updater.install(&app_clone);
                                    }
                                    "available" => {
                                        let _ = st.updater.download(&app_clone).await;
                                        update_tray_menu(&app_clone, &st);
                                    }
                                    _ => {
                                        let _ = st.updater.check(&app_clone).await;
                                        update_tray_menu(&app_clone, &st);
                                    }
                                }
                            });
                        }
                        "tray_quit" => {
                            if state.is_strict_locked.load(Ordering::Relaxed) {
                                return;
                            }
                            cleanup_before_exit(app, &state);
                            state.is_quitting.store(true, Ordering::SeqCst);
                            app.exit(0);
                        }
                        _ => {}
                    }
                })
                .build(app)?;

            if let Some(state) = app.try_state::<AppState>() {
                update_tray_menu(&handle, &state);
            }

            // Attach window lifecycle events to main window
            if let Some(main_win) = app.get_webview_window("main") {
                let win_app = handle.clone();
                main_win.on_window_event(move |event| {
                    let Some(state) = win_app.try_state::<AppState>() else {
                        return;
                    };
                    match event {
                        WindowEvent::CloseRequested { api, .. } => {
                            if state.is_strict_locked.load(Ordering::Relaxed) {
                                api.prevent_close();
                                enforce_strict_focus(&win_app, &state);
                                return;
                            }
                            if !state.is_quitting.load(Ordering::Relaxed) {
                                api.prevent_close();
                                if let Some(w) = win_app.get_webview_window("main") {
                                    let _ = w.hide();
                                }
                            } else {
                                cleanup_before_exit(&win_app, &state);
                            }
                        }
                        WindowEvent::Focused(focused) => {
                            if !focused && state.is_strict_locked.load(Ordering::Relaxed) {
                                enforce_strict_focus(&win_app, &state);
                                return;
                            }
                            if let Some(w) = win_app.get_webview_window("main") {
                                let _ = w.emit("window:focus-change", *focused);
                            }
                        }
                        WindowEvent::Resized(_) => {
                            emit_window_state(&win_app, &state);
                        }
                        _ => {}
                    }
                });
            }

            // Automatically check GitHub Releases in the background shortly after startup (release builds)
            #[cfg(not(debug_assertions))]
            {
                let bg_app = handle.clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(5));
                    tauri::async_runtime::spawn(async move {
                        if let Some(st) = bg_app.try_state::<AppState>() {
                            let _ = st.updater.check(&bg_app).await;
                            update_tray_menu(&bg_app, &st);
                        }
                    });
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            window_minimize,
            window_maximize_toggle,
            window_close,
            window_show_main,
            window_set_fullscreen,
            window_get_state,
            window_toggle_pin,
            mini_toggle,
            mini_close,
            mini_is_open,
            timer_get_state,
            timer_state_update,
            timer_action_from_mini,
            strict_set_lock,
            power_set_prevent_sleep,
            power_get_prevent_sleep,
            auth_get_user,
            auth_sign_in,
            auth_sign_out,
            dns_get_status,
            dns_get_presets,
            dns_check_admin,
            dns_relaunch_admin,
            dns_start,
            dns_stop,
            dns_update_allowed,
            appblocker_get_status,
            appblocker_get_presets,
            appblocker_update_config,
            appblocker_start,
            appblocker_stop,
            dnd_get_status,
            dnd_set_auto,
            dnd_enable,
            dnd_disable,
            backup_export_file,
            backup_import_json,
            notify_show,
            app_get_auto_launch,
            app_set_auto_launch,
            updater_get_status,
            updater_check,
            updater_download,
            updater_install,
        ])
        .run(tauri::generate_context!())
        .expect("error while running KairosFlow Desktop");
}
