//! Persistent local worker host. No export or file commands.
//!
//! A release build starts only the engine installed beside the executable,
//! after verifying its manifest against the digest embedded at build time.
//! A debug build may also use paths from the developer's environment.
use crate::engine_manifest;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

const ERROR: &str = "Le moteur NLP local est indisponible.";
const CANCELLED: &str = "Analyse approfondie annulée.";
const LIMIT: usize = 1_048_576;
const BUDGET: usize = 128;
const TIMEOUT: Duration = Duration::from_secs(120);
/// How often a waiting analysis checks for a cancellation or app exit.
const SLICE: Duration = Duration::from_millis(100);
/// A fixed synthetic sentence: loads the model before the first document.
const WARM_UP: &str = "Mme Élodie Brume, cabinet fictif.";

/// The one worker of the app, shared by the warm-up and the analyses.
static HOST: Mutex<Option<Worker>> = Mutex::new(None);
/// Bumped by each cancellation; an analysis stops when it changes.
static CANCELS: AtomicU64 = AtomicU64::new(0);
/// Set once when the app exits: no worker may start or keep running.
static SHUTDOWN: AtomicBool = AtomicBool::new(false);

/// Wait for a message, giving up on a timeout or as soon as `stop` says so.
fn wait<T>(from: &Receiver<T>, started: Instant, stop: &dyn Fn() -> bool) -> Result<T, String> {
    loop {
        if stop() {
            return Err(CANCELLED.into());
        }
        let left = TIMEOUT.checked_sub(started.elapsed()).ok_or(ERROR)?;
        match from.recv_timeout(left.min(SLICE)) {
            Ok(value) => return Ok(value),
            Err(RecvTimeoutError::Timeout) => continue,
            Err(RecvTimeoutError::Disconnected) => return Err(ERROR.into()),
        }
    }
}

struct Worker {
    child: Child,
    input: Option<ChildStdin>,
    responses: Receiver<Vec<u8>>,
    remaining: usize,
}

