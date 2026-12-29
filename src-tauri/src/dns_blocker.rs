#![allow(dead_code, unused_imports)]

use crate::models::{now_millis, DnsActionResult, DnsBlockedEntry, DnsPresetSite, DnsStatus};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::net::UdpSocket;
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const UPSTREAM_PRIMARY: &str = "1.1.1.1:53";
const UPSTREAM_SECONDARY: &str = "8.8.8.8:53";

const ESSENTIAL_DOMAINS: &[&str] = &[
    "localhost",
    "mrjiyadkhalil.me",
    "clerk.accounts.dev",
    "clerk.com",
    "clerk.dev",
    "firebaseio.com",
    "firebaseapp.com",
    "firestore.googleapis.com",
    "identitytoolkit.googleapis.com",
    "securetoken.googleapis.com",
    "fonts.googleapis.com",
    "fonts.gstatic.com",
];

fn dependency_bundle(domain: &str) -> &'static [&'static str] {
    match domain {
        "youtube.com" => &[
            "youtube.com",
            "youtu.be",
            "googlevideo.com",
            "ytimg.com",
            "ggpht.com",
            "youtube-nocookie.com",
            "gstatic.com",
            "googleapis.com",
            "googleusercontent.com",
        ],
        "meet.google.com" => &[
            "meet.google.com",
            "google.com",
            "gstatic.com",
            "googleapis.com",
            "googleusercontent.com",
            "gvt1.com",
        ],
        "classroom.google.com" => &[
            "classroom.google.com",
            "drive.google.com",
            "docs.google.com",
            "accounts.google.com",
            "gstatic.com",
            "googleapis.com",
            "googleusercontent.com",
        ],
        "zoom.us" => &["zoom.us", "zoomgov.com", "zoomcdn.com", "cloudfront.net"],
        "teams.microsoft.com" => &[
            "teams.microsoft.com",
            "microsoft.com",
            "office.com",
            "live.com",
            "msftauth.net",
            "msecnd.net",
            "skype.com",
            "teams.cdn.office.net",
        ],
        "chatgpt.com" => &[
            "chatgpt.com",
            "openai.com",
            "oaistatic.com",
            "oaiusercontent.com",
            "auth0.com",
            "cloudflare.com",
        ],
        "notion.so" => &["notion.so", "notion.site", "notion-static.com", "amazonaws.com"],
        "coursera.org" => &["coursera.org", "cloudfront.net"],
        "udemy.com" => &["udemy.com", "udemycdn.com", "cloudfront.net"],
        "khanacademy.org" => &[
            "khanacademy.org",
            "kastatic.org",
            "youtube.com",
            "googlevideo.com",
            "ytimg.com",
        ],
        "github.com" => &["github.com", "githubusercontent.com", "githubassets.com"],
        "wikipedia.org" => &["wikipedia.org", "wikimedia.org"],
        "docs.google.com" => &[
            "docs.google.com",
            "drive.google.com",
            "accounts.google.com",
            "gstatic.com",
            "googleapis.com",
            "googleusercontent.com",
        ],
        "10minuteschool.com" => &[
            "10minuteschool.com",
            "cloudfront.net",
            "googleapis.com",
            "gstatic.com",
            "vimeo.com",
            "vimeocdn.com",
        ],
        "udvash.com" => &[
            "udvash.com",
            "udvash-unmesh.com",
            "cloudfront.net",
            "vimeo.com",
            "vimeocdn.com",
            "youtube.com",
            "googlevideo.com",
            "ytimg.com",
        ],
        _ => &[],
    }
}

