use crate::models::{
    now_millis, AppBlockedEntry, AppBlockerPatch, AppBlockerPreset, AppBlockerStatus,
};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const PROTECTED_SYSTEM_EXES: &[&str] = &[
    "explorer.exe",
    "svchost.exe",
    "csrss.exe",
    "wininit.exe",
    "winlogon.exe",
    "services.exe",
    "lsass.exe",
    "system",
    "smss.exe",
    "dwm.exe",
    "taskmgr.exe",
    "cmd.exe",
    "powershell.exe",
    "kairosflow desktop.exe",
    "kairosflow-desktop.exe",
    "electron.exe",
];

pub fn get_presets() -> Vec<AppBlockerPreset> {
    vec![
        AppBlockerPreset { id: "discord".into(), label: "Discord".into(), process_name: "Discord.exe".into() },
        AppBlockerPreset { id: "telegram".into(), label: "Telegram".into(), process_name: "Telegram.exe".into() },
        AppBlockerPreset { id: "whatsapp".into(), label: "WhatsApp".into(), process_name: "WhatsApp.exe".into() },
        AppBlockerPreset { id: "steam".into(), label: "Steam".into(), process_name: "steam.exe".into() },
        AppBlockerPreset { id: "epic".into(), label: "Epic Games".into(), process_name: "EpicGamesLauncher.exe".into() },
        AppBlockerPreset { id: "spotify".into(), label: "Spotify".into(), process_name: "Spotify.exe".into() },
        AppBlockerPreset { id: "roblox".into(), label: "Roblox".into(), process_name: "RobloxPlayerBeta.exe".into() },
        AppBlockerPreset { id: "valorant".into(), label: "Valorant".into(), process_name: "VALORANT-Win64-Shipping.exe".into() },
    ]
}

fn normalize_process_name(raw: &str) -> Option<String> {
    let trimmed = raw.trim().trim_matches(|c| c == '"' || c == '\'');
    let base = Path::new(trimmed)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(trimmed);
    if base.is_empty() {
        return None;
    }
    let name = if base.to_lowercase().ends_with(".exe") {
        base.to_string()
    } else {
        format!("{}.exe", base)
    };
    if !name
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | ' ' | '-'))
    {
        return None;
    }
    let lower = name.to_lowercase();
    if PROTECTED_SYSTEM_EXES.contains(&lower.as_str()) {
        return None;
    }
    Some(name)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AppBlockerConfig {
    enabled_with_focus: bool,
    blocked_apps: Vec<String>,
}

impl Default for AppBlockerConfig {
    fn default() -> Self {
        Self {
            enabled_with_focus: false,
            blocked_apps: vec![
                "Discord.exe".into(),
                "Telegram.exe".into(),
                "steam.exe".into(),
            ],
        }
    }
}

struct AppBlockerInner {
    is_active: bool,
    config: AppBlockerConfig,
    blocked_count: u64,
    recent_blocked: Vec<AppBlockedEntry>,
    last_notify_by_app: HashMap<String, u64>,
}

pub struct DesktopAppBlocker {
    config_path: PathBuf,
    running: Arc<AtomicBool>,
    inner: Arc<Mutex<AppBlockerInner>>,
}

impl DesktopAppBlocker {
    pub fn new(user_data_dir: PathBuf) -> Self {
        let config_path = user_data_dir.join("app-blocker-config.json");
        let config = Self::load_config(&config_path);
        Self {
            config_path,
            running: Arc::new(AtomicBool::new(false)),
            inner: Arc::new(Mutex::new(AppBlockerInner {
                is_active: false,
                config,
                blocked_count: 0,
                recent_blocked: Vec::new(),
                last_notify_by_app: HashMap::new(),
            })),
        }
    }

    fn load_config(path: &Path) -> AppBlockerConfig {
        if let Ok(raw) = fs::read_to_string(path) {
            if let Ok(parsed) = serde_json::from_str::<AppBlockerConfig>(&raw) {
                let mut seen = HashSet::new();
                let mut cleaned = Vec::new();
                for app in parsed.blocked_apps {
                    if let Some(norm) = normalize_process_name(&app) {
                        if seen.insert(norm.to_lowercase()) {
                            cleaned.push(norm);
                        }
                    }
                }
                return AppBlockerConfig {
                    enabled_with_focus: parsed.enabled_with_focus,
                    blocked_apps: cleaned,
                };
            }
        }
        AppBlockerConfig::default()
    }

    fn save_config(&self, cfg: &AppBlockerConfig) {
        if let Ok(json) = serde_json::to_string_pretty(cfg) {
            let _ = fs::write(&self.config_path, json);
        }
    }

    pub fn is_active(&self) -> bool {
        self.running.load(Ordering::Relaxed)
    }

    pub fn enabled_with_focus(&self) -> bool {
        self.inner.lock().unwrap().config.enabled_with_focus
    }

    pub fn get_status(&self) -> AppBlockerStatus {
        let g = self.inner.lock().unwrap();
        AppBlockerStatus {
            is_active: g.is_active,
            enabled_with_focus: g.config.enabled_with_focus,
            blocked_apps: g.config.blocked_apps.clone(),
            blocked_count: g.blocked_count,
            recent_blocked: g.recent_blocked.clone(),
        }
    }

    fn emit_status(&self, app: &AppHandle) {
        let status = self.get_status();
        let _ = app.emit("appblocker:status-change", &status);
    }

