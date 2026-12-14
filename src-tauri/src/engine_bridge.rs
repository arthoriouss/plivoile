//! Debug-only synthetic local engine check; no document or path argument.
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::path::Path;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

const ERROR: &str = "Le moteur expérimental est indisponible.";
const MAX_RESPONSE: u64 = 1_048_576;
const SAMPLE: &str = "🧾 Mail : test@example.invalid";

fn check_engine(interpreter: &Path, timeout: Duration) -> Result<bool, String> {
    let entry = Path::new(env!("CARGO_MANIFEST_DIR")).join("../engine/sidecar_entry.py");
    let payload = serde_json::to_vec(&json!({
        "protocol_version": 1,
        "operation": "analyze",
        "text": SAMPLE
    }))
    .map_err(|_| ERROR)?;
    let mut child = Command::new(interpreter)
        .arg("-I")
        .arg(entry)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| ERROR)?;
    let result = (|| -> Result<bool, String> {
        let mut input = child.stdin.take().ok_or(ERROR)?;
        let output = child.stdout.take().ok_or(ERROR)?;
        let writer = thread::spawn(move || input.write_all(&payload));
        let reader = thread::spawn(move || {
            let mut bytes = Vec::new();
            output.take(MAX_RESPONSE + 1).read_to_end(&mut bytes)?;
            Ok::<_, std::io::Error>(bytes)
        });
        let started = Instant::now();
        let status = loop {
            if let Some(status) = child.try_wait().map_err(|_| ERROR)? {
                break status;
            }
            if started.elapsed() > timeout {
                return Err(ERROR.into());
            }
            thread::sleep(Duration::from_millis(10));
        };
        writer.join().map_err(|_| ERROR)?.map_err(|_| ERROR)?;
        let bytes = reader.join().map_err(|_| ERROR)?.map_err(|_| ERROR)?;
        if !status.success() || bytes.len() as u64 > MAX_RESPONSE {
            return Err(ERROR.into());
        }
        let response: Value = serde_json::from_slice(&bytes).map_err(|_| ERROR)?;
        validate_response(&response)
    })();
    let _ = child.kill();
    let _ = child.wait();
    result
}

fn validate_response(response: &Value) -> Result<bool, String> {
    let expected = json!({
        "protocol_version": 1,
        "offset_encoding": "utf16",
        "detections": [{
            "start": 10, "end": 30, "kind": "EMAIL",
            "detector": "fr-rules", "confidence": null
        }]
    });
    if *response == expected {
        Ok(true)
    } else {
        Err(ERROR.into())
    }
}

#[cfg(debug_assertions)]
#[tauri::command]
pub async fn check_local_engine() -> Result<bool, String> {
    // The local developer selects a trusted absolute interpreter when launching
    // the debug application, not through frontend input.
    let path = std::env::var_os("PLIVOILE_DEV_PYTHON").ok_or(ERROR)?;
    let path = std::path::PathBuf::from(path);
    if !path.is_absolute() || !path.is_file() {
        return Err(ERROR.into());
    }
    tauri::async_runtime::spawn_blocking(move || check_engine(&path, Duration::from_secs(10)))
        .await
        .map_err(|_| ERROR)?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_empty_or_unexpected_response() {
        assert!(validate_response(&json!({"detections": []})).is_err());
    }

    #[test]
    fn synthetic_engine_check() {
        if std::env::var("PLIVOILE_TEST_SIDECAR").as_deref() != Ok("1") {
            return;
        }
        // Shared Windows CI runners can start Python slowly under build load.
        // Keep the interactive timeout unchanged and never retry a failing test.
        assert_eq!(
            check_engine(Path::new("python"), Duration::from_secs(30)),
            Ok(true)
        );
    }
}
