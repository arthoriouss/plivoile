//! Test-only local IPC harness. Not exposed as a Tauri command.

use serde_json::{json, Value};
use std::io::{Read, Write};
use std::path::Path;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

const MAX_RESPONSE: u64 = 1_048_576;

fn valid_response(text: &str, value: &Value) -> bool {
    let Some(object) = value.as_object() else {
        return false;
    };
    if object.len() != 3 || value["protocol_version"] != 1 || value["offset_encoding"] != "utf16" {
        return false;
    }
    let Some(hits) = value["detections"].as_array() else {
        return false;
    };
    if hits.len() > 10_000 {
        return false;
    }
    let mut boundaries = vec![0_u64];
    for ch in text.chars() {
        boundaries.push(boundaries.last().copied().unwrap_or(0) + ch.len_utf16() as u64);
    }
    hits.iter().all(|hit| {
        let Some(fields) = hit.as_object() else {
            return false;
        };
        let (Some(start), Some(end)) = (hit["start"].as_u64(), hit["end"].as_u64()) else {
            return false;
        };
        fields.len() == 5
            && start < end
            && boundaries.binary_search(&start).is_ok()
            && boundaries.binary_search(&end).is_ok()
            && matches!(
                hit["kind"].as_str(),
                Some("EMAIL" | "TEL" | "IBAN" | "TVA" | "SIREN" | "SIRET" | "ORG" | "PER")
            )
            && hit["detector"] == "fr-rules"
            && fields.get("confidence").is_some_and(Value::is_null)
    })
}

fn invoke(payload: &[u8]) -> (bool, Value) {
    // Trusted developer/CI interpreter and static repository path only.
    // The test payload never appears in argv or environment variables.
    let entry = Path::new(env!("CARGO_MANIFEST_DIR")).join("../engine/sidecar_entry.py");
    let mut child = Command::new("python")
        .arg("-I")
        .arg(entry)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .expect("Test sidecar could not start");
    let mut stdin = child.stdin.take().expect("Missing stdin");
    let stdout = child.stdout.take().expect("Missing stdout");
    let reader = thread::spawn(move || {
        let mut bytes = Vec::new();
        stdout.take(MAX_RESPONSE + 1).read_to_end(&mut bytes)?;
        Ok::<_, std::io::Error>(bytes)
    });
    let payload = payload.to_vec();
    let writer = thread::spawn(move || stdin.write_all(&payload));
    let started = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().expect("Test sidecar wait failed") {
            break status;
        }
        if started.elapsed() > Duration::from_secs(10) {
            let _ = child.kill();
            let _ = child.wait();
            panic!("Test sidecar timed out");
        }
        thread::sleep(Duration::from_millis(10));
    };
    writer
        .join()
        .expect("Test writer failed")
        .expect("Test request failed");
    let bytes = reader
        .join()
        .expect("Test reader failed")
        .expect("Test response failed");
    assert!(bytes.len() as u64 <= MAX_RESPONSE, "Response too large");
    let value = serde_json::from_slice(&bytes).expect("Invalid test response");
    (status.success(), value)
}

#[test]
fn rejects_split_surrogate_offsets() {
    let invalid = json!({
        "protocol_version": 1,
        "offset_encoding": "utf16",
        "detections": [{"start": 1, "end": 2, "kind": "PER", "detector": "fr-rules", "confidence": null}]
    });
    assert!(!valid_response("🧾x", &invalid));
}

#[test]
fn cross_language_round_trip() {
    // The existing desktop CI enables this after installing Python.
    if std::env::var("PLIVOILE_TEST_SIDECAR").as_deref() != Ok("1") {
        return;
    }
    let text = "🧾 Mail : test@example.invalid";
    let payload = serde_json::to_vec(&json!({
        "protocol_version": 1,
        "operation": "analyze",
        "text": text
    }))
    .expect("Test serialization failed");
    let (success, response) = invoke(&payload);
    assert!(success);
    assert!(valid_response(text, &response));
    assert_eq!(response["detections"][0]["start"], 10);
    assert_eq!(response["detections"][0]["end"], 30);
    let (success, error) = invoke(br#"{"protocol_version":99,"operation":"analyze","text":"x"}"#);
    assert!(!success);
    assert_eq!(error, json!({"error": "analysis_failed"}));
}