    pub fn update_config(&self, app: &AppHandle, patch: AppBlockerPatch) -> AppBlockerStatus {
        let cfg_clone = {
            let mut g = self.inner.lock().unwrap();
            if let Some(enabled) = patch.enabled_with_focus {
                g.config.enabled_with_focus = enabled;
            }
            if let Some(apps) = patch.blocked_apps {
                let mut seen = HashSet::new();
                let mut cleaned = Vec::new();
                for raw in apps {
                    if let Some(norm) = normalize_process_name(&raw) {
                        if seen.insert(norm.to_lowercase()) {
                            cleaned.push(norm);
                        }
                    }
                }
                g.config.blocked_apps = cleaned;
            }
            g.config.clone()
        };
        self.save_config(&cfg_clone);
        self.emit_status(app);
        self.get_status()
    }

    pub fn start(&self, app: &AppHandle) -> AppBlockerStatus {
        {
            let mut g = self.inner.lock().unwrap();
            if g.is_active || g.config.blocked_apps.is_empty() {
                return AppBlockerStatus {
                    is_active: g.is_active,
                    enabled_with_focus: g.config.enabled_with_focus,
                    blocked_apps: g.config.blocked_apps.clone(),
                    blocked_count: g.blocked_count,
                    recent_blocked: g.recent_blocked.clone(),
                };
            }
            g.is_active = true;
            g.blocked_count = 0;
            g.recent_blocked.clear();
        }

        self.running.store(true, Ordering::SeqCst);
        self.emit_status(app);

        let running = self.running.clone();
        let inner = self.inner.clone();
        let app_handle = app.clone();

        thread::spawn(move || {
            while running.load(Ordering::Relaxed) {
                let targets = {
                    let g = inner.lock().unwrap();
                    if !g.is_active {
                        break;
                    }
                    g.config.blocked_apps.clone()
                };

                if !targets.is_empty() {
                    let killed = check_and_kill_targets(&targets);
                    for exe in killed {
                        let (status, should_notify) = {
                            let mut g = inner.lock().unwrap();
                            g.blocked_count += 1;
                            let now = now_millis();
                            g.recent_blocked.insert(
                                0,
                                AppBlockedEntry {
                                    app: exe.clone(),
                                    timestamp: now,
                                },
                            );
                            g.recent_blocked.truncate(15);

                            let key = exe.to_lowercase();
                            let last = g.last_notify_by_app.get(&key).copied().unwrap_or(0);
                            let notify = now.saturating_sub(last) > 8000;
                            if notify {
                                g.last_notify_by_app.insert(key, now);
                            }

                            let st = AppBlockerStatus {
                                is_active: g.is_active,
                                enabled_with_focus: g.config.enabled_with_focus,
                                blocked_apps: g.config.blocked_apps.clone(),
                                blocked_count: g.blocked_count,
                                recent_blocked: g.recent_blocked.clone(),
                            };
                            (st, notify)
                        };

                        let _ = app_handle.emit("appblocker:status-change", &status);
                        if should_notify {
                            let _ = app_handle
                                .notification()
                                .builder()
                                .title("KairosFlow App Blocker")
                                .body(format!("Blocked {} during your Focus session.", exe))
                                .show();
                        }
                    }
                }

                // Sleep in small increments so stop() exits promptly
                for _ in 0..20 {
                    if !running.load(Ordering::Relaxed) {
                        break;
                    }
                    thread::sleep(Duration::from_millis(100));
                }
            }
        });

        self.get_status()
    }

    pub fn stop(&self, app: &AppHandle) -> AppBlockerStatus {
        self.running.store(false, Ordering::SeqCst);
        let was_active = {
            let mut g = self.inner.lock().unwrap();
            let prev = g.is_active;
            g.is_active = false;
            prev
        };
        if was_active {
            self.emit_status(app);
        }
        self.get_status()
    }
}

#[cfg(target_os = "windows")]
fn check_and_kill_targets(blocked_apps: &[String]) -> Vec<String> {
    let mut cmd = Command::new("tasklist");
    cmd.args(["/FO", "CSV", "/NH"]).creation_flags(CREATE_NO_WINDOW);
    let output = match cmd.output() {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).to_string(),
        _ => return Vec::new(),
    };

    let mut running_lower = HashSet::new();
    for line in output.lines() {
        if let Some(rest) = line.strip_prefix('"') {
            if let Some(end) = rest.find('"') {
                running_lower.insert(rest[..end].to_lowercase());
            }
        }
    }

    let mut killed = Vec::new();
    for exe in blocked_apps {
        if running_lower.contains(&exe.to_lowercase()) {
            let mut kill_cmd = Command::new("taskkill");
            kill_cmd
                .args(["/IM", exe, "/F"])
                .creation_flags(CREATE_NO_WINDOW);
            if let Ok(o) = kill_cmd.output() {
                if o.status.success() {
                    killed.push(exe.clone());
                }
            }
        }
    }
    killed
}

#[cfg(not(target_os = "windows"))]
fn check_and_kill_targets(blocked_apps: &[String]) -> Vec<String> {
    let mut killed = Vec::new();
    for exe in blocked_apps {
        let base = exe
            .strip_suffix(".exe")
            .or_else(|| exe.strip_suffix(".EXE"))
            .unwrap_or(exe);
        if base.is_empty() {
            continue;
        }
        if let Ok(check) = Command::new("pgrep").args(["-ix", base]).output() {
            if check.status.success() {
                if let Ok(kill) = Command::new("pkill").args(["-9", "-ix", base]).output() {
                    if kill.status.success() {
                        killed.push(exe.clone());
                    }
                }
            }
        }
    }
    killed
}