pub fn get_presets() -> Vec<DnsPresetSite> {
    vec![
        DnsPresetSite { id: "youtube".into(), label: "YouTube".into(), domain: "youtube.com".into() },
        DnsPresetSite { id: "google-meet".into(), label: "Google Meet".into(), domain: "meet.google.com".into() },
        DnsPresetSite { id: "google-classroom".into(), label: "Google Classroom".into(), domain: "classroom.google.com".into() },
        DnsPresetSite { id: "zoom".into(), label: "Zoom".into(), domain: "zoom.us".into() },
        DnsPresetSite { id: "ms-teams".into(), label: "MS Teams".into(), domain: "teams.microsoft.com".into() },
        DnsPresetSite { id: "chatgpt".into(), label: "ChatGPT".into(), domain: "chatgpt.com".into() },
        DnsPresetSite { id: "notion".into(), label: "Notion".into(), domain: "notion.so".into() },
        DnsPresetSite { id: "google-docs".into(), label: "Google Docs".into(), domain: "docs.google.com".into() },
        DnsPresetSite { id: "github".into(), label: "GitHub".into(), domain: "github.com".into() },
        DnsPresetSite { id: "wikipedia".into(), label: "Wikipedia".into(), domain: "wikipedia.org".into() },
        DnsPresetSite { id: "khan-academy".into(), label: "Khan Academy".into(), domain: "khanacademy.org".into() },
        DnsPresetSite { id: "coursera".into(), label: "Coursera".into(), domain: "coursera.org".into() },
        DnsPresetSite { id: "udemy".into(), label: "Udemy".into(), domain: "udemy.com".into() },
        DnsPresetSite { id: "10ms".into(), label: "10 Minute School".into(), domain: "10minuteschool.com".into() },
        DnsPresetSite { id: "udvash".into(), label: "Udvash".into(), domain: "udvash.com".into() },
    ]
}

pub fn normalize_domain(input: &str) -> String {
    let mut d = input.trim().to_lowercase();
    if let Some(rest) = d.strip_prefix("https://") {
        d = rest.to_string();
    } else if let Some(rest) = d.strip_prefix("http://") {
        d = rest.to_string();
    }
    for sep in ['/', '?', '#', ':'] {
        if let Some(idx) = d.find(sep) {
            d.truncate(idx);
        }
    }
    d = d.trim_matches('.').to_string();
    if let Some(rest) = d.strip_prefix("www.") {
        d = rest.to_string();
    }
    d
}

fn hidden_command(program: &str) -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

#[cfg(target_os = "windows")]
fn run_powershell(script: &str) -> Result<String, String> {
    let full = format!("$ProgressPreference = 'SilentlyContinue'\n{}", script);
    let utf16: Vec<u8> = full.encode_utf16().flat_map(|c| c.to_le_bytes()).collect();
    let encoded = BASE64.encode(&utf16);

    let output = hidden_command("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-EncodedCommand",
            &encoded,
        ])
        .output()
        .map_err(|e| e.to_string())?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "PowerShell error".into()
        } else {
            stderr
        });
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

#[cfg(target_os = "windows")]
static CACHED_IS_ADMIN: AtomicBool = AtomicBool::new(false);

pub fn check_is_admin() -> bool {
    #[cfg(target_os = "windows")]
    {
        if CACHED_IS_ADMIN.load(Ordering::Relaxed) {
            return true;
        }
        if let Ok(out) = hidden_command("net").arg("session").output() {
            if out.status.success() {
                CACHED_IS_ADMIN.store(true, Ordering::Relaxed);
                return true;
            }
        }
        if let Ok(out) = hidden_command("fltmc").output() {
            if out.status.success() {
                CACHED_IS_ADMIN.store(true, Ordering::Relaxed);
                return true;
            }
        }
        if let Ok(out) = run_powershell(
            "([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)",
        ) {
            if out.to_lowercase().contains("true") {
                CACHED_IS_ADMIN.store(true, Ordering::Relaxed);
                return true;
            }
        }
        false
    }
    #[cfg(not(target_os = "windows"))]
    {
        if let Ok(out) = Command::new("id").arg("-u").output() {
            return String::from_utf8_lossy(&out.stdout).trim() == "0";
        }
        false
    }
}

