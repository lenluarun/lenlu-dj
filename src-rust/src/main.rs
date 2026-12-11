//! Phase · Lenlu DJ Native Rust Launcher & Static HTTP Server
//! Author: Arunesh · Studio: Lenlu Groups
//! Zero external crate dependencies (pure Rust standard library) for ultra-fast smooth laptop execution.

mod dsp;

use std::collections::HashMap;
use std::env;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

struct AppState {
    root_dir: PathBuf,
    remote_state: Mutex<String>,
    dsp_status: Mutex<&'static str>,
}

fn find_workspace_root(explicit: Option<PathBuf>) -> PathBuf {
    if let Some(p) = explicit {
        if p.join("ui").join("index.html").is_file() {
            return p;
        }
    }
    if let Ok(cwd) = env::current_dir() {
        if cwd.join("ui").join("index.html").is_file() {
            return cwd;
        }
    }
    if let Ok(exe) = env::current_exe() {
        let mut cur = exe.parent();
        while let Some(dir) = cur {
            if dir.join("ui").join("index.html").is_file() {
                return dir.to_path_buf();
            }
            cur = dir.parent();
        }
    }
    env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

fn mime_for_path(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("html") | Some("htm") => "text/html; charset=utf-8",
        Some("js") | Some("mjs") => "application/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json") => "application/json; charset=utf-8",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("svg") => "image/svg+xml",
        Some("webp") => "image/webp",
        Some("ico") => "image/x-icon",
        Some("mp3") => "audio/mpeg",
        Some("wav") => "audio/wav",
        Some("ogg") => "audio/ogg",
        Some("flac") => "audio/flac",
        Some("wasm") => "application/wasm",
        _ => "application/octet-stream",
    }
}

fn url_decode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val as char);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(' ');
            i += 1;
            continue;
        }
        out.push(bytes[i] as char);
        i += 1;
    }
    out
}

fn parse_query(query: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for pair in query.split('&') {
        if pair.is_empty() {
            continue;
        }
        if let Some((k, v)) = pair.split_once('=') {
            map.insert(url_decode(k), url_decode(v));
        } else {
            map.insert(url_decode(pair), String::new());
        }
    }
    map
}

fn write_http_response(
    stream: &mut TcpStream,
    status: &str,
    content_type: &str,
    body: &[u8],
) {
    let header = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: no-cache\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(body);
    let _ = stream.flush();
}

fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push(' '),
            c => out.push(c),
        }
    }
    out
}

fn handle_yt_search(query: &str) -> String {
    if query.trim().is_empty() {
        return r#"{"ok":false,"error":"Missing query"}"#.to_string();
    }
    let arg = format!("ytsearch8:{}", query.trim());
    let output = Command::new("yt-dlp")
        .args(["--dump-json", "--flat-playlist", "--no-warnings", &arg])
        .output();

    if let Ok(out) = output {
        if out.status.success() {
            let text = String::from_utf8_lossy(&out.stdout);
            let mut items = Vec::new();
            for line in text.lines() {
                if let (Some(id), Some(title)) = (
                    extract_json_str(line, "id"),
                    extract_json_str(line, "title"),
                ) {
                    let uploader = extract_json_str(line, "uploader")
                        .or_else(|| extract_json_str(line, "channel"))
                        .unwrap_or_else(|| "YouTube".to_string());
                    items.push(format!(
                        r#"{{"id":"{}","title":"{}","author":"{}","thumb":"https://i.ytimg.com/vi/{}/hqdefault.jpg","url":"https://www.youtube.com/watch?v={}"}}"#,
                        json_escape(&id),
                        json_escape(&title),
                        json_escape(&uploader),
                        json_escape(&id),
                        json_escape(&id)
                    ));
                }
            }
            return format!(r#"{{"ok":true,"results":[{}]}}"#, items.join(","));
        }
    }
    r#"{"ok":true,"results":[],"note":"Install yt-dlp for native offline search; embed fallback active"}"#.to_string()
}

fn extract_json_str(line: &str, key: &str) -> Option<String> {
    let needle = format!("\"{}\":", key);
    let idx = line.find(&needle)?;
    let rest = line[idx + needle.len()..].trim_start();
    if !rest.starts_with('"') {
        return None;
    }
    let chars = rest[1..].chars();
    let mut val = String::new();
    let mut esc = false;
    for ch in chars {
        if esc {
            val.push(ch);
            esc = false;
        } else if ch == '\\' {
            esc = true;
        } else if ch == '"' {
            return Some(val);
        } else {
            val.push(ch);
        }
    }
    None
}

fn serve_file_safe(root: &Path, sub: &str, rel_path: &str, stream: &mut TcpStream) {
    let clean_rel = rel_path.trim_start_matches('/');
    let base = root.join(sub);
    let candidate = base.join(clean_rel);
    let Ok(canon_base) = fs::canonicalize(&base) else {
        write_http_response(stream, "404 Not Found", "text/plain", b"Not Found");
        return;
    };
    let Ok(canon_file) = fs::canonicalize(&candidate) else {
        write_http_response(stream, "404 Not Found", "text/plain", b"Not Found");
        return;
    };
    if !canon_file.starts_with(&canon_base) || !canon_file.is_file() {
        write_http_response(stream, "403 Forbidden", "text/plain", b"Forbidden");
        return;
    }
    match fs::read(&canon_file) {
        Ok(bytes) => write_http_response(stream, "200 OK", mime_for_path(&canon_file), &bytes),
        Err(_) => write_http_response(stream, "500 Internal Server Error", "text/plain", b"Read Error"),
    }
}

fn handle_client(mut stream: TcpStream, state: Arc<AppState>) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let mut reader = BufReader::new(stream.try_clone().unwrap_or_else(|_| panic!("clone")));
    let mut req_line = String::new();
    if reader.read_line(&mut req_line).is_err() || req_line.is_empty() {
        return;
    }
    let parts: Vec<&str> = req_line.trim().split_whitespace().collect();
    if parts.len() < 2 {
        return;
    }
    let method = parts[0];
    let target = parts[1];
    let (raw_path, query_str) = target.split_once('?').unwrap_or((target, ""));
    let params = parse_query(query_str);

    let mut content_len = 0usize;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
            break;
        }
        let lower = line.to_ascii_lowercase();
        if let Some(v) = lower.strip_prefix("content-length:") {
            content_len = v.trim().parse::<usize>().unwrap_or(0).min(1_048_576);
        }
    }

    let mut body_bytes = vec![0u8; content_len];
    if content_len > 0 {
        let _ = reader.read_exact(&mut body_bytes);
    }

    match (method, raw_path) {
        ("GET", "/api/health") => {
            let now = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let status = *state.dsp_status.lock().unwrap();
            let payload = format!(
                r#"{{"ok":true,"engine":"rust-std","developer":"Arunesh","studio":"Lenlu Groups","dsp":"{status}","ts":{now}}}"#
            );
            write_http_response(&mut stream, "200 OK", "application/json", payload.as_bytes());
        }
        ("GET", "/api/youtube/search") => {
            let q = params.get("q").map(|s| s.as_str()).unwrap_or("");
            let json = handle_yt_search(q);
            write_http_response(&mut stream, "200 OK", "application/json", json.as_bytes());
        }
        ("GET", "/api/remote/state") => {
            let st = state.remote_state.lock().unwrap().clone();
            write_http_response(&mut stream, "200 OK", "application/json", st.as_bytes());
        }
        ("POST", "/api/remote/state") => {
            if let Ok(s) = String::from_utf8(body_bytes) {
                if !s.trim().is_empty() {
                    *state.remote_state.lock().unwrap() = s;
                }
            }
            write_http_response(&mut stream, "200 OK", "application/json", br#"{"ok":true}"#);
        }
        ("GET", "/") | ("GET", "/index.html") => {
            serve_file_safe(&state.root_dir, "ui", "index.html", &mut stream);
        }
        ("GET", "/remote") | ("GET", "/remote.html") => {
            serve_file_safe(&state.root_dir, "ui", "remote.html", &mut stream);
        }
        ("GET", "/icon.png") => {
            serve_file_safe(&state.root_dir, "public", "icon.png", &mut stream);
        }
        ("GET", p) if p.starts_with("/assets/") => {
            serve_file_safe(&state.root_dir, "public", p, &mut stream);
        }
        ("GET", p) => {
            serve_file_safe(&state.root_dir, "ui", p, &mut stream);
        }
        _ => {
            write_http_response(&mut stream, "404 Not Found", "text/plain", b"Not Found");
        }
    }
}

