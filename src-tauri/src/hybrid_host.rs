//! Debug-only persistent local worker host. No export or file commands.
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::thread;
use std::time::{Duration, Instant};

const ERROR: &str = "Le moteur NLP local est indisponible.";
const LIMIT: usize = 1_048_576;
const BUDGET: usize = 128;
const TIMEOUT: Duration = Duration::from_secs(120);

struct Worker {
    child: Child,
    input: Option<ChildStdin>,
    responses: Receiver<Vec<u8>>,
    remaining: usize,
}

impl Worker {
    fn start(command: &mut Command) -> Result<Self, String> {
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| ERROR)?;
        let Some(input) = child.stdin.take() else {
            let _ = child.kill();
            let _ = child.wait();
            return Err(ERROR.into());
        };
        let Some(output) = child.stdout.take() else {
            let _ = child.kill();
            let _ = child.wait();
            return Err(ERROR.into());
        };
        let (sender, responses) = mpsc::sync_channel(1);
        thread::spawn(move || {
            let mut reader = BufReader::new(output);
            loop {
                let mut frame = Vec::new();
                let result = (&mut reader)
                    .take((LIMIT + 1) as u64)
                    .read_until(b'\n', &mut frame);
                if !matches!(result, Ok(1..=LIMIT)) || !frame.ends_with(b"\n") {
                    break;
                }
                if sender.send(frame).is_err() {
                    break;
                }
            }
        });
        Ok(Self {
            child,
            input: Some(input),
            responses,
            remaining: BUDGET,
        })
    }

    fn analyze(&mut self, text: &str) -> Result<Value, String> {
        if self.remaining == 0 || text.chars().count() > 100_000 {
            return Err(ERROR.into());
        }
        let mut payload = serde_json::to_vec(&json!({
            "protocol_version": 1, "operation": "analyze", "text": text
        }))
        .map_err(|_| ERROR)?;
        if payload.len() > LIMIT {
            return Err(ERROR.into());
        }
        payload.push(b'\n');
        let mut input = self.input.take().ok_or(ERROR)?;
        let (sender, written) = mpsc::sync_channel(1);
        let started = Instant::now();
        thread::spawn(move || {
            if input
                .write_all(&payload)
                .and_then(|_| input.flush())
                .is_ok()
            {
                let _ = sender.send(input);
            }
        });
        self.input = Some(written.recv_timeout(TIMEOUT).map_err(|_| ERROR)?);
        let frame = self
            .responses
            .recv_timeout(TIMEOUT.saturating_sub(started.elapsed()))
            .map_err(|_| ERROR)?;
        let response: Value = serde_json::from_slice(&frame).map_err(|_| ERROR)?;
        validate(text, &response)?;
        self.remaining -= 1;
        Ok(response)
    }
}