pub fn relaunch_as_admin() -> bool {
    #[cfg(target_os = "windows")]
    {
        let exe = match std::env::current_exe() {
            Ok(p) => p,
            Err(_) => return false,
        };
        let exe_escaped = exe.to_string_lossy().replace('\'', "''");
        let cwd_escaped = std::env::current_dir()
            .map(|p| p.to_string_lossy().replace('\'', "''"))
            .unwrap_or_default();
        let cmd = if cwd_escaped.is_empty() {
            format!(
                "Start-Process -FilePath '{}' -ArgumentList @('--elevate-attempted') -Verb RunAs",
                exe_escaped
            )
        } else {
            format!(
                "Start-Process -FilePath '{}' -ArgumentList @('--elevate-attempted') -WorkingDirectory '{}' -Verb RunAs",
                exe_escaped, cwd_escaped
            )
        };
        let utf16: Vec<u8> = cmd.encode_utf16().flat_map(|c| c.to_le_bytes()).collect();
        let encoded = BASE64.encode(&utf16);
        let res = hidden_command("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-EncodedCommand",
                &encoded,
            ])
            .status();
        matches!(res, Ok(s) if s.success())
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

fn parse_dns_query_domain(buf: &[u8]) -> Option<(String, usize)> {
    if buf.len() < 13 {
        return None;
    }
    let mut offset = 12usize;
    let mut labels = Vec::new();
    let mut safety = 0u8;

    while offset < buf.len() && safety < 64 {
        safety += 1;
        let len = buf[offset] as usize;
        if len == 0 {
            offset += 1;
            break;
        }
        if (len & 0xc0) == 0xc0 {
            break;
        }
        offset += 1;
        if offset + len > buf.len() {
            return None;
        }
        let label = String::from_utf8_lossy(&buf[offset..offset + len]).to_lowercase();
        labels.push(label);
        offset += len;
    }

    if labels.is_empty() {
        return None;
    }
    let question_end = (offset + 4).min(buf.len());
    Some((labels.join("."), question_end))
}

fn build_nxdomain_response(query: &[u8], question_end: usize) -> Vec<u8> {
    let end = question_end.min(query.len()).max(12.min(query.len()));
    let mut resp = query[..end].to_vec();
    if resp.len() < 12 {
        return resp;
    }
    let req_flags = u16::from_be_bytes([resp[2], resp[3]]);
    let rd = req_flags & 0x0100;
    let resp_flags: u16 = 0x8000 | rd | 0x0080 | 0x0003;
    let fb = resp_flags.to_be_bytes();
    resp[2] = fb[0];
    resp[3] = fb[1];
    // ANCOUNT = 0, NSCOUNT = 0, ARCOUNT = 0
    resp[6] = 0;
    resp[7] = 0;
    resp[8] = 0;
    resp[9] = 0;
    resp[10] = 0;
    resp[11] = 0;
    resp
}

fn forward_upstream(query: &[u8]) -> Option<Vec<u8>> {
    let sock = UdpSocket::bind("0.0.0.0:0").ok()?;
    let _ = sock.set_read_timeout(Some(Duration::from_millis(2800)));
    let _ = sock.set_write_timeout(Some(Duration::from_millis(1500)));

    if sock.send_to(query, UPSTREAM_PRIMARY).is_err() {
        sock.send_to(query, UPSTREAM_SECONDARY).ok()?;
    }

    let mut reply = [0u8; 4096];
    match sock.recv(&mut reply) {
        Ok(n) if n >= 12 => Some(reply[..n].to_vec()),
        _ => {
            // Try secondary on timeout
            if sock.send_to(query, UPSTREAM_SECONDARY).is_ok() {
                if let Ok(n) = sock.recv(&mut reply) {
                    if n >= 12 {
                        return Some(reply[..n].to_vec());
                    }
                }
            }
            None
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct NetshAdapterBackup {
    name: String,
    mode: String,
    v4: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct DnsBackupFile {
    #[serde(rename = "savedAt")]
    saved_at: String,
    method: String,
    adapters: Vec<NetshAdapterBackup>,
}

#[cfg(target_os = "windows")]
fn get_connected_interfaces_netsh() -> Vec<String> {
    let out = match hidden_command("netsh")
        .args(["interface", "show", "interface"])
        .output()
    {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).to_string(),
        _ => return Vec::new(),
    };

    let mut names = Vec::new();
    for raw in out.lines() {
        let line = raw.trim();
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() >= 4
            && parts[0].eq_ignore_ascii_case("Enabled")
            && parts[1].eq_ignore_ascii_case("Connected")
        {
            // Extract everything after the 3rd column (Type)
            if let Some(pos) = line.find(parts[2]) {
                let after = line[pos + parts[2].len()..].trim();
                if !after.is_empty() && !after.to_lowercase().starts_with("loopback") {
                    names.push(after.to_string());
                }
            }
        }
    }
    names
}

#[cfg(target_os = "windows")]
fn extract_ipv4s(text: &str) -> Vec<String> {
    let mut ips = Vec::new();
    for token in text.split(|c: char| !c.is_ascii_digit() && c != '.') {
        let octets: Vec<&str> = token.split('.').collect();
        if octets.len() == 4 && octets.iter().all(|o| o.parse::<u8>().is_ok()) {
            let ip = token.to_string();
            if !ips.contains(&ip) {
                ips.push(ip);
            }
        }
    }
    ips
}

#[cfg(target_os = "windows")]
fn get_interface_dns_netsh(name: &str) -> NetshAdapterBackup {
    let arg_name = format!("name={}", name);
    let out = hidden_command("netsh")
        .args(["interface", "ipv4", "show", "dnsservers", &arg_name])
        .output();

    if let Ok(o) = out {
        if o.status.success() {
            let text = String::from_utf8_lossy(&o.stdout).to_string();
            let is_dhcp = text.to_lowercase().contains("dhcp");
            let ips = extract_ipv4s(&text);
            return NetshAdapterBackup {
                name: name.to_string(),
                mode: if is_dhcp { "dhcp".into() } else { "static".into() },
                v4: ips,
            };
        }
    }
    NetshAdapterBackup {
        name: name.to_string(),
        mode: "dhcp".into(),
        v4: Vec::new(),
    }
}

#[cfg(target_os = "windows")]
fn backup_and_apply_windows_dns(backup_path: &PathBuf) -> Result<(), String> {
    let connected = get_connected_interfaces_netsh();
    if !connected.is_empty() {
        if !backup_path.exists() {
            let adapters: Vec<NetshAdapterBackup> = connected
                .iter()
                .map(|n| get_interface_dns_netsh(n))
                .collect();
            let backup = DnsBackupFile {
                saved_at: now_millis().to_string(),
                method: "netsh".into(),
                adapters,
            };
            if let Ok(json) = serde_json::to_string_pretty(&backup) {
                let _ = fs::write(backup_path, json);
            }
        }

        let mut applied_any = false;
        let mut last_err = None;
        for name in &connected {
            let arg_name = format!("name={}", name);
            let res = hidden_command("netsh")
                .args([
                    "interface",
                    "ipv4",
                    "set",
                    "dnsservers",
                    &arg_name,
                    "source=static",
                    "address=127.0.0.1",
                    "validate=no",
                ])
                .output();
            match res {
                Ok(o) if o.status.success() => applied_any = true,
                Ok(o) => {
                    last_err = Some(String::from_utf8_lossy(&o.stderr).trim().to_string());
                }
                Err(e) => last_err = Some(e.to_string()),
            }
        }
        if !applied_any {
            if let Some(err) = last_err {
                return Err(err);
            }
        }
        let _ = hidden_command("ipconfig").arg("/flushdns").output();
        return Ok(());
    }

    // PowerShell fallback for non-English Windows locales
    let apply_script = r#"
      $adapters = Get-NetAdapter | Where-Object { $_.Status -eq 'Up' }
      foreach ($a in $adapters) {
        Set-DnsClientServerAddress -InterfaceIndex $a.ifIndex -ServerAddresses @('127.0.0.1') -ErrorAction SilentlyContinue
      }
      ipconfig /flushdns | Out-Null
    "#;
    if !backup_path.exists() {
        let backup = DnsBackupFile {
            saved_at: now_millis().to_string(),
            method: "powershell-dhcp-fallback".into(),
            adapters: Vec::new(),
        };
        if let Ok(json) = serde_json::to_string_pretty(&backup) {
            let _ = fs::write(backup_path, json);
        }
    }
    run_powershell(apply_script)?;
    Ok(())
}

#[cfg(target_os = "windows")]
fn restore_windows_dns(backup_path: &PathBuf) {
    if !backup_path.exists() {
        return;
    }

    let mut restored_via_netsh = false;
    if let Ok(raw) = fs::read_to_string(backup_path) {
        if let Ok(backup) = serde_json::from_str::<DnsBackupFile>(&raw) {
            if backup.method == "netsh" && !backup.adapters.is_empty() {
                for a in &backup.adapters {
                    let arg_name = format!("name={}", a.name);
                    let v4: Vec<&String> = a
                        .v4
                        .iter()
                        .filter(|ip| !ip.is_empty() && ip.as_str() != "127.0.0.1")
                        .collect();
                    if a.mode == "static" && !v4.is_empty() {
                        let addr = format!("address={}", v4[0]);
                        let _ = hidden_command("netsh")
                            .args([
                                "interface",
                                "ipv4",
                                "set",
                                "dnsservers",
                                &arg_name,
                                "source=static",
                                &addr,
                                "validate=no",
                            ])
                            .output();
                        for (idx, ip) in v4.iter().enumerate().skip(1) {
                            let add_addr = format!("address={}", ip);
                            let idx_arg = format!("index={}", idx + 1);
                            let _ = hidden_command("netsh")
                                .args([
                                    "interface",
                                    "ipv4",
                                    "add",
                                    "dnsservers",
                                    &arg_name,
                                    &add_addr,
                                    &idx_arg,
                                    "validate=no",
                                ])
                                .output();
                        }
                    } else {
                        let _ = hidden_command("netsh")
                            .args([
                                "interface",
                                "ipv4",
                                "set",
                                "dnsservers",
                                &arg_name,
                                "source=dhcp",
                            ])
                            .output();
                    }
                }
                restored_via_netsh = true;
            }
        }
    }

    if !restored_via_netsh {
        let names = get_connected_interfaces_netsh();
        if !names.is_empty() {
            for name in &names {
                let arg_name = format!("name={}", name);
                let _ = hidden_command("netsh")
                    .args([
                        "interface",
                        "ipv4",
                        "set",
                        "dnsservers",
                        &arg_name,
                        "source=dhcp",
                    ])
                    .output();
            }
        } else {
            let _ = run_powershell(
                "Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | ForEach-Object { Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ResetServerAddresses -ErrorAction SilentlyContinue }",
            );
        }
    }

    let _ = hidden_command("ipconfig").arg("/flushdns").output();
    let _ = fs::remove_file(backup_path);
}

struct DnsInner {
    is_active: bool,
    allowed_input_domains: Vec<String>,
    expanded_allowed: HashSet<String>,
    blocked_count: u64,
    allowed_count: u64,
    recent_blocked: Vec<DnsBlockedEntry>,
    last_error: Option<String>,
}

pub struct LocalDnsBlocker {
    backup_path: PathBuf,
    running: Arc<AtomicBool>,
    inner: Arc<Mutex<DnsInner>>,
}

impl LocalDnsBlocker {
    pub fn new(user_data_dir: PathBuf) -> Self {
        let mut expanded = HashSet::new();
        for d in ESSENTIAL_DOMAINS {
            expanded.insert((*d).to_string());
        }
        Self {
            backup_path: user_data_dir.join("dns-backup.json"),
            running: Arc::new(AtomicBool::new(false)),
            inner: Arc::new(Mutex::new(DnsInner {
                is_active: false,
                allowed_input_domains: Vec::new(),
                expanded_allowed: expanded,
                blocked_count: 0,
                allowed_count: 0,
                recent_blocked: Vec::new(),
                last_error: None,
            })),
        }
    }

    pub fn is_active(&self) -> bool {
        self.running.load(Ordering::Relaxed)
    }

    pub fn recover_from_crash_if_needed(&self) {
        #[cfg(target_os = "windows")]
        {
            if self.backup_path.exists() {
                restore_windows_dns(&self.backup_path);
            }
        }
    }

    fn rebuild_allowed_set(inner: &mut DnsInner, domains: Vec<String>) {
        let mut cleaned = Vec::new();
        let mut seen = HashSet::new();
        for d in domains {
            let norm = normalize_domain(&d);
            if !norm.is_empty() && seen.insert(norm.clone()) {
                cleaned.push(norm);
            }
        }

        let mut expanded = HashSet::new();
        for d in ESSENTIAL_DOMAINS {
            expanded.insert((*d).to_string());
        }
        for d in &cleaned {
            expanded.insert(d.clone());
            for dep in dependency_bundle(d) {
                expanded.insert((*dep).to_string());
            }
        }

        inner.allowed_input_domains = cleaned;
        inner.expanded_allowed = expanded;
    }

    fn is_domain_allowed(expanded: &HashSet<String>, query_domain: &str) -> bool {
        let domain = query_domain.trim_end_matches('.').to_lowercase();
        if domain.is_empty() {
            return false;
        }
        if expanded.contains(&domain) {
            return true;
        }
        let parts: Vec<&str> = domain.split('.').collect();
        if parts.len() > 2 {
            for i in 1..(parts.len() - 1) {
                let candidate = parts[i..].join(".");
                if expanded.contains(&candidate) {
                    return true;
                }
            }
        }
        false
    }

    pub fn get_status(&self) -> DnsStatus {
        let g = self.inner.lock().unwrap();
        DnsStatus {
            is_active: g.is_active,
            allowed_domains: g.allowed_input_domains.clone(),
            blocked_count: g.blocked_count,
            allowed_count: g.allowed_count,
            recent_blocked: g.recent_blocked.iter().take(15).cloned().collect(),
            last_error: g.last_error.clone(),
        }
    }

    fn emit_status(&self, app: &AppHandle) {
        let status = self.get_status();
        let _ = app.emit("dns:status-change", &status);
    }

    pub fn update_allowed_domains(&self, app: &AppHandle, domains: Vec<String>) -> DnsStatus {
        {
            let mut g = self.inner.lock().unwrap();
            Self::rebuild_allowed_set(&mut g, domains);
        }
        self.emit_status(app);
        self.get_status()
    }

    pub fn start(&self, app: &AppHandle, domains: Vec<String>) -> DnsActionResult {
        {
            let mut g = self.inner.lock().unwrap();
            g.last_error = None;
            Self::rebuild_allowed_set(&mut g, domains);
            if g.is_active {
                drop(g);
                self.emit_status(app);
                return DnsActionResult {
                    ok: true,
                    needs_admin: None,
                    error: None,
                    status: Some(self.get_status()),
                };
            }
        }

        #[cfg(not(target_os = "windows"))]
        {
            let err_msg = "Local DNS Whitelist Blocker currently requires Windows Administrator privileges.".to_string();
            {
                let mut g = self.inner.lock().unwrap();
                g.last_error = Some(err_msg.clone());
            }
            self.emit_status(app);
            return DnsActionResult {
                ok: false,
                needs_admin: Some(false),
                error: Some(err_msg),
                status: Some(self.get_status()),
            };
        }

        #[cfg(target_os = "windows")]
        {
            if !check_is_admin() {
                let err_msg = "Administrator privileges are required to activate the Local DNS Whitelist Blocker.".to_string();
                {
                    let mut g = self.inner.lock().unwrap();
                    g.last_error = Some(err_msg.clone());
                }
                self.emit_status(app);
                return DnsActionResult {
                    ok: false,
                    needs_admin: Some(true),
                    error: Some(err_msg),
                    status: Some(self.get_status()),
                };
            }

            let sock_v4 = match UdpSocket::bind("127.0.0.1:53") {
                Ok(s) => s,
                Err(e) => {
                    let err_msg = format!("Failed to bind local DNS server on 127.0.0.1:53: {}", e);
                    {
                        let mut g = self.inner.lock().unwrap();
                        g.last_error = Some(err_msg.clone());
                    }
                    self.emit_status(app);
                    return DnsActionResult {
                        ok: false,
                        needs_admin: None,
                        error: Some(err_msg),
                        status: Some(self.get_status()),
                    };
                }
            };
            let _ = sock_v4.set_read_timeout(Some(Duration::from_millis(300)));

            let sock_v6 = UdpSocket::bind("[::1]:53").ok();
            if let Some(ref s6) = sock_v6 {
                let _ = s6.set_read_timeout(Some(Duration::from_millis(300)));
            }

            if let Err(e) = backup_and_apply_windows_dns(&self.backup_path) {
                drop(sock_v4);
                drop(sock_v6);
                restore_windows_dns(&self.backup_path);
                let err_msg = format!("Failed to apply Windows DNS: {}", e);
                {
                    let mut g = self.inner.lock().unwrap();
                    g.last_error = Some(err_msg.clone());
                }
                self.emit_status(app);
                return DnsActionResult {
                    ok: false,
                    needs_admin: None,
                    error: Some(err_msg),
                    status: Some(self.get_status()),
                };
            }

            {
                let mut g = self.inner.lock().unwrap();
                g.is_active = true;
                g.blocked_count = 0;
                g.allowed_count = 0;
                g.recent_blocked.clear();
                g.last_error = None;
            }
            self.running.store(true, Ordering::SeqCst);

            Self::spawn_dns_loop(sock_v4, self.running.clone(), self.inner.clone(), app.clone());
            if let Some(s6) = sock_v6 {
                Self::spawn_dns_loop(s6, self.running.clone(), self.inner.clone(), app.clone());
            }

            self.emit_status(app);
            DnsActionResult {
                ok: true,
                needs_admin: None,
                error: None,
                status: Some(self.get_status()),
            }
        }
    }

    #[cfg(target_os = "windows")]
    fn spawn_dns_loop(
        sock: UdpSocket,
        running: Arc<AtomicBool>,
        inner: Arc<Mutex<DnsInner>>,
        app: AppHandle,
    ) {
        thread::spawn(move || {
            let mut buf = [0u8; 4096];
            while running.load(Ordering::Relaxed) {
                match sock.recv_from(&mut buf) {
                    Ok((len, src)) => {
                        let packet = buf[..len].to_vec();
                        let Some((domain, q_end)) = parse_dns_query_domain(&packet) else {
                            continue;
                        };
                        let allowed = {
                            let g = inner.lock().unwrap();
                            Self::is_domain_allowed(&g.expanded_allowed, &domain)
                        };
                        if allowed {
                            {
                                let mut g = inner.lock().unwrap();
                                g.allowed_count += 1;
                            }
                            if let Ok(sock_clone) = sock.try_clone() {
                                thread::spawn(move || {
                                    if let Some(reply) = forward_upstream(&packet) {
                                        let _ = sock_clone.send_to(&reply, src);
                                    }
                                });
                            }
                        } else {
                            let nx = build_nxdomain_response(&packet, q_end);
                            let _ = sock.send_to(&nx, src);
                            let status = {
                                let mut g = inner.lock().unwrap();
                                g.blocked_count += 1;
                                g.recent_blocked.retain(|item| item.domain != domain);
                                g.recent_blocked.insert(
                                    0,
                                    DnsBlockedEntry {
                                        domain,
                                        timestamp: now_millis(),
                                    },
                                );
                                g.recent_blocked.truncate(40);
                                DnsStatus {
                                    is_active: g.is_active,
                                    allowed_domains: g.allowed_input_domains.clone(),
                                    blocked_count: g.blocked_count,
                                    allowed_count: g.allowed_count,
                                    recent_blocked: g.recent_blocked.iter().take(15).cloned().collect(),
                                    last_error: g.last_error.clone(),
                                }
                            };
                            let _ = app.emit("dns:status-change", &status);
                        }
                    }
                    Err(ref e)
                        if e.kind() == std::io::ErrorKind::WouldBlock
                            || e.kind() == std::io::ErrorKind::TimedOut =>
                    {
                        continue;
                    }
                    Err(_) => {
                        if !running.load(Ordering::Relaxed) {
                            break;
                        }
                        thread::sleep(Duration::from_millis(50));
                    }
                }
            }
        });
    }

    pub fn stop(&self, app: &AppHandle) -> DnsActionResult {
        self.running.store(false, Ordering::SeqCst);
        {
            let mut g = self.inner.lock().unwrap();
            g.is_active = false;
        }
        #[cfg(target_os = "windows")]
        {
            restore_windows_dns(&self.backup_path);
        }
        self.emit_status(app);
        DnsActionResult {
            ok: true,
            needs_admin: None,
            error: None,
            status: Some(self.get_status()),
        }
    }
}
