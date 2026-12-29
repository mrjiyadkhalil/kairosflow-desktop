use crate::models::{now_millis, DesktopAuthUser};
use rand::RngCore;
use std::fs;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::thread;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_opener::OpenerExt;
use url::Url;

const WEBSITE_ORIGIN: &str = "https://mrjiyadkhalil.me";
const PREFERRED_LOCAL_PORT: u16 = 41735;

pub struct DesktopAuthManager {
    store_path: PathBuf,
    port: u16,
    pending_state: Arc<Mutex<Option<String>>>,
}

impl DesktopAuthManager {
    pub fn start(user_data_dir: PathBuf, app: AppHandle) -> Self {
        let store_path = user_data_dir.join("desktop-auth.json");
        let pending_state: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));

        let listener = TcpListener::bind(("127.0.0.1", PREFERRED_LOCAL_PORT))
            .or_else(|_| TcpListener::bind(("127.0.0.1", 0)));

        let port = match &listener {
            Ok(l) => l.local_addr().map(|a| a.port()).unwrap_or(PREFERRED_LOCAL_PORT),
            Err(_) => PREFERRED_LOCAL_PORT,
        };

        if let Ok(listener) = listener {
            let pending_clone = pending_state.clone();
            let store_clone = store_path.clone();
            thread::spawn(move || {
                for stream in listener.incoming().flatten() {
                    handle_connection(stream, &pending_clone, &store_clone, &app, port);
                }
            });
        }

        Self {
            store_path,
            port,
            pending_state,
        }
    }

    pub fn get_user(&self) -> Option<DesktopAuthUser> {
        let raw = fs::read_to_string(&self.store_path).ok()?;
        let user: DesktopAuthUser = serde_json::from_str(&raw).ok()?;
        if user.id.is_empty() {
            None
        } else {
            Some(user)
        }
    }

    pub fn sign_in_via_website(&self, app: &AppHandle) -> bool {
        let mut bytes = [0u8; 16];
        rand::thread_rng().fill_bytes(&mut bytes);
        let state_hex: String = bytes.iter().map(|b| format!("{:02x}", b)).collect();
        {
            let mut g = self.pending_state.lock().unwrap();
            *g = Some(state_hex.clone());
        }

        let callback = format!("http://127.0.0.1:{}/auth-callback", self.port);
        let mut url = match Url::parse(&format!("{}/desktop-auth", WEBSITE_ORIGIN)) {
            Ok(u) => u,
            Err(_) => return false,
        };
        url.query_pairs_mut()
            .append_pair("callback", &callback)
            .append_pair("state", &state_hex);

        app.opener().open_url(url.as_str(), None::<&str>).is_ok()
    }

    pub fn sign_out(&self, app: &AppHandle) -> bool {
        if self.store_path.exists() {
            let _ = fs::remove_file(&self.store_path);
        }
        let _ = app.emit("auth:user-changed", Option::<DesktopAuthUser>::None);
        true
    }
}

fn handle_connection(
    mut stream: std::net::TcpStream,
    pending_state: &Arc<Mutex<Option<String>>>,
    store_path: &PathBuf,
    app: &AppHandle,
    port: u16,
) {
    let mut buf = [0u8; 8192];
    let n = match stream.read(&mut buf) {
        Ok(n) if n > 0 => n,
        _ => return,
    };

    let req_str = String::from_utf8_lossy(&buf[..n]);
    let first_line = req_str.lines().next().unwrap_or("");
    let path_and_query = first_line.split_whitespace().nth(1).unwrap_or("/");

    let full_url = format!("http://127.0.0.1:{}{}", port, path_and_query);
    let parsed = match Url::parse(&full_url) {
        Ok(u) => u,
        Err(_) => {
            write_http(&mut stream, 400, "Bad Request");
            return;
        }
    };

    if parsed.path() != "/auth-callback" {
        write_http(&mut stream, 404, "Not Found");
        return;
    }

    let mut uid = String::new();
    let mut name = String::from("KairosFlow User");
    let mut email = String::new();
    let mut image = String::new();
    let mut state = String::new();

    for (k, v) in parsed.query_pairs() {
        match k.as_ref() {
            "uid" => uid = v.into_owned(),
            "name" => {
                if !v.is_empty() {
                    name = v.into_owned();
                }
            }
            "email" => email = v.into_owned(),
            "image" => image = v.into_owned(),
            "state" => state = v.into_owned(),
            _ => {}
        }
    }

    let state_valid = {
        let g = pending_state.lock().unwrap();
        match g.as_ref() {
            Some(expected) if !state.is_empty() => expected == &state,
            _ => true,
        }
    };

    if uid.is_empty() || !state_valid {
        write_http(
            &mut stream,
            400,
            "<h2>Invalid login callback. Please click Sign In again from KairosFlow Desktop.</h2>",
        );
        return;
    }

    {
        let mut g = pending_state.lock().unwrap();
        *g = None;
    }

    let first_name = name.split_whitespace().next().unwrap_or(&name).to_string();
    let user = DesktopAuthUser {
        id: uid,
        full_name: name.clone(),
        first_name,
        email,
        image_url: image,
        connected_at: Some(now_millis().to_string()),
    };

    if let Ok(json) = serde_json::to_string_pretty(&user) {
        let _ = fs::write(store_path, json);
    }

    let _ = app.emit("auth:user-changed", Some(&user));
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }

    let safe_name = name.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    let html = format!(
        r#"<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>KairosFlow Desktop Connected</title>
    <style>
      body {{ margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; background:#121210; color:#eae6df; font-family:system-ui,sans-serif; }}
      .card {{ background:#1b1a17; border:1px solid rgba(234,230,223,0.12); border-radius:18px; padding:28px 32px; text-align:center; max-width:400px; }}
      h2 {{ margin:0 0 8px; color:#c9a26b; }}
      p {{ margin:0; color:#98938a; font-size:14px; line-height:1.5; }}
    </style>
  </head>
  <body>
    <div class="card">
      <h2>&#x2713; Connected to KairosFlow Desktop</h2>
      <p>Signed in as <strong>{}</strong>.<br/>Your stats &amp; sessions are now syncing with mrjiyadkhalil.me. You can close this tab.</p>
    </div>
    <script>setTimeout(() => {{ try {{ window.close(); }} catch {{}} }}, 1500);</script>
  </body>
</html>"#,
        safe_name
    );

    write_http(&mut stream, 200, &html);
}

fn write_http(stream: &mut std::net::TcpStream, status: u16, body: &str) {
    let reason = match status {
        200 => "OK",
        400 => "Bad Request",
        404 => "Not Found",
        _ => "Error",
    };
    let resp = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        status,
        reason,
        body.len(),
        body
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}