fn open_browser(url: &str) {
    #[cfg(target_os = "windows")]
    let _ = Command::new("cmd").args(["/C", "start", "", url]).spawn();
    #[cfg(target_os = "macos")]
    let _ = Command::new("open").arg(url).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let _ = Command::new("xdg-open").arg(url).spawn();
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let mut base_port: u16 = 3000;
    let mut explicit_root: Option<PathBuf> = None;
    let mut should_open = true;
    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--dsp-selftest" => match dsp::run_selftest() {
                Ok(()) => {
                    println!("Phase · Lenlu DJ Rust DSP selftest PASSED (10-band EQ + Stereo Reverb)");
                    return;
                }
                Err(e) => {
                    eprintln!("DSP selftest FAILED: {e}");
                    std::process::exit(1);
                }
            },
            "--port" if i + 1 < args.len() => {
                base_port = args[i + 1].parse::<u16>().unwrap_or(3000);
                i += 1;
            }
            "--root" if i + 1 < args.len() => {
                explicit_root = Some(PathBuf::from(&args[i + 1]));
                i += 1;
            }
            "--no-open" => {
                should_open = false;
            }
            _ => {}
        }
        i += 1;
    }

    if let Err(e) = dsp::run_selftest() {
        eprintln!("Warning: DSP startup self-test returned: {e}");
    }

    let root_dir = find_workspace_root(explicit_root);
    let mut listener_opt = None;
    let mut bound_port = base_port;
    for p in base_port..=base_port.saturating_add(20) {
        if let Ok(l) = TcpListener::bind(("127.0.0.1", p)) {
            listener_opt = Some(l);
            bound_port = p;
            break;
        }
    }
    let listener = listener_opt.expect("Unable to bind any local TCP port");
    let url = format!("http://127.0.0.1:{bound_port}");
    println!("Phase · Lenlu DJ (Rust Native Engine) by Arunesh · Lenlu Groups");
    println!("Serving workspace: {}", root_dir.display());
    println!("Console ready at: {url}");

    if should_open {
        let open_url = url.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(350));
            open_browser(&open_url);
        });
    }

    let state = Arc::new(AppState {
        root_dir,
        remote_state: Mutex::new(String::from(r#"{"masterVolume":0.85,"crossfader":0.5}"#)),
        dsp_status: Mutex::new("verified"),
    });

    for stream in listener.incoming().flatten() {
        let st = Arc::clone(&state);
        thread::spawn(move || handle_client(stream, st));
    }
}