impl Drop for Worker {
    fn drop(&mut self) {
        drop(self.input.take());
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn validate(text: &str, response: &Value) -> Result<(), String> {
    let object = response.as_object().ok_or(ERROR)?;
    if object.len() != 3
        || response["protocol_version"] != 1
        || response["offset_encoding"] != "utf16"
    {
        return Err(ERROR.into());
    }
    let hits = response["detections"].as_array().ok_or(ERROR)?;
    if hits.len() > 10_000 {
        return Err(ERROR.into());
    }
    let mut boundaries = vec![0_u64];
    for c in text.chars() {
        boundaries.push(boundaries.last().copied().unwrap_or(0) + c.len_utf16() as u64);
    }
    for hit in hits {
        let start = hit["start"].as_u64().ok_or(ERROR)?;
        let end = hit["end"].as_u64().ok_or(ERROR)?;
        if hit.as_object().is_none_or(|o| o.len() != 5)
            || start >= end
            || boundaries.binary_search(&start).is_err()
            || boundaries.binary_search(&end).is_err()
            || !matches!(
                hit["kind"].as_str(),
                Some(
                    "PER"
                        | "ORG"
                        | "LOC"
                        | "ADR"
                        | "DOB"
                        | "EMP"
                        | "NIR"
                        | "REF"
                        | "EMAIL"
                        | "TEL"
                        | "IBAN"
                        | "TVA"
                        | "SIREN"
                        | "SIRET"
                )
            )
            || !matches!(
                hit["detector"].as_str(),
                Some("fr-rules" | "presidio-business-fr" | "gliner-multi-v21")
            )
        {
            return Err(ERROR.into());
        }
        let score = hit.get("confidence").ok_or(ERROR)?;
        if !score.is_null() && !score.as_f64().is_some_and(|s| (0.0..=1.0).contains(&s)) {
            return Err(ERROR.into());
        }
    }
    Ok(())
}

// Keep application credentials, proxy settings and Python search paths out of
// the worker. This is environment hygiene, not a filesystem or network sandbox.
fn restrict_environment(command: &mut Command) -> &mut Command {
    command.env_clear();
    for key in ["SystemRoot", "WINDIR", "TEMP", "TMP", "TMPDIR"] {
        if let Some(value) = std::env::var_os(key) {
            command.env(key, value);
        }
    }
    command
        .env("HF_HUB_OFFLINE", "1")
        .env("TRANSFORMERS_OFFLINE", "1")
        .env("HF_HUB_DISABLE_TELEMETRY", "1")
        .env("OMP_NUM_THREADS", "2")
        .env("MKL_NUM_THREADS", "2")
}

fn configured_worker() -> Result<Worker, String> {
    // All paths come from the trusted developer launcher, never the frontend.
    let interpreter =
        std::path::PathBuf::from(std::env::var_os("PLIVOILE_DEV_PYTHON").ok_or(ERROR)?);
    let model = std::path::PathBuf::from(std::env::var_os("PLIVOILE_DEV_GLINER").ok_or(ERROR)?);
    let digest = std::env::var("PLIVOILE_DEV_GRAPH_SHA256").map_err(|_| ERROR)?;
    if !interpreter.is_absolute()
        || !interpreter.is_file()
        || !model.is_absolute()
        || !model.is_dir()
    {
        return Err(ERROR.into());
    }
    let entry = Path::new(env!("CARGO_MANIFEST_DIR")).join("../engine/hybrid_worker_entry.py");
    Worker::start(
        restrict_environment(&mut Command::new(interpreter))
            .arg("-I")
            .arg("-B")
            .arg(entry)
            .arg("--model-directory")
            .arg(&model)
            .arg("--graph-sha256")
            .arg(digest)
            .current_dir(model),
    )
}

#[cfg(debug_assertions)]
#[tauri::command]
pub async fn analyze_local_pilot(text: String) -> Result<Value, String> {
    use std::sync::{Mutex, OnceLock};
    static HOST: OnceLock<Mutex<Option<Worker>>> = OnceLock::new();
    if text.chars().count() > 100_000 {
        return Err(ERROR.into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let mut host = HOST
            .get_or_init(|| Mutex::new(None))
            .lock()
            .map_err(|_| ERROR)?;
        if host.as_ref().is_none_or(|worker| worker.remaining == 0) {
            *host = None;
            *host = Some(configured_worker()?);
        }
        let result = host.as_mut().ok_or(ERROR)?.analyze(&text);
        if result.is_err() {
            *host = None;
        }
        result
    })
    .await
    .map_err(|_| ERROR)?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restricted_worker_environment() {
        let mut command = Command::new("python");
        command.env("PLIVOILE_TEST_SECRET", "synthetic");
        restrict_environment(&mut command);
        let keys: std::collections::BTreeSet<_> = command
            .get_envs()
            .map(|(key, _)| key.to_string_lossy().into_owned())
            .collect();
        assert!(!keys.contains("PLIVOILE_TEST_SECRET"));
        assert!(!keys.contains("PYTHONPATH"));
        assert!(keys.contains("HF_HUB_OFFLINE"));
        assert!(keys.contains("TRANSFORMERS_OFFLINE"));
    }

    #[test]
    fn rejects_split_surrogate_and_missing_score() {
        let mut response = json!({
            "protocol_version": 1, "offset_encoding": "utf16",
            "detections": [{"start":1,"end":2,"kind":"PER","detector":"fr-rules","confidence":null}]
        });
        assert!(validate("🧾A", &response).is_err());
        response["detections"][0]["start"] = json!(0);
        assert!(validate("🧾A", &response).is_ok());
        response["detections"][0]
            .as_object_mut()
            .unwrap()
            .remove("confidence");
        assert!(validate("🧾A", &response).is_err());
    }

    #[test]
    fn persistent_rules_protocol() {
        if std::env::var("PLIVOILE_TEST_SIDECAR").as_deref() != Ok("1") {
            return;
        }
        let entry =
            Path::new(env!("CARGO_MANIFEST_DIR")).join("../engine/persistent_sidecar_entry.py");
        let mut worker = Worker::start(Command::new("python").arg("-I").arg(entry)).unwrap();
        let response = worker.analyze("🧾 Mail : test@example.invalid").unwrap();
        assert_eq!(response["detections"][0]["start"], 10);
        assert_eq!(worker.analyze("").unwrap()["detections"], json!([]));
        assert_eq!(worker.remaining, BUDGET - 2);
    }

    #[test]
    fn real_hybrid_worker() {
        if std::env::var("PLIVOILE_TEST_HYBRID").as_deref() != Ok("1") {
            return;
        }
        let mut worker = configured_worker().unwrap();
        let first = worker
            .analyze("Mme Élodie Brume. Contact : test@example.invalid")
            .unwrap();
        let second = worker.analyze("Matricule RH-42").unwrap();
        let sources: std::collections::BTreeSet<_> = [&first, &second]
            .iter()
            .flat_map(|r| r["detections"].as_array().unwrap())
            .map(|hit| hit["detector"].as_str().unwrap())
            .collect();
        assert!(sources.contains("fr-rules"));
        assert!(sources.contains("presidio-business-fr"));
        assert!(sources.contains("gliner-multi-v21"));
        assert_eq!(worker.analyze("").unwrap()["detections"], json!([]));
    }
}
