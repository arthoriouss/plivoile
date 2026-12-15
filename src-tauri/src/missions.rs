//! Mission history kept in the app's local data folder.
//!
//! Each mission is one opaque file, already sealed by the interface with this
//! computer's vault key: this module never sees a value, a filename or a
//! mapping. Names are random identifiers checked here, so a command can only
//! reach files of this folder.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::Manager;

const FOLDER: &str = "missions";
const EXT: &str = "mission";
const MAX_BYTES: usize = 6_000_000;
const MAX_MISSIONS: usize = 1000;
const UNAVAILABLE: &str = "Historique indisponible sur cet ordinateur.";

fn valid(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn folder(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map(|dir| dir.join(FOLDER))
        .map_err(|_| UNAVAILABLE.to_string())
}

#[tauri::command]
pub fn missions_list(app: tauri::AppHandle) -> Result<Vec<(String, Vec<u8>)>, String> {
    list_in(&folder(&app)?).map_err(|_| UNAVAILABLE.to_string())
}

#[tauri::command]
pub fn mission_save(app: tauri::AppHandle, id: String, bytes: Vec<u8>) -> Result<(), String> {
    if !valid(&id) || bytes.is_empty() || bytes.len() > MAX_BYTES {
        return Err("Mission non valide.".into());
    }
    save_in(&folder(&app)?, &id, &bytes)
        .map_err(|_| "Échec de l’enregistrement de la mission.".to_string())
}

#[tauri::command]
pub fn mission_delete(app: tauri::AppHandle, id: String) -> Result<(), String> {
    if !valid(&id) {
        return Err("Mission non valide.".into());
    }
    delete_in(&folder(&app)?, &id).map_err(|_| "Échec de la suppression de la mission.".to_string())
}

fn list_in(folder: &Path) -> Result<Vec<(String, Vec<u8>)>, ()> {
    let entries = match fs::read_dir(folder) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(vec![]),
        Err(_) => return Err(()),
    };
    let mut out = vec![];
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(id) = path
            .file_name()
            .and_then(|n| n.to_str())
            .and_then(|n| n.strip_suffix(&format!(".{EXT}")))
        else {
            continue;
        };
        if !valid(id) || !entry.file_type().is_ok_and(|t| t.is_file()) {
            continue;
        }
        if entry
            .metadata()
            .map_or(true, |m| m.len() > MAX_BYTES as u64)
        {
            continue;
        }
        if let Ok(bytes) = fs::read(&path) {
            out.push((id.to_string(), bytes));
        }
        if out.len() == MAX_MISSIONS {
            break;
        }
    }
    Ok(out)
}

/// Writes beside the target, then renames: a crash keeps the previous version.
fn save_in(folder: &Path, id: &str, bytes: &[u8]) -> Result<(), ()> {
    fs::create_dir_all(folder).map_err(|_| ())?;
    let partial = folder.join(format!("{id}.partial"));
    let written = fs::File::create(&partial)
        .and_then(|mut file| file.write_all(bytes).and_then(|_| file.sync_all()));
    if written.is_err() {
        let _ = fs::remove_file(&partial);
        return Err(());
    }
    fs::rename(&partial, folder.join(format!("{id}.{EXT}"))).map_err(|_| {
        let _ = fs::remove_file(&partial);
    })
}

fn delete_in(folder: &Path, id: &str) -> Result<(), ()> {
    match fs::remove_file(folder.join(format!("{id}.{EXT}"))) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("plivoile-missions-{name}"));
        let _ = fs::remove_dir_all(&dir);
        dir
    }
    const A: &str = "0123456789abcdef0123456789abcdef";
    const B: &str = "fedcba9876543210fedcba9876543210";

    #[test]
    fn only_random_identifiers_are_accepted() {
        assert!(valid(A));
        assert!(!valid("0123456789ABCDEF0123456789ABCDEF"));
        assert!(!valid("../123456789abcdef0123456789abcd"));
        assert!(!valid("0123456789abcdef0123456789abcde"));
        assert!(!valid(""));
    }

    #[test]
    fn missions_are_saved_replaced_listed_and_deleted() {
        let dir = folder("cycle");
        assert!(list_in(&dir).unwrap().is_empty());
        save_in(&dir, A, b"first").unwrap();
        save_in(&dir, A, b"second").unwrap();
        save_in(&dir, B, b"other").unwrap();
        let mut all = list_in(&dir).unwrap();
        all.sort();
        assert_eq!(
            all,
            vec![
                (A.to_string(), b"second".to_vec()),
                (B.to_string(), b"other".to_vec())
            ]
        );
        delete_in(&dir, A).unwrap();
        delete_in(&dir, A).unwrap();
        assert_eq!(list_in(&dir).unwrap().len(), 1);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn foreign_and_partial_files_are_ignored() {
        let dir = folder("foreign");
        save_in(&dir, A, b"kept").unwrap();
        fs::write(dir.join(format!("{B}.partial")), b"cut").unwrap();
        fs::write(dir.join("notes.mission"), b"other").unwrap();
        fs::write(dir.join(format!("{B}.txt")), b"other").unwrap();
        assert_eq!(
            list_in(&dir).unwrap(),
            vec![(A.to_string(), b"kept".to_vec())]
        );
        let _ = fs::remove_dir_all(&dir);
    }
}
