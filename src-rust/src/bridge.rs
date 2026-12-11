use std::io::Write;
use std::net::TcpStream;
use std::sync::{mpsc, Mutex};
use std::time::Duration;
use serde_json::{json, Value};

#[derive(Default)]
pub struct Bridge {
    state: Mutex<Value>,
    clients: Mutex<Vec<(bool, mpsc::SyncSender<String>)>>,
}
impl Bridge {
    pub fn state(&self) -> String { self.state.lock().unwrap().to_string() }

    pub fn publish(&self, command: bool, body: &[u8]) -> bool {
        let Ok(mut value) = serde_json::from_slice::<Value>(body) else { return false };
        if !value.is_object() || (command && !value["action"].is_string()) { return false; }
        if !command {
            let mut state = self.state.lock().unwrap();
            if !state.is_object() { *state = json!({}); }
            state.as_object_mut().unwrap().extend(value.as_object().unwrap().clone());
            value = state.clone();
        }
        let msg = value.to_string();
        self.clients.lock().unwrap().retain(|(console, tx)| {
            *console != command || tx.try_send(msg.clone()).is_ok()
        });
        true
    }
    pub fn subscribe(&self, console: bool, stream: &mut TcpStream) -> std::io::Result<()> {
        stream.set_write_timeout(Some(Duration::from_secs(5)))?;
        stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n: ready\n\n")?;
        let (tx, rx) = mpsc::sync_channel(64);
        self.clients.lock().unwrap().push((console, tx));
        if !console { writeln!(stream, "data: {}\n", self.state())?; }
        loop {
            match rx.recv_timeout(Duration::from_secs(10)) {
                Ok(msg) => writeln!(stream, "data: {msg}\n")?,
                Err(mpsc::RecvTimeoutError::Timeout) => stream.write_all(b": ping\n\n")?,
                Err(_) => return Ok(()),
            }
        }
    }
}
