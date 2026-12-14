use base64::{engine::general_purpose::STANDARD, Engine};
use minisign_verify::{PublicKey, Signature};
use std::fs;

fn decode(s: &str) -> String {
    String::from_utf8(STANDARD.decode(s.trim()).expect("base64")).expect("utf-8")
}

fn main() {
    let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
    let public = conf["plugins"]["updater"]["pubkey"].as_str().unwrap();
    let key = PublicKey::decode(&decode(public)).expect("clé publique");
    let path = std::env::args().nth(1).expect("chemin de l’installeur");
    let mut bytes = fs::read(&path).unwrap();
    let encoded = fs::read_to_string(format!("{path}.sig")).unwrap();
    let sig = Signature::decode(&decode(&encoded)).expect("signature");
    key.verify(&bytes, &sig, false).expect("signature invalide");
    assert!(sig
        .trusted_comment()
        .split('\t')
        .any(|item| item == concat!("version:", env!("CARGO_PKG_VERSION"))));
    bytes[0] ^= 1;
    assert!(key.verify(&bytes, &sig, false).is_err());
    println!("Signature et version vérifiées. Altération rejetée.");
}
