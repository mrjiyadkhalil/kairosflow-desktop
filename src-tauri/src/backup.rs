use crate::models::{BackupExportPayload, BackupExportResult, BackupImportResult};
use std::fs;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

pub fn export_file(app: &AppHandle, payload: BackupExportPayload) -> BackupExportResult {
    let mut builder = app
        .dialog()
        .file()
        .set_title("Save KairosFlow Backup / Export")
        .set_file_name(if payload.default_name.is_empty() {
            "kairosflow-backup.json"
        } else {
            &payload.default_name
        });

    if let Some(filters) = &payload.filters {
        for f in filters {
            let exts: Vec<&str> = f.extensions.iter().map(|s| s.as_str()).collect();
            if !exts.is_empty() {
                builder = builder.add_filter(&f.name, &exts);
            }
        }
    }

    let picked = builder.blocking_save_file();
    let Some(file_path) = picked else {
        return BackupExportResult {
            ok: false,
            canceled: Some(true),
            file_path: None,
            error: None,
        };
    };

    let path_buf = match file_path.into_path() {
        Ok(p) => p,
        Err(e) => {
            return BackupExportResult {
                ok: false,
                canceled: None,
                file_path: None,
                error: Some(e.to_string()),
            };
        }
    };

    match fs::write(&path_buf, payload.content.as_bytes()) {
        Ok(()) => BackupExportResult {
            ok: true,
            canceled: None,
            file_path: Some(path_buf.to_string_lossy().to_string()),
            error: None,
        },
        Err(e) => BackupExportResult {
            ok: false,
            canceled: None,
            file_path: None,
            error: Some(e.to_string()),
        },
    }
}

pub fn import_json(app: &AppHandle) -> BackupImportResult {
    let picked = app
        .dialog()
        .file()
        .set_title("Restore KairosFlow JSON Backup")
        .add_filter("KairosFlow Backup (JSON)", &["json"])
        .blocking_pick_file();

    let Some(file_path) = picked else {
        return BackupImportResult {
            ok: false,
            canceled: Some(true),
            file_path: None,
            content: None,
            error: None,
        };
    };

    let path_buf = match file_path.into_path() {
        Ok(p) => p,
        Err(e) => {
            return BackupImportResult {
                ok: false,
                canceled: None,
                file_path: None,
                content: None,
                error: Some(e.to_string()),
            };
        }
    };

    match fs::read_to_string(&path_buf) {
        Ok(content) => BackupImportResult {
            ok: true,
            canceled: None,
            file_path: Some(path_buf.to_string_lossy().to_string()),
            content: Some(content),
            error: None,
        },
        Err(e) => BackupImportResult {
            ok: false,
            canceled: None,
            file_path: None,
            content: None,
            error: Some(e.to_string()),
        },
    }
}
