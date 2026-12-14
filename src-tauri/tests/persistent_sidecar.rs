//! Synthetic persistent worker test. No Tauri command or production launch path.
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::thread;
use std::time::Duration;

struct Worker {
    child: Child,
    input: Option<ChildStdin>,
    responses: Receiver<Vec<u8>>,
}

impl Worker {
    fn start() -> Self {
        let entry =
            Path::new(env!("CARGO_MANIFEST_DIR")).join("../engine/persistent_sidecar_entry.py");
        let mut child = Command::new("python")
            .arg("-I")
            .arg(entry)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .expect("Persistent test worker failed to start");
        let input = child.stdin.take().expect("Missing stdin");
        let stdout = child.stdout.take().expect("Missing stdout");
        let (sender, responses) = mpsc::sync_channel(1);
        thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            loop {
                let mut frame = Vec::new();
                let result = (&mut reader).take(1_048_577).read_until(b'\n', &mut frame);
                if !matches!(result, Ok(1..=1_048_576)) || !frame.ends_with(b"\n") {
                    break;
                }
                if sender.send(frame).is_err() {
                    break;
                }
            }
        });
        Self {
            child,
            input: Some(input),
            responses,
        }
    }

    fn send(&mut self, value: &Value) -> Value {
        // This is a fixed small synthetic test payload, not a production writer.
        let mut payload = serde_json::to_vec(value).expect("Cannot encode test frame");
        payload.push(b'\n');
        let input = self.input.as_mut().expect("Worker closed");
        input.write_all(&payload).expect("Cannot send test frame");
        input.flush().expect("Cannot flush test frame");
        let frame = self
            .responses
            .recv_timeout(Duration::from_secs(10))
            .expect("Worker response timed out or closed");
        serde_json::from_slice(&frame).expect("Invalid test response")
    }
}

impl Drop for Worker {
    fn drop(&mut self) {
        drop(self.input.take());
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[test]
fn persistent_worker_handles_multiple_requests_then_rejects_bad_protocol() {
    if std::env::var("PLIVOILE_TEST_SIDECAR").as_deref() != Ok("1") {
        return;
    }
    let mut worker = Worker::start();
    let first = worker.send(&json!({
        "protocol_version": 1,
        "operation": "analyze",
        "text": "🧾 Mail : test@example.invalid"
    }));
    assert_eq!(first["protocol_version"], 1);
    assert_eq!(first["offset_encoding"], "utf16");
    assert_eq!(first["detections"][0]["kind"], "EMAIL");
    assert_eq!(first["detections"][0]["start"], 10);
    assert_eq!(first["detections"][0]["end"], 30);
    let second = worker.send(&json!({
        "protocol_version": 1,
        "operation": "analyze",
        "text": ""
    }));
    assert_eq!(second["detections"], json!([]));
    let failure = worker.send(&json!({
        "protocol_version": 99,
        "operation": "analyze",
        "text": ""
    }));
    assert_eq!(failure, json!({"error": "analysis_failed"}));
}
