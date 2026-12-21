//! Explicit local benchmark. Only compiled for Windows tests.
use super::*;
use std::os::windows::io::AsRawHandle;
use windows_sys::Win32::System::ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};

fn peak_bytes(worker: &Worker) -> usize {
    let mut counters = PROCESS_MEMORY_COUNTERS::default();
    let size = std::mem::size_of_val(&counters) as u32;
    // SAFETY: the live child owns this handle and the output buffer has the indicated size.
    let ok = unsafe { K32GetProcessMemoryInfo(worker.child.as_raw_handle(), &mut counters, size) };
    assert_ne!(ok, 0, "Worker memory unavailable");
    counters.PeakWorkingSetSize
}

#[test]
#[ignore = "requires an installed, independently verified engine and a local output directory"]
fn installed_holdout() {
    let root =
        PathBuf::from(std::env::var_os("PLIVOILE_TEST_STAGED_ENGINE").expect("Missing engine"));
    let anchor = std::env::var("PLIVOILE_TEST_STAGED_ANCHOR").expect("Missing digest");
    let source = Source::Staged {
        root,
        anchor: Some(anchor),
    };
    let output = PathBuf::from(std::env::var_os("PLIVOILE_BENCH_OUTPUT").expect("Missing output"));
    const CORPUS: &[u8] = include_bytes!("../../../src/bench/corpus.json");
    let corpus: Vec<Value> = serde_json::from_slice(CORPUS).unwrap();
    let mut batches = Vec::new();
    let mut replies = Vec::new();
    let mut cases = corpus.iter().filter(|c| c["split"] == "holdout").peekable();
    while cases.peek().is_some() {
        let start = Instant::now();
        let mut worker = start_worker(&source).expect("Verified engine required");
        worker.analyze(WARM_UP).expect("Cold analysis failed");
        let cold = start.elapsed().as_millis();
        let start = Instant::now();
        worker.analyze(WARM_UP).expect("Warm analysis failed");
        let warm = start.elapsed().as_micros();
        for case in cases.by_ref().take(worker.remaining) {
            let start = Instant::now();
            let response = worker
                .analyze(case["text"].as_str().unwrap())
                .expect("Incomplete run");
            let us = start.elapsed().as_micros();
            replies.push(json!({"response":response,"us":us}));
        }
        batches.push(json!({"coldMs":cold,"warmUs":warm,"peakBytes":peak_bytes(&worker)}));
    }
    let mut file = std::fs::File::create_new(output).expect("Expected a fresh local output");
    serde_json::to_writer(&mut file, &json!({"batches":batches,"replies":replies,"corpusHash":engine_manifest::sha256_hex(CORPUS)})).unwrap();
}
