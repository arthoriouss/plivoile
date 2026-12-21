//! Integrity check of an installed local engine before it is started.
//!
//! The manifest lists every file of the engine folder with its length and
//! SHA256 (see engine/src/plivoile_engine/staging_manifest.py). A release
//! binary embeds the SHA256 of the manifest itself, so the signed executable
//! anchors the whole folder. Without an anchor the manifest only detects
//! accidental damage. This is not a sandbox: the files are checked once
//! before the interpreter starts, not while it runs.
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::io::Read;
use std::path::Path;

pub const MANIFEST: &str = "engine-manifest.json";
pub const GRAPH: &str = "models/gliner/model.onnx";
const MAX_MANIFEST: u64 = 16 * 1_048_576;
const MAX_FILES: usize = 200_000;

pub fn sha256_hex(bytes: &[u8]) -> String {
    hex(&Sha256::digest(bytes))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn is_digest(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn linked(metadata: &fs::Metadata) -> bool {
    if metadata.file_type().is_symlink() {
        return true;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        if metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return true;
        }
    }
    false
}

fn file_digest(path: &Path, buffer: &mut [u8]) -> Result<(u64, String), ()> {
    let mut file = fs::File::open(path).map_err(|_| ())?;
    let mut hasher = Sha256::new();
    let mut length = 0_u64;
    loop {
        let read = file.read(buffer).map_err(|_| ())?;
        if read == 0 {
            break;
        }
        length += read as u64;
        hasher.update(&buffer[..read]);
    }
    Ok((length, hex(&hasher.finalize())))
}

fn inventory(
    root: &Path,
    folder: &Path,
    prefix: &str,
    found: &mut BTreeMap<String, std::path::PathBuf>,
) -> Result<(), ()> {
    for item in fs::read_dir(folder).map_err(|_| ())? {
        let item = item.map_err(|_| ())?;
        let metadata = fs::symlink_metadata(item.path()).map_err(|_| ())?;
        if linked(&metadata) {
            return Err(());
        }
        let name = item.file_name().into_string().map_err(|_| ())?;
        let relative = if prefix.is_empty() {
            name
        } else {
            format!("{prefix}/{name}")
        };
        if metadata.is_dir() {
            inventory(root, &item.path(), &relative, found)?;
        } else if metadata.is_file() {
            if folder == root && relative == MANIFEST {
                continue;
            }
            found.insert(relative, item.path());
            if found.len() > MAX_FILES {
                return Err(());
            }
        } else {
            return Err(());
        }
    }
    Ok(())
}

/// Verify the engine folder and return the digest of its ONNX graph.
pub fn verify(root: &Path, anchor: Option<&str>) -> Result<String, ()> {
    let path = root.join(MANIFEST);
    let metadata = fs::symlink_metadata(&path).map_err(|_| ())?;
    if linked(&metadata) || !metadata.is_file() || metadata.len() > MAX_MANIFEST {
        return Err(());
    }
    let raw = fs::read(&path).map_err(|_| ())?;
    if anchor.is_some_and(|expected| sha256_hex(&raw) != expected) {
        return Err(());
    }
    let manifest: Value = serde_json::from_slice(&raw).map_err(|_| ())?;
    let object = manifest.as_object().ok_or(())?;
    let files = manifest["files"].as_object().ok_or(())?;
    if object.len() != 2 || manifest["version"] != 1 || files.is_empty() {
        return Err(());
    }
    let mut found = BTreeMap::new();
    inventory(root, root, "", &mut found)?;
    if found.len() != files.len() {
        return Err(());
    }
    // Files are checked sequentially. Hash only the bytes read this time.
    let mut buffer = vec![0_u8; 1 << 20];
    for (name, file) in &found {
        let expected = files.get(name).ok_or(())?;
        let record = expected.as_object().ok_or(())?;
        let length = expected["bytes"].as_u64().ok_or(())?;
        let digest = expected["sha256"].as_str().ok_or(())?;
        if record.len() != 2 || !is_digest(digest) {
            return Err(());
        }
        if fs::metadata(file).map_err(|_| ())?.len() != length {
            return Err(());
        }
        if file_digest(file, &mut buffer)? != (length, digest.to_string()) {
            return Err(());
        }
    }
    Ok(files
        .get(GRAPH)
        .and_then(|f| f["sha256"].as_str())
        .ok_or(())?
        .to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::path::PathBuf;

    struct Folder(PathBuf);
    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn staged(name: &str) -> Folder {
        let root =
            std::env::temp_dir().join(format!("plivoile-manifest-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("models/gliner")).unwrap();
        fs::create_dir_all(root.join("runtime")).unwrap();
        fs::write(root.join(GRAPH), b"synthetic graph").unwrap();
        fs::write(root.join("runtime/python.exe"), b"synthetic runtime").unwrap();
        write_manifest(&root);
        Folder(root)
    }

    fn write_manifest(root: &Path) {
        let mut found = BTreeMap::new();
        inventory(root, root, "", &mut found).unwrap();
        let files: serde_json::Map<String, Value> = found
            .iter()
            .map(|(name, path)| {
                let (bytes, sha256) = file_digest(path, &mut [0; 4096]).unwrap();
                (name.clone(), json!({"bytes": bytes, "sha256": sha256}))
            })
            .collect();
        fs::write(
            root.join(MANIFEST),
            serde_json::to_vec(&json!({"version": 1, "files": files})).unwrap(),
        )
        .unwrap();
    }

    #[test]
    fn reuses_buffer_across_short_empty_and_multi_chunk_inputs() {
        let folder = staged("chunks");
        let input = folder.0.join(GRAPH);
        let mut buffer = [0xff; 17];
        for size in [35, 3, 0, 17, 18] {
            let bytes = vec![0x51; size];
            fs::write(&input, &bytes).unwrap();
            assert_eq!(
                file_digest(&input, &mut buffer).unwrap(),
                (size as u64, sha256_hex(&bytes))
            );
        }
    }

    #[test]
    fn accepts_intact_folder_and_returns_graph_digest() {
        let folder = staged("intact");
        let raw = fs::read(folder.0.join(MANIFEST)).unwrap();
        let graph = verify(&folder.0, Some(&sha256_hex(&raw))).unwrap();
        assert_eq!(graph, sha256_hex(b"synthetic graph"));
        assert!(verify(&folder.0, None).is_ok());
    }

    #[test]
    fn rejects_a_manifest_that_does_not_match_the_anchor() {
        let folder = staged("anchor");
        assert!(verify(&folder.0, Some(&"0".repeat(64))).is_err());
    }

    #[test]
    fn rejects_modified_added_and_missing_files() {
        let folder = staged("modified");
        fs::write(folder.0.join(GRAPH), b"synthetic grapH").unwrap();
        assert!(verify(&folder.0, None).is_err());

        let folder = staged("added");
        fs::write(folder.0.join("runtime/extra.py"), b"x").unwrap();
        assert!(verify(&folder.0, None).is_err());

        let folder = staged("missing");
        fs::remove_file(folder.0.join("runtime/python.exe")).unwrap();
        assert!(verify(&folder.0, None).is_err());
    }

    #[test]
    fn rejects_missing_manifest_and_missing_graph() {
        let folder = staged("nomanifest");
        fs::remove_file(folder.0.join(MANIFEST)).unwrap();
        assert!(verify(&folder.0, None).is_err());

        let folder = staged("nograph");
        fs::remove_file(folder.0.join(GRAPH)).unwrap();
        fs::remove_file(folder.0.join(MANIFEST)).unwrap();
        write_manifest(&folder.0);
        assert!(verify(&folder.0, None).is_err());
    }

    #[test]
    fn digest_format() {
        assert!(is_digest(&sha256_hex(b"")));
        assert!(!is_digest(&"A".repeat(64)));
        assert!(!is_digest("abc"));
    }
}
