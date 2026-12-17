//! Debug-only OCR of a fixed synthetic PDF, never arbitrary input.
use serde_json::Value;

const ERROR: &str = "Le moteur OCR local est indisponible.";
const LIMIT: usize = 1_048_576;

fn validate(value: Value) -> Result<Value, String> {
    if value.as_object().is_none_or(|o| o.len() != 4)
        || value["width"] != 400
        || value["height"] != 200
        || value["png"]
            .as_str()
            .is_none_or(|s| s.len() > LIMIT || !s.starts_with("iVBORw0KGgo"))
        || value["masks"]
            .as_array()
            .is_none_or(|a| a.is_empty() || a.len() > 100)
    {
        return Err(ERROR.into());
    }
    Ok(value)
}

#[cfg(debug_assertions)]
fn run() -> Result<Value, String> {
    use std::io::Read;
    use std::path::{Path, PathBuf};
    use std::process::{Command, Stdio};
    use std::sync::mpsc;
    use std::thread;
    use std::time::{Duration, Instant};

    let python = PathBuf::from(std::env::var_os("PLIVOILE_DEV_OCR_PYTHON").ok_or(ERROR)?);
    let models = PathBuf::from(std::env::var_os("PLIVOILE_DEV_PADDLE").ok_or(ERROR)?);
    if !python.is_absolute() || !python.is_file() || !models.is_absolute() || !models.is_dir() {
        return Err(ERROR.into());
    }
    let entry = Path::new(env!("CARGO_MANIFEST_DIR")).join("../engine/pdf_pilot_entry.py");
    let threads = crate::hybrid_host::engine_threads();
    let mut command = Command::new(python);
    command.env_clear();
    for key in [
        "SystemRoot",
        "WINDIR",
        "TEMP",
        "TMP",
        "USERPROFILE",
        "HOME",
        "LOCALAPPDATA",
    ] {
        if let Some(value) = std::env::var_os(key) {
            command.env(key, value);
        }
    }
    let mut child = command
        .arg("-I")
        .arg("-B")
        .arg(entry)
        .arg(models)
        .env("HF_HUB_OFFLINE", "1")
        .env("HF_HUB_DISABLE_TELEMETRY", "1")
        .env("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "1")
        .env("PLIVOILE_THREADS", threads.to_string())
        .env("OMP_NUM_THREADS", threads.to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| ERROR)?;
    let result = (|| {
        let output = child.stdout.take().ok_or(ERROR)?;
        let (sender, receiver) = mpsc::sync_channel(1);
        thread::spawn(move || {
            let mut bytes = Vec::new();
            let result = output.take((LIMIT + 1) as u64).read_to_end(&mut bytes);
            let _ = sender.send(result.map(|_| bytes));
        });
        let started = Instant::now();
        let timeout = Duration::from_secs(180);
        let bytes = receiver
            .recv_timeout(timeout)
            .map_err(|_| ERROR)?
            .map_err(|_| ERROR)?;
        if bytes.len() > LIMIT {
            return Err(ERROR.into());
        }
        loop {
            if let Some(status) = child.try_wait().map_err(|_| ERROR)? {
                if !status.success() {
                    return Err(ERROR.into());
                }
                break;
            }
            if started.elapsed() >= timeout {
                return Err(ERROR.into());
            }
            thread::sleep(Duration::from_millis(10));
        }
        validate(serde_json::from_slice(&bytes).map_err(|_| ERROR)?)
    })();
    let _ = child.kill();
    let _ = child.wait();
    result
}

#[cfg(debug_assertions)]
#[tauri::command]
pub async fn analyze_pdf_pilot() -> Result<Value, String> {
    static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
    tauri::async_runtime::spawn_blocking(|| {
        let _guard = LOCK.try_lock().map_err(|_| ERROR)?;
        run()
    })
    .await
    .map_err(|_| ERROR)?
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[cfg(debug_assertions)]
    #[test]
    fn real_local_preview() {
        if std::env::var("PLIVOILE_TEST_OCR_PILOT").as_deref() != Ok("1") {
            return;
        }
        let result = run().unwrap();
        assert_eq!(result["width"], 400);
        assert_eq!(result["height"], 200);
        let masks = result["masks"].as_array().unwrap();
        assert!(masks.iter().any(|mask| {
            mask["page"] == 1
                && mask["top"].as_f64().is_some_and(|top| top < 60.0)
                && mask["bottom"].as_f64().is_some_and(|bottom| bottom > 35.0)
        }));
    }

    #[test]
    fn preview_dimensions_are_integer_json_values() {
        let response = json!({
            "width": 400, "height": 200, "png": "iVBORw0KGgo",
            "masks": [{"page": 1, "x0": 20.0, "top": 35.0, "x1": 200.0, "bottom": 60.0}]
        });
        assert!(validate(response.clone()).is_ok());
        let mut decimal = response;
        decimal["width"] = json!(400.0);
        assert!(validate(decimal).is_err());
    }

    #[test]
    fn rejects_empty_or_unexpected_response() {
        assert!(validate(json!({"masks": []})).is_err());
        assert!(validate(json!({
            "width": 400, "height": 200, "png": "iVBORw0KGgo",
            "masks": []
        }))
        .is_err());
    }
}