impl Worker {
    fn start(command: &mut Command) -> Result<Self, String> {
        #[cfg(windows)]
        {
            // The release app has no console: never flash one for the worker.
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            command.creation_flags(CREATE_NO_WINDOW);
        }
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

    #[cfg(test)]
    fn analyze(&mut self, text: &str) -> Result<Value, String> {
        self.analyze_until(text, &|| false)
    }

    /// One request. Any error, cancellation included, leaves the worker out
    /// of step with the protocol: the caller must then drop it.
    fn analyze_until(&mut self, text: &str, stop: &dyn Fn() -> bool) -> Result<Value, String> {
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
        self.input = Some(wait(&written, started, stop)?);
        let frame = wait(&self.responses, started, stop)?;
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
    let threads = engine_threads();
    command.env_clear();
    for key in ["SystemRoot", "WINDIR", "TEMP", "TMP", "TMPDIR"] {
        if let Some(value) = std::env::var_os(key) {
            command.env(key, value);
        }
    }
    // Without a user profile, libraries may resolve "~" against the working
    // directory, which is the verified model folder. Keep any cache in TEMP
    // so the engine folder stays identical to its manifest.
    if let Some(temp) = std::env::var_os("TEMP") {
        let cache = PathBuf::from(temp).join("plivoile-engine");
        command
            .env("HOME", &cache)
            .env("USERPROFILE", &cache)
            .env("HF_HOME", cache.join("huggingface"))
            .env("XDG_CACHE_HOME", cache.join("cache"));
    }
    command
        .env("HF_HUB_OFFLINE", "1")
        .env("TRANSFORMERS_OFFLINE", "1")
        .env("PYTHONDONTWRITEBYTECODE", "1")
        .env("HF_HUB_DISABLE_TELEMETRY", "1")
        .env("PLIVOILE_THREADS", threads.to_string())
        .env("OMP_NUM_THREADS", threads.to_string())
        .env("MKL_NUM_THREADS", threads.to_string())
}

/// Threads for the local engine: three quarters of the logical cores, at
/// least 2 and at most 8, so analysis is faster while the window stays fluid.
/// Measured: 26.1 s with 2 threads, 11.1 s with 8 (docs/privacy-filter-comparison.md).
pub(crate) fn engine_threads() -> usize {
    threads_for(thread::available_parallelism().map_or(2, |n| n.get()))
}

fn threads_for(cores: usize) -> usize {
    (cores - cores / 4).clamp(2, 8)
}

/// Where the engine comes from. Paths never come from the frontend.
enum Source {
    /// An engine folder with runtime/, models/gliner/ and a manifest.
    Staged {
        root: PathBuf,
        anchor: Option<String>,
    },
    /// Separate interpreter and model folders of a developer machine.
    #[cfg(any(debug_assertions, test))]
    Developer {
        interpreter: PathBuf,
        model: PathBuf,
        digest: String,
    },
}

/// SHA256 of the engine manifest, set when the release engine is built.
#[cfg(not(debug_assertions))]
const ANCHOR: Option<&str> = option_env!("PLIVOILE_ENGINE_MANIFEST_SHA256");

#[cfg(not(debug_assertions))]
fn source(resources: Option<PathBuf>) -> Option<Source> {
    // A build without an embedded digest ships no engine: rules only.
    Some(Source::Staged {
        root: resources?.join("engine"),
        anchor: Some(ANCHOR?.to_string()),
    })
}

#[cfg(debug_assertions)]
fn source(_resources: Option<PathBuf>) -> Option<Source> {
    developer_source()
}

#[cfg(any(debug_assertions, test))]
fn developer_source() -> Option<Source> {
    if let Some(root) = std::env::var_os("PLIVOILE_DEV_ENGINE") {
        return Some(Source::Staged {
            root: root.into(),
            anchor: std::env::var("PLIVOILE_DEV_ENGINE_MANIFEST_SHA256").ok(),
        });
    }
    if let Some(interpreter) = std::env::var_os("PLIVOILE_DEV_PYTHON") {
        return Some(Source::Developer {
            interpreter: interpreter.into(),
            model: std::env::var_os("PLIVOILE_DEV_GLINER")
                .unwrap_or_default()
                .into(),
            digest: std::env::var("PLIVOILE_DEV_GRAPH_SHA256").unwrap_or_default(),
        });
    }
    None
}

fn hybrid_command(interpreter: &Path, entry: &Path, model: &Path, digest: &str) -> Command {
    let mut command = Command::new(interpreter);
    restrict_environment(&mut command)
        .arg("-I")
        .arg("-B")
        .arg(entry)
        .arg("--model-directory")
        .arg(model)
        .arg("--graph-sha256")
        .arg(digest)
        // The staged backbone reference is relative to the model folder.
        .current_dir(model);
    command
}

fn start_worker(source: &Source) -> Result<Worker, String> {
    match source {
        Source::Staged { root, anchor } => {
            if !root.is_absolute() || !root.is_dir() {
                return Err(ERROR.into());
            }
            if anchor
                .as_deref()
                .is_some_and(|a| !engine_manifest::is_digest(a))
            {
                return Err(ERROR.into());
            }
            let digest =
                engine_manifest::verify(root, anchor.as_deref()).map_err(|_| ERROR.to_string())?;
            Worker::start(&mut hybrid_command(
                &root.join("runtime").join("python.exe"),
                &root.join("hybrid_worker_entry.py"),
                &root.join("models").join("gliner"),
                &digest,
            ))
        }
        #[cfg(any(debug_assertions, test))]
        Source::Developer {
            interpreter,
            model,
            digest,
        } => {
            if !interpreter.is_absolute()
                || !interpreter.is_file()
                || !model.is_absolute()
                || !model.is_dir()
                || !engine_manifest::is_digest(digest)
            {
                return Err(ERROR.into());
            }
            let entry =
                Path::new(env!("CARGO_MANIFEST_DIR")).join("../engine/hybrid_worker_entry.py");
            Worker::start(&mut hybrid_command(interpreter, &entry, model, digest))
        }
    }
}

fn resources(app: &tauri::AppHandle) -> Option<PathBuf> {
    use tauri::Manager;
    app.path().resource_dir().ok()
}

/// Whether this build expects a local engine. When false the review keeps
/// the rules only, as before; when true any failure is a partial analysis.
#[tauri::command]
pub fn local_engine_expected(app: tauri::AppHandle) -> bool {
    source(resources(&app)).is_some()
}

/// Run one request on the shared worker, starting it when needed.
fn serve(source: &Source, text: &str, stop: &dyn Fn() -> bool) -> Result<Value, String> {
    let mut host = HOST.lock().map_err(|_| ERROR)?;
    if stop() {
        return Err(CANCELLED.into());
    }
    if host.as_ref().is_none_or(|worker| worker.remaining == 0) {
        *host = None;
        *host = Some(start_worker(source)?);
    }
    let result = host.as_mut().ok_or(ERROR)?.analyze_until(text, stop);
    if result.is_err() {
        // Dropping the worker kills it: the next request starts a new one.
        *host = None;
    }
    result
}

fn stopped(cancels: Option<u64>) -> bool {
    SHUTDOWN.load(Ordering::SeqCst)
        || cancels.is_some_and(|seen| CANCELS.load(Ordering::SeqCst) != seen)
}

/// Start and load the worker before the first document, so the user does
/// not wait for it after an import. A cancellation does not stop it.
#[tauri::command]
pub async fn warm_local_engine(app: tauri::AppHandle) -> Result<(), String> {
    let source = source(resources(&app)).ok_or(ERROR)?;
    tauri::async_runtime::spawn_blocking(move || {
        let host = HOST.lock().map_err(|_| ERROR)?;
        if host.as_ref().is_some_and(|worker| worker.remaining > 0) {
            return Ok(());
        }
        drop(host);
        serve(&source, WARM_UP, &|| stopped(None)).map(|_| ())
    })
    .await
    .map_err(|_| ERROR)?
}

#[tauri::command]
pub async fn analyze_local(app: tauri::AppHandle, text: String) -> Result<Value, String> {
    if text.chars().count() > 100_000 {
        return Err(ERROR.into());
    }
    let source = source(resources(&app)).ok_or(ERROR)?;
    let cancels = CANCELS.load(Ordering::SeqCst);
    tauri::async_runtime::spawn_blocking(move || serve(&source, &text, &|| stopped(Some(cancels))))
        .await
        .map_err(|_| ERROR)?
}

/// Stop the analyses already requested. The worker running one is killed;
/// the interface warms a new one afterwards.
#[tauri::command]
pub fn cancel_local_analysis() {
    CANCELS.fetch_add(1, Ordering::SeqCst);
}

/// Kill the worker when the app exits. A static is never dropped, and the
/// worker's own job object only closes with the worker itself.
pub fn shutdown() {
    SHUTDOWN.store(true, Ordering::SeqCst);
    // A holder notices SHUTDOWN within SLICE, except while it verifies the
    // engine folder, which starts no process.
    let deadline = Instant::now() + Duration::from_secs(2);
    while Instant::now() < deadline {
        match HOST.try_lock() {
            Ok(mut host) => {
                *host = None;
                return;
            }
            Err(std::sync::TryLockError::Poisoned(poisoned)) => {
                *poisoned.into_inner() = None;
                return;
            }
            Err(std::sync::TryLockError::WouldBlock) => thread::sleep(Duration::from_millis(20)),
        }
    }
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
    fn engine_threads_follow_the_cores() {
        assert_eq!(threads_for(1), 2);
        assert_eq!(threads_for(4), 3);
        assert_eq!(threads_for(8), 6);
        assert_eq!(threads_for(32), 8);
        assert!((2..=8).contains(&engine_threads()));
    }

    #[test]
    fn staged_engine_refuses_to_start_without_verified_folder() {
        let missing = std::env::temp_dir().join("plivoile-no-engine-here");
        for source in [
            Source::Staged {
                root: PathBuf::from("engine"),
                anchor: None,
            },
            Source::Staged {
                root: missing,
                anchor: None,
            },
            Source::Staged {
                root: std::env::temp_dir(),
                anchor: Some("not a digest".into()),
            },
        ] {
            assert_eq!(start_worker(&source).err().as_deref(), Some(ERROR));
        }
    }

    /// A process that reads requests and never answers them.
    fn silent() -> Command {
        let (program, flag) = if cfg!(windows) {
            ("findstr", "/x")
        } else {
            ("grep", "-x")
        };
        let mut command = Command::new(program);
        command.args([flag, "plivoile-never-matches"]);
        command
    }

    #[test]
    fn cancellation_stops_a_running_analysis() {
        let mut worker = Worker::start(&mut silent()).unwrap();
        let cancel = std::sync::Arc::new(AtomicBool::new(false));
        let flag = cancel.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(300));
            flag.store(true, Ordering::SeqCst);
        });
        let started = Instant::now();
        let result = worker.analyze_until("Texte fictif.", &|| cancel.load(Ordering::SeqCst));
        assert_eq!(result.err().as_deref(), Some(CANCELLED));
        assert!(started.elapsed() < Duration::from_secs(5));
        // The silent process never exits by itself: drop must kill it.
        let started = Instant::now();
        drop(worker);
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn shutdown_kills_the_shared_worker_and_refuses_new_ones() {
        *HOST.lock().unwrap() = Some(Worker::start(&mut silent()).unwrap());
        shutdown();
        assert!(HOST.lock().unwrap().is_none());
        let source = Source::Staged {
            root: std::env::temp_dir(),
            anchor: None,
        };
        let result = serve(&source, "Texte fictif.", &|| stopped(None));
        assert_eq!(result.err().as_deref(), Some(CANCELLED));
        assert!(HOST.lock().unwrap().is_none());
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

    /// The release path against a real staged or installed engine folder.
    /// Timings only: the input is a fixed synthetic sentence.
    #[test]
    fn staged_release_engine() {
        let Some(root) = std::env::var_os("PLIVOILE_TEST_STAGED_ENGINE") else {
            return;
        };
        let anchor = std::env::var("PLIVOILE_TEST_STAGED_ANCHOR").expect("Set the manifest digest");
        let source = Source::Staged {
            root: PathBuf::from(root),
            anchor: Some(anchor),
        };
        let Source::Staged { root, anchor } = &source else {
            unreachable!()
        };
        let started = Instant::now();
        engine_manifest::verify(root, anchor.as_deref()).expect("Engine folder rejected");
        let verify = started.elapsed();
        let started = Instant::now();
        let mut worker = start_worker(&source).expect("Engine did not start");
        let first = worker
            .analyze("Mme Élodie Brume. Contact : test@example.invalid")
            .expect("First analysis failed");
        let cold = started.elapsed();
        let started = Instant::now();
        let second = worker
            .analyze("Matricule RH-42")
            .expect("Second analysis failed");
        let warm = started.elapsed();
        let sources: std::collections::BTreeSet<_> = [&first, &second]
            .iter()
            .flat_map(|r| r["detections"].as_array().unwrap())
            .map(|hit| hit["detector"].as_str().unwrap().to_string())
            .collect();
        assert!(sources.contains("fr-rules"));
        assert!(sources.contains("presidio-business-fr"));
        assert!(sources.contains("gliner-multi-v21"));
        drop(worker);
        // The worker must not write inside the engine folder.
        engine_manifest::verify(root, anchor.as_deref()).expect("Engine folder changed");
        println!(
            "engine verify_ms={} first_analysis_ms={} warm_analysis_ms={}",
            verify.as_millis(),
            cold.as_millis(),
            warm.as_millis()
        );
    }

    #[test]
    fn real_hybrid_worker() {
        if std::env::var("PLIVOILE_TEST_HYBRID").as_deref() != Ok("1") {
            return;
        }
        let source = developer_source().expect("Set the developer engine variables");
        let mut worker = start_worker(&source).unwrap();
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

#[cfg(all(test, windows))]
mod benchmark;
