//! Mission history kept in the app's local data folder.
//!
//! Each mission is one opaque file, already sealed by the interface with this
//! computer's vault key: this module never sees a value, a filename or a
//! mapping. Names are random identifiers checked here, so a command can only
//! reach files of this folder.

use crate::export::{body, header};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::Manager;

const FOLDER: &str = "missions";
const EXT: &str = "mission";
const MAX_BYTES: usize = 6_000_000;
/// Copies and restitutions kept with their project, sealed like missions.
const FILES: &str = "mission-files";
const FILE_EXT: &str = "file";
/// A written file (25 MB at most) and its seal.
const MAX_FILE_BYTES: usize = 25_000_100;
const MAX_MISSIONS: usize = 1000;
const UNAVAILABLE: &str = "Historique indisponible sur cet ordinateur.";

fn valid(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn folder(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    data_dir(app, FOLDER)
}

fn data_dir(app: &tauri::AppHandle, name: &str) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map(|dir| dir.join(name))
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
    let failed = |_| "Échec de la suppression de la mission.".to_string();
    // Its kept files go first: a mission is never listed without them.
    delete_files_in(&data_dir(&app, FILES)?, &id).map_err(failed)?;
    delete_in(&folder(&app)?, &id).map_err(failed)
}

#[tauri::command]
pub fn mission_file_save(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    let (Some(id), Some(file), Some(bytes)) = (
        header(&request, "x-mission"),
        header(&request, "x-file"),
        body(&request),
    ) else {
        return Err("Fichier non valide.".into());
    };
    if !valid(&id) || !valid(&file) || bytes.is_empty() || bytes.len() > MAX_FILE_BYTES {
        return Err("Fichier non valide.".into());
    }
    save_file_in(&data_dir(&app, FILES)?, &id, &file, &bytes)
        .map_err(|_| "Échec de la conservation du fichier.".to_string())
}

#[tauri::command]
pub fn mission_file_read(
    app: tauri::AppHandle,
    id: String,
    file: String,
) -> Result<tauri::ipc::Response, String> {
    if !valid(&id) || !valid(&file) {
        return Err("Fichier non valide.".into());
    }
    read_file_in(&data_dir(&app, FILES)?, &id, &file)
        .map(tauri::ipc::Response::new)
        .map_err(|_| "Fichier introuvable.".to_string())
}

fn file_name(id: &str, file: &str) -> String {
    format!("{id}-{file}.{FILE_EXT}")
}

fn save_file_in(folder: &Path, id: &str, file: &str, bytes: &[u8]) -> Result<(), ()> {
    fs::create_dir_all(folder).map_err(|_| ())?;
    let target = folder.join(file_name(id, file));
    let partial = target.with_extension("partial");
    let written = fs::File::create(&partial)
        .and_then(|mut out| out.write_all(bytes).and_then(|_| out.sync_all()));
    if written.is_err() {
        let _ = fs::remove_file(&partial);
        return Err(());
    }
    fs::rename(&partial, target).map_err(|_| {
        let _ = fs::remove_file(&partial);
    })
}

fn read_file_in(folder: &Path, id: &str, file: &str) -> Result<Vec<u8>, ()> {
    let path = folder.join(file_name(id, file));
    let meta = fs::metadata(&path).map_err(|_| ())?;
    if !meta.is_file() || meta.len() > MAX_FILE_BYTES as u64 {
        return Err(());
    }
    fs::read(path).map_err(|_| ())
}

/// Removes every file kept for one mission, and its partial writes.
fn delete_files_in(folder: &Path, id: &str) -> Result<(), ()> {
    let entries = match fs::read_dir(folder) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(_) => return Err(()),
    };
    let prefix = format!("{id}-");
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        let Some((file, ext)) = name
            .strip_prefix(&prefix)
            .and_then(|rest| rest.split_once('.'))
        else {
            continue;
        };
        if valid(file) && (ext == FILE_EXT || ext == "partial") {
            match fs::remove_file(entry.path()) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(_) => return Err(()),
            }
        }
    }
    Ok(())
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
    fn kept_files_are_read_back_and_deleted_with_their_mission_only() {
        let dir = folder("files");
        assert!(read_file_in(&dir, A, B).is_err());
        delete_files_in(&dir, A).unwrap();
        save_file_in(&dir, A, B, b"copy").unwrap();
        save_file_in(&dir, A, A, b"restitution").unwrap();
        save_file_in(&dir, B, A, b"other mission").unwrap();
        fs::write(dir.join("notes.txt"), b"foreign").unwrap();
        assert_eq!(read_file_in(&dir, A, B).unwrap(), b"copy");
        delete_files_in(&dir, A).unwrap();
        assert!(read_file_in(&dir, A, B).is_err());
        assert!(read_file_in(&dir, A, A).is_err());
        assert_eq!(read_file_in(&dir, B, A).unwrap(), b"other mission");
        assert!(dir.join("notes.txt").exists());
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
