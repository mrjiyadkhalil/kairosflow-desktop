use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MiniTimerSyncPayload {
    pub mode: String,
    pub time_left: f64,
    pub total_time: f64,
    pub is_running: bool,
    pub progress: f64,
    pub theme: String,
    pub color_palette: String,
    pub active_task_title: String,
    pub hide_seconds: bool,
}

impl Default for MiniTimerSyncPayload {
    fn default() -> Self {
        Self {
            mode: "work".to_string(),
            time_left: 25.0 * 60.0,
            total_time: 25.0 * 60.0,
            is_running: false,
            progress: 0.0,
            theme: "dark".to_string(),
            color_palette: "warm-amber".to_string(),
            active_task_title: String::new(),
            hide_seconds: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowStatePayload {
    pub is_maximized: bool,
    pub is_full_screen: bool,
    pub is_strict_locked: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_always_on_top: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopAuthUser {
    pub id: String,
    pub full_name: String,
    pub first_name: String,
    pub email: String,
    pub image_url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub connected_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsBlockedEntry {
    pub domain: String,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsStatus {
    pub is_active: bool,
    pub allowed_domains: Vec<String>,
    pub blocked_count: u64,
    pub allowed_count: u64,
    pub recent_blocked: Vec<DnsBlockedEntry>,
    pub last_error: Option<String>,
}

impl Default for DnsStatus {
    fn default() -> Self {
        Self {
            is_active: false,
            allowed_domains: Vec::new(),
            blocked_count: 0,
            allowed_count: 0,
            recent_blocked: Vec::new(),
            last_error: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsPresetSite {
    pub id: String,
    pub label: String,
    pub domain: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsActionResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub needs_admin: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<DnsStatus>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppBlockerPreset {
    pub id: String,
    pub label: String,
    pub process_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppBlockedEntry {
    pub app: String,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppBlockerStatus {
    pub is_active: bool,
    pub enabled_with_focus: bool,
    pub blocked_apps: Vec<String>,
    pub blocked_count: u64,
    pub recent_blocked: Vec<AppBlockedEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppBlockerPatch {
    pub enabled_with_focus: Option<bool>,
    pub blocked_apps: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusDndStatus {
    pub is_active: bool,
    pub enabled_with_focus: bool,
    pub supported: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupFilter {
    pub name: String,
    pub extensions: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupExportPayload {
    pub default_name: String,
    pub content: String,
    pub filters: Option<Vec<BackupFilter>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupExportResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub canceled: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupImportResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub canceled: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub content: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationPayload {
    pub title: String,
    pub body: String,
    pub silent: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdaterStatus {
    pub state: String,
    pub current_version: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub available_version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub progress: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bytes_per_second: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SimpleResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

pub fn now_millis() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}
