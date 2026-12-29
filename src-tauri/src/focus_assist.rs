use crate::models::FocusDndStatus;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
#[cfg(target_os = "windows")]
use std::process::Command;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;
#[cfg(target_os = "windows")]
const REG_PATH: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Notifications\Settings";
#[cfg(target_os = "windows")]
const REG_VALUE: &str = "NOC_GLOBAL_SETTING_TOASTS_ENABLED";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct FocusDndConfig {
    enabled_with_focus: bool,
}

#[cfg(target_os = "windows")]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FocusDndBackup {
    had_value: bool,
    prev_value: Option<u32>,
}

#[cfg(target_os = "windows")]
fn run_reg(args: &[&str]) -> (bool, String) {
    let mut cmd = Command::new("reg.exe");
    cmd.args(args).creation_flags(CREATE_NO_WINDOW);
    match cmd.output() {
        Ok(o) => (
            o.status.success(),
            String::from_utf8_lossy(&o.stdout).to_string(),
        ),
        Err(_) => (false, String::new()),
    }
}

#[cfg(target_os = "windows")]
fn read_current_toast_value() -> Option<u32> {
    let (ok, stdout) = run_reg(&["query", REG_PATH, "/v", REG_VALUE]);
    if !ok {
        return None;
    }
    for token in stdout.split_whitespace() {
        if let Some(hex) = token.strip_prefix("0x").or_else(|| token.strip_prefix("0X")) {
            if let Ok(v) = u32::from_str_radix(hex, 16) {
                return Some(v);
            }
        }
    }
    None
}

struct FocusAssistInner {
    is_active: bool,
    config: FocusDndConfig,
}

pub struct WindowsFocusAssist {
    config_path: PathBuf,
    #[cfg(target_os = "windows")]
    backup_path: PathBuf,
    inner: Mutex<FocusAssistInner>,
}

impl WindowsFocusAssist {
    pub fn new(user_data_dir: PathBuf) -> Self {
        let config_path = user_data_dir.join("focus-dnd-config.json");
        #[cfg(target_os = "windows")]
        let backup_path = user_data_dir.join("focus-dnd-backup.json");
        let config = Self::load_config(&config_path);
        Self {
            config_path,
            #[cfg(target_os = "windows")]
            backup_path,
            inner: Mutex::new(FocusAssistInner {
                is_active: false,
                config,
            }),
        }
    }

    fn load_config(path: &Path) -> FocusDndConfig {
        if let Ok(raw) = fs::read_to_string(path) {
            if let Ok(parsed) = serde_json::from_str::<FocusDndConfig>(&raw) {
                return parsed;
            }
        }
        FocusDndConfig::default()
    }

    fn save_config(&self, cfg: &FocusDndConfig) {
        if let Ok(json) = serde_json::to_string_pretty(cfg) {
            let _ = fs::write(&self.config_path, json);
        }
    }

    pub fn is_active(&self) -> bool {
        self.inner.lock().unwrap().is_active
    }

    pub fn enabled_with_focus(&self) -> bool {
        self.inner.lock().unwrap().config.enabled_with_focus
    }

    pub fn get_status(&self) -> FocusDndStatus {
        let g = self.inner.lock().unwrap();
        FocusDndStatus {
            is_active: g.is_active,
            enabled_with_focus: g.config.enabled_with_focus,
            supported: cfg!(target_os = "windows"),
        }
    }

    fn emit_status(&self, app: &AppHandle) {
        let status = self.get_status();
        let _ = app.emit("dnd:status-change", &status);
    }

    pub fn set_enabled_with_focus(&self, app: &AppHandle, enabled: bool) -> FocusDndStatus {
        let cfg = {
            let mut g = self.inner.lock().unwrap();
            g.config.enabled_with_focus = enabled;
            g.config.clone()
        };
        self.save_config(&cfg);
        self.emit_status(app);
        self.get_status()
    }

    pub fn enable_dnd(&self, app: &AppHandle) -> FocusDndStatus {
        #[cfg(target_os = "windows")]
        {
            if self.is_active() {
                return self.get_status();
            }
            let prev = read_current_toast_value();
            let backup = FocusDndBackup {
                had_value: prev.is_some(),
                prev_value: prev,
            };
            if let Ok(json) = serde_json::to_string_pretty(&backup) {
                let _ = fs::write(&self.backup_path, json);
            }
            let (ok, _) = run_reg(&[
                "add", REG_PATH, "/v", REG_VALUE, "/t", "REG_DWORD", "/d", "0", "/f",
            ]);
            if ok {
                {
                    let mut g = self.inner.lock().unwrap();
                    g.is_active = true;
                }
                self.emit_status(app);
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = app;
        }
        self.get_status()
    }

    pub fn disable_dnd(&self, app: Option<&AppHandle>) -> FocusDndStatus {
        #[cfg(target_os = "windows")]
        {
            if self.backup_path.exists() {
                let restore_val = fs::read_to_string(&self.backup_path)
                    .ok()
                    .and_then(|raw| serde_json::from_str::<FocusDndBackup>(&raw).ok())
                    .and_then(|b| if b.had_value { b.prev_value } else { None })
                    .unwrap_or(1);
                let val_str = restore_val.to_string();
                let _ = run_reg(&[
                    "add", REG_PATH, "/v", REG_VALUE, "/t", "REG_DWORD", "/d", &val_str, "/f",
                ]);
                let _ = fs::remove_file(&self.backup_path);
            }
            let was_active = {
                let mut g = self.inner.lock().unwrap();
                let prev = g.is_active;
                g.is_active = false;
                prev
            };
            if was_active {
                if let Some(a) = app {
                    self.emit_status(a);
                }
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = app;
        }
        self.get_status()
    }

    pub fn recover_from_crash_if_needed(&self) {
        #[cfg(target_os = "windows")]
        {
            if self.backup_path.exists() {
                self.disable_dnd(None);
            }
        }
    }
}
