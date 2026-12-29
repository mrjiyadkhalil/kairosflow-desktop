use crate::models::{SimpleResult, UpdaterStatus};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_updater::{Update, UpdaterExt};

struct PendingUpdate {
    update: Update,
    bytes: Option<Vec<u8>>,
}

pub struct AppUpdater {
    status: Arc<Mutex<UpdaterStatus>>,
    pending: Arc<Mutex<Option<PendingUpdate>>>,
    last_notified_version: Arc<Mutex<Option<String>>>,
}

impl AppUpdater {
    pub fn new(current_version: String) -> Self {
        Self {
            status: Arc::new(Mutex::new(UpdaterStatus {
                state: "idle".into(),
                current_version,
                available_version: None,
                progress: Some(0),
                bytes_per_second: Some(0),
                error: None,
            })),
            pending: Arc::new(Mutex::new(None)),
            last_notified_version: Arc::new(Mutex::new(None)),
        }
    }

    pub fn get_status(&self) -> UpdaterStatus {
        self.status.lock().unwrap().clone()
    }

    fn set_status(&self, app: &AppHandle, mutate: impl FnOnce(&mut UpdaterStatus)) {
        let next = {
            let mut g = self.status.lock().unwrap();
            mutate(&mut g);
            g.clone()
        };
        let _ = app.emit("updater:status", &next);
    }

    pub async fn check(&self, app: &AppHandle) -> SimpleResult {
        self.set_status(app, |s| {
            s.state = "checking".into();
            s.error = None;
        });

        let updater = match app.updater() {
            Ok(u) => u,
            Err(e) => {
                let msg = e.to_string();
                self.set_status(app, |s| {
                    s.state = "error".into();
                    s.error = Some(msg.clone());
                });
                return SimpleResult {
                    ok: false,
                    error: Some(msg),
                };
            }
        };

        match updater.check().await {
            Ok(Some(update)) => {
                let ver = update.version.clone();
                {
                    let mut p = self.pending.lock().unwrap();
                    *p = Some(PendingUpdate {
                        update,
                        bytes: None,
                    });
                }
                self.set_status(app, |s| {
                    s.state = "available".into();
                    s.available_version = Some(ver.clone());
                    s.progress = Some(0);
                    s.error = None;
                });

                let should_notify = {
                    let mut last = self.last_notified_version.lock().unwrap();
                    if last.as_deref() != Some(ver.as_str()) {
                        *last = Some(ver.clone());
                        true
                    } else {
                        false
                    }
                };
                if should_notify {
                    let _ = app
                        .notification()
                        .builder()
                        .title("KairosFlow Update Available")
                        .body(format!(
                            "Version v{} is ready to download. Click to open KairosFlow.",
                            ver
                        ))
                        .show();
                }

                SimpleResult {
                    ok: true,
                    error: None,
                }
            }
            Ok(None) => {
                {
                    let mut p = self.pending.lock().unwrap();
                    *p = None;
                }
                self.set_status(app, |s| {
                    s.state = "not-available".into();
                    s.available_version = None;
                    s.progress = Some(0);
                    s.error = None;
                });
                SimpleResult {
                    ok: true,
                    error: None,
                }
            }
            Err(e) => {
                let msg = e.to_string();
                self.set_status(app, |s| {
                    s.state = "error".into();
                    s.error = Some(msg.clone());
                });
                SimpleResult {
                    ok: false,
                    error: Some(msg),
                }
            }
        }
    }

    pub async fn download(&self, app: &AppHandle) -> SimpleResult {
        let pending = {
            let mut g = self.pending.lock().unwrap();
            g.take()
        };

        let Some(PendingUpdate { update, .. }) = pending else {
            let msg = "No update available to download. Please check for updates first.".to_string();
            return SimpleResult {
                ok: false,
                error: Some(msg),
            };
        };

        self.set_status(app, |s| {
            s.state = "downloading".into();
            s.progress = Some(0);
            s.error = None;
        });

        let status_arc = self.status.clone();
        let app_for_progress = app.clone();
        let mut downloaded: u64 = 0;

        let res = update
            .download(
                move |chunk_len, content_len| {
                    downloaded += chunk_len as u64;
                    let pct = match content_len {
                        Some(total) if total > 0 => {
                            ((downloaded as f64 / total as f64) * 100.0).round() as u32
                        }
                        _ => 0,
                    };
                    let next = {
                        let mut g = status_arc.lock().unwrap();
                        g.state = "downloading".into();
                        g.progress = Some(pct.min(100));
                        g.clone()
                    };
                    let _ = app_for_progress.emit("updater:status", &next);
                },
                || {},
            )
            .await;

        match res {
            Ok(bytes) => {
                let ver = update.version.clone();
                {
                    let mut p = self.pending.lock().unwrap();
                    *p = Some(PendingUpdate {
                        update,
                        bytes: Some(bytes),
                    });
                }
                self.set_status(app, |s| {
                    s.state = "downloaded".into();
                    s.available_version = Some(ver);
                    s.progress = Some(100);
                    s.error = None;
                });
                SimpleResult {
                    ok: true,
                    error: None,
                }
            }
            Err(e) => {
                let msg = e.to_string();
                {
                    let mut p = self.pending.lock().unwrap();
                    *p = Some(PendingUpdate {
                        update,
                        bytes: None,
                    });
                }
                self.set_status(app, |s| {
                    s.state = "error".into();
                    s.error = Some(msg.clone());
                });
                SimpleResult {
                    ok: false,
                    error: Some(msg),
                }
            }
        }
    }

    pub fn install(&self, app: &AppHandle) -> SimpleResult {
        let taken = {
            let mut p = self.pending.lock().unwrap();
            p.take()
        };

        let Some(PendingUpdate {
            update,
            bytes: Some(bytes),
        }) = taken
        else {
            return SimpleResult {
                ok: false,
                error: Some("No downloaded update ready to install.".into()),
            };
        };

        match update.install(&bytes) {
            Ok(()) => {
                app.restart();
            }
            Err(e) => {
                let msg = e.to_string();
                self.set_status(app, |s| {
                    s.state = "error".into();
                    s.error = Some(msg.clone());
                });
                SimpleResult {
                    ok: false,
                    error: Some(msg),
                }
            }
        }
    }
}
