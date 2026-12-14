fn main() {
    // The release engine digest is embedded with option_env!: rebuild when it
    // changes and refuse a malformed value rather than ship an unusable engine.
    println!("cargo:rerun-if-env-changed=PLIVOILE_ENGINE_MANIFEST_SHA256");
    if let Ok(digest) = std::env::var("PLIVOILE_ENGINE_MANIFEST_SHA256") {
        assert!(
            digest.len() == 64
                && digest
                    .bytes()
                    .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)),
            "PLIVOILE_ENGINE_MANIFEST_SHA256 must be 64 lowercase hex digits"
        );
    }
    tauri_build::build()
}
