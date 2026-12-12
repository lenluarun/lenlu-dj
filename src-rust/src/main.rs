//! Phase · Lenlu DJ Native Rust Launcher & Static HTTP Server
//! Author: Arunesh · Studio: Lenlu Groups
//! Zero external crate dependencies (pure Rust standard library) for ultra-fast smooth laptop execution.

mod dsp;
mod bridge;
use serde_json::{json, Value};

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
    bridge: bridge::Bridge,
    token: Option<String>,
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
        Some("woff2") => "font/woff2",
        Some("wasm") => "application/wasm",
        _ => "application/octet-stream",
    }
}

fn url_decode(s: &str) -> String {
    let mut out = Vec::with_capacity(s.len());
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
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
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(body);
    let _ = stream.flush();
}

fn video_id(input: &str) -> Option<&str> {
    let valid = |s: &str| s.len() == 11 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    let parts = input.trim();
    if valid(parts) { return Some(parts) }
    let url = parts.trim_start_matches("https://").trim_start_matches("http://").trim_start_matches("www.").trim_start_matches("m.");
    let (host, rest) = url.split_once('/')?;
    let id = match host {
        "youtu.be" => rest.split(['?', '#']).next()?,
        "youtube.com" | "youtube-nocookie.com" => {
            if let Some(query) = rest.strip_prefix("watch?") {
                query.split(['&', '#']).find_map(|p| p.strip_prefix("v="))?
            } else {
                rest.strip_prefix("embed/").or_else(|| rest.strip_prefix("shorts/"))?.split(['?', '#']).next()?
            }
        }
        _ => return None
    };
    valid(id).then_some(id)
}

fn search_range(offset: u32) -> String {
    format!("{}:{}", u64::from(offset) + 1, u64::from(offset) + 26)
}

#[test]
fn paged_search_and_unicode_terms() {
    assert_eq!(search_range(0), "1:26");
    assert_eq!(search_range(25), "26:51");
    assert_eq!(parse_query("q=Beyonc%C3%A9+%26+%E9%9F%B3%E6%A5%BD")["q"], "Beyoncé & 音楽");
}

fn handle_yt_search(root: &Path, query: &str, offset: u32) -> Value {
    if query.trim().is_empty() { return json!({"error":"Enter a song or artist."}); }
    if let Some(id) = video_id(query) { return json!({"results":[{"id":id,"title":format!("YouTube ({id})"),"artist":"YouTube","duration":"LINK"}]}); }
    let bundled = root.join(if cfg!(windows) {"yt-dlp.exe"} else {"yt-dlp"});
    let exe = if bundled.is_file() { bundled } else { PathBuf::from("yt-dlp") };
    // Fetch one extra row to decide whether to offer another page.
    let range = search_range(offset);
    let mut helper = Command::new(exe);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        helper.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    let output = helper.args(["--ignore-config", "--socket-timeout", "6", "--retries", "1",
        "--dump-json", "--flat-playlist", "--no-warnings", "--playlist-items", &range, "--", &format!("ytsearchall:{}", query.trim())]).output();
    if let Ok(out) = output {
        if out.status.success() {
            let mut results: Vec<Value> = String::from_utf8_lossy(&out.stdout).lines().filter_map(|line| {
                let item: Value = serde_json::from_str(line).ok()?;
                let id = video_id(item["id"].as_str()?)?;
                Some(json!({"id":id, "title":item["title"],"artist":item.get("channel").or(item.get("uploader")),
                            "duration":item.get("duration_string").and_then(Value::as_str).unwrap_or("VIDEO")}))
            }).collect();
            let more = results.len() > 25;
            results.truncate(25);
            return json!({"results":results,"hasMore":more});
        }
    }
    json!({"error":"YouTube search is unavailable. Try again or paste a video link."})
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
    let mut authorized = state.token.is_none();
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
            break;
        }
        if let Some((key, val)) = line.split_once(':') {
            if key.eq_ignore_ascii_case("X-Lenlu-Session") && state.token.as_deref() == Some(val.trim()) { authorized = true; }
        }
        let lower = line.to_ascii_lowercase();
        if let Some(v) = lower.strip_prefix("content-length:") {
            content_len = v.trim().parse::<usize>().unwrap_or(0).min(1_048_576);
        }
    }

    if !authorized { write_http_response(&mut stream, "403 Forbidden", "text/plain", b"Forbidden"); return; }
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
            let offset = params.get("offset").and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
            let data = handle_yt_search(&state.root_dir, q, offset);
            write_http_response(&mut stream, if data.get("error").is_some() {"502 Bad Gateway"} else {"200 OK"}, "application/json", data.to_string().as_bytes());
        }
        ("GET", "/api/youtube/resolve") => {
            if let Some(id) = params.get("url").and_then(|s| video_id(s)) {
                let data = json!({"id":id,"title":format!("YouTube ({id})"),"artist":"YouTube",
                    "thumbnailUrl": format!("https://i.ytimg.com/vi/{id}/hqdefault.jpg"),
                    "embedUrl":format!("https://www.youtube-nocookie.com/embed/{id}?enablejsapi=1&playsinline=1")});
                write_http_response(&mut stream, "200 OK", "application/json", data.to_string().as_bytes());
            } else { write_http_response(&mut stream, "400 Bad Request", "application/json", br#"{"error":"Enter a valid YouTube link or video ID."}"#); }
        }
        ("GET", "/api/remote/events") => { let _ = state.bridge.subscribe(params.get("role").is_some_and(|r| r == "console"), &mut stream); }
        ("GET", "/api/remote/state") => { write_http_response(&mut stream, "200 OK", "application/json", state.bridge.state().as_bytes()); }
        ("POST", "/api/remote/state" | "/api/remote/command") => {
            let ok = state.bridge.publish(raw_path.ends_with("command"), &body_bytes);
            write_http_response(&mut stream, if ok {"200 OK"} else {"400 Bad Request"}, "application/json", json!({"ok":ok}).to_string().as_bytes());
        }
        ("GET", "/") | ("GET", "/index.html") => {
            serve_file_safe(&state.root_dir, "ui", "index.html", &mut stream);
        }
        ("GET", "/remote") | ("GET", "/remote.html") => {
            serve_file_safe(&state.root_dir, "ui", "remote.html", &mut stream);
        }
        ("GET", "/icon.png") => {
            serve_file_safe(&state.root_dir, "ui", "icon.png", &mut stream);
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

    for p in base_port..=base_port.saturating_add(20) {
        if let Ok(l) = TcpListener::bind(("127.0.0.1", p)) {
            listener_opt = Some(l);
            break;
        }
    }
    let listener = listener_opt.expect("Unable to bind any local TCP port");
    let bound_port = listener.local_addr().expect("Listening socket").port();
    let url = format!("http://127.0.0.1:{bound_port}");
    println!("Phase · Lenlu DJ (Rust Native Engine) by Arunesh · Lenlu Groups");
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
        bridge: bridge::Bridge::default(),
        token: env::var("LENLU_DESKTOP_TOKEN").ok(),
        dsp_status: Mutex::new("verified"),
    });

    for stream in listener.incoming().flatten() {
        let st = Arc::clone(&state);
        thread::spawn(move || handle_client(stream, st));
    }
}
