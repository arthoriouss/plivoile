//! Connector folder shared with the local MCP server (`mcp.rs`).
//!
//! The app publishes here the plain text of a project's checked copies, only
//! for projects the user connected. The MCP server reads these copies and
//! deposits replies; it never reaches the missions, kept files or the device
//! key. Every path is built from a random identifier or a fixed name checked
//! here, so no command can reach another folder.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::Manager;

pub const FOLDER: &str = "connector";
const CONSENT: &str = "grant-v2";
const TTL: u64 = 30 * 60;
const COPIES: &str = "copies";
const REPLIES: &str = "replies";
/// The text of one copy or reply.
pub const MAX_TEXT: usize = 1_000_000;
pub const MAX_COPIES: usize = 100;
pub const MAX_REPLIES: usize = 100;
const MAX_PROJECTS: usize = 1000;
const UNAVAILABLE: &str = "Connecteur indisponible sur cet ordinateur.";

pub fn valid_id(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// `prefix-<n>.txt` with 1 ≤ n ≤ 9999 and no leading zero.
fn number(name: &str, prefix: &str) -> Option<usize> {
    let digits = name.strip_prefix(prefix)?.strip_suffix(".txt")?;
    if digits.is_empty()
        || digits.len() > 4
        || digits.starts_with('0')
        || !digits.bytes().all(|b| b.is_ascii_digit())
    {
        return None;
    }
    digits.parse().ok()
}

pub fn valid_copy(name: &str) -> bool {
    number(name, "copie-").is_some()
}

pub fn valid_reply(name: &str) -> bool {
    number(name, "reponse-").is_some()
}

fn valid_text(text: &str) -> bool {
    !text.trim().is_empty() && text.len() <= MAX_TEXT && !text.contains('\0')
}

/// A regular file, not a link, of reasonable size.
fn read_text(path: &Path) -> Result<String, ()> {
    let meta = fs::symlink_metadata(path).map_err(|_| ())?;
    if !meta.file_type().is_file() || meta.len() > MAX_TEXT as u64 {
        return Err(());
    }
    String::from_utf8(fs::read(path).map_err(|_| ())?).map_err(|_| ())
}

fn is_dir(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|m| m.file_type().is_dir())
}

fn now() -> Option<u64> {
    Some(
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .ok()?
            .as_secs(),
    )
}

fn grant(dir: &Path) -> Option<Vec<String>> {
    let (issued, digests): (u64, Vec<String>) =
        serde_json::from_str(&read_text(&dir.join(CONSENT)).ok()?).ok()?;
    if now()?.checked_sub(issued)? >= TTL
        || digests.is_empty()
        || digests.len() > MAX_COPIES
        || !digests.iter().all(|d| crate::engine_manifest::is_digest(d))
    {
        return None;
    }
    Some(digests)
}

fn digest(id: &str, text: &str) -> String {
    crate::engine_manifest::sha256_hex(format!("{id}:{text}").as_bytes())
}

fn withdraw(dir: &Path) -> Result<(), ()> {
    for name in ["consent", CONSENT] {
        match fs::remove_file(dir.join(name)) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => return Err(()),
        }
    }
    Ok(())
}

// Invalidate persistent legacy grants and prior sessions. Keep deposited replies.
pub fn end_session(app: &tauri::AppHandle) {
    if let Ok(entries) = base(app).and_then(|b| fs::read_dir(b).map_err(|_| UNAVAILABLE.to_owned()))
    {
        for entry in entries.flatten() {
            if valid_id(&entry.file_name().to_string_lossy()) && is_dir(&entry.path()) {
                let _ = withdraw(&entry.path());
                let _ = fs::remove_dir_all(entry.path().join(COPIES));
            }
        }
    }
}

/// The folder of a connected project, or nothing.
fn project(base: &Path, id: &str) -> Option<PathBuf> {
    if !valid_id(id) {
        return None;
    }
    let dir = base.join(id);
    (is_dir(&dir) && grant(&dir).is_some()).then_some(dir)
}

fn names(dir: &Path, valid: fn(&str) -> bool, max: usize) -> Vec<String> {
    let Ok(entries) = fs::read_dir(dir) else {
        return vec![];
    };
    let mut out: Vec<String> = entries
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
        .filter_map(|e| e.file_name().to_str().map(str::to_string))
        .filter(|n| valid(n))
        .take(max)
        .collect();
    out.sort_by_key(|n| {
        n.trim_end_matches(".txt")
            .rsplit('-')
            .next()
            .and_then(|d| d.parse::<usize>().ok())
    });
    out
}

/// Identifiers of the connected projects.
pub fn connected_in(base: &Path) -> Vec<String> {
    let Ok(entries) = fs::read_dir(base) else {
        return vec![];
    };
    let mut out: Vec<String> = entries
        .flatten()
        .filter_map(|e| e.file_name().to_str().map(str::to_string))
        .filter(|id| project(base, id).is_some())
        .take(MAX_PROJECTS)
        .collect();
    out.sort();
    out
}

pub fn copies_in(base: &Path, id: &str) -> Result<Vec<String>, ()> {
    let dir = project(base, id).ok_or(())?;
    let count = grant(&dir).ok_or(())?.len();
    Ok((1..=count).map(|i| format!("copie-{i}.txt")).collect())
}

pub fn read_copy_in(base: &Path, id: &str, name: &str) -> Result<String, ()> {
    if !valid_copy(name) {
        return Err(());
    }
    let dir = project(base, id).ok_or(())?;
    let folder = dir.join(COPIES);
    if !is_dir(&folder) {
        return Err(());
    }
    let text = read_text(&folder.join(name))?;
    let index = number(name, "copie-").ok_or(())? - 1;
    let allowed = grant(&dir).ok_or(())?;
    if allowed.get(index) != Some(&digest(id, &text)) {
        return Err(());
    }
    Ok(text)
}

pub fn replies_in(base: &Path, id: &str) -> Result<Vec<(String, String)>, ()> {
    let dir = project(base, id).ok_or(())?.join(REPLIES);
    Ok(names(&dir, valid_reply, MAX_REPLIES)
        .into_iter()
        .filter_map(|n| read_text(&dir.join(&n)).ok().map(|t| (n, t)))
        .collect())
}

/// Writes a new reply under a name chosen here; never replaces one.
pub fn deposit_in(base: &Path, id: &str, text: &str) -> Result<String, &'static str> {
    const UNKNOWN: &str = "Projet inconnu ou non connecté.";
    if !valid_text(text) {
        return Err("Réponse vide, invalide ou supérieure à 1 Mo.");
    }
    let dir = project(base, id).ok_or(UNKNOWN)?.join(REPLIES);
    fs::create_dir_all(&dir).map_err(|_| UNAVAILABLE)?;
    if !is_dir(&dir) {
        return Err(UNAVAILABLE);
    }
    let existing = names(&dir, valid_reply, usize::MAX);
    if existing.len() >= MAX_REPLIES {
        return Err("Trop de réponses dans ce projet : restituez-les ou déconnectez-le.");
    }
    let mut n = existing
        .iter()
        .filter_map(|e| number(e, "reponse-"))
        .max()
        .unwrap_or(0);
    loop {
        n += 1;
        if n > 9999 {
            return Err(UNAVAILABLE);
        }
        let name = format!("reponse-{n}.txt");
        let path = dir.join(&name);
        match fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
        {
            Ok(mut file) => {
                if file
                    .write_all(text.as_bytes())
                    .and_then(|_| file.sync_all())
                    .is_err()
                {
                    drop(file);
                    let _ = fs::remove_file(&path);
                    return Err(UNAVAILABLE);
                }
                return Ok(name);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(_) => return Err(UNAVAILABLE),
        }
    }
}

/// Replaces the published copies of a project and marks it connected.
pub fn publish_in(base: &Path, id: &str, copies: &[String]) -> Result<(), ()> {
    if !valid_id(id)
        || copies.is_empty()
        || copies.len() > MAX_COPIES
        || !copies.iter().all(|c| valid_text(c))
    {
        return Err(());
    }
    let dir = base.join(id);
    fs::create_dir_all(&dir).map_err(|_| ())?;
    if !is_dir(&dir) {
        return Err(());
    }
    withdraw(&dir)?;
    let partial = dir.join("copies.partial");
    let _ = fs::remove_dir_all(&partial);
    fs::create_dir(&partial).map_err(|_| ())?;
    let written = copies.iter().enumerate().try_for_each(|(i, text)| {
        let mut out = fs::File::create(partial.join(format!("copie-{}.txt", i + 1)))?;
        out.write_all(text.as_bytes())?;
        out.sync_all()
    });
    if written.is_err() {
        let _ = fs::remove_dir_all(&partial);
        return Err(());
    }
    let target = dir.join(COPIES);
    match fs::remove_dir_all(&target) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(_) => {
            let _ = fs::remove_dir_all(&partial);
            return Err(());
        }
    }
    fs::rename(&partial, &target).map_err(|_| {
        let _ = fs::remove_dir_all(&partial);
    })?;
    // Written last: a project is never served half published.
    let hashes: Vec<_> = copies.iter().map(|text| digest(id, text)).collect();
    let data = serde_json::to_vec(&(now().ok_or(())?, hashes)).map_err(|_| ())?;
    fs::File::create_new(dir.join(CONSENT))
        .and_then(|mut file| file.write_all(&data))
        .map_err(|_| ())
}

/// Removes everything published or deposited for a project.
pub fn revoke_in(base: &Path, id: &str) -> Result<(), ()> {
    if !valid_id(id) {
        return Err(());
    }
    let dir = base.join(id);
    // The marker goes first: a failure halfway leaves the project unserved.
    withdraw(&dir)?;
    match fs::remove_dir_all(&dir) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err(()),
    }
}

fn base(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map(|dir| dir.join(FOLDER))
        .map_err(|_| UNAVAILABLE.to_string())
}

#[tauri::command]
pub fn connector_publish(
    app: tauri::AppHandle,
    id: String,
    copies: Vec<String>,
) -> Result<(), String> {
    publish_in(&base(&app)?, &id, &copies)
        .map_err(|_| "Échec de la connexion du projet.".to_string())
}

#[tauri::command]
pub fn connector_revoke(app: tauri::AppHandle, id: String) -> Result<(), String> {
    revoke_in(&base(&app)?, &id).map_err(|_| "Échec de la déconnexion du projet.".to_string())
}

#[tauri::command]
pub fn connector_projects(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    Ok(connected_in(&base(&app)?))
}

#[tauri::command]
pub fn connector_replies(
    app: tauri::AppHandle,
    id: String,
) -> Result<Vec<(String, String)>, String> {
    replies_in(&base(&app)?, &id).map_err(|_| "Projet non connecté.".to_string())
}

/// This executable, for the AI client's configuration: no document data.
#[tauri::command]
pub fn connector_server() -> Result<String, String> {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.to_str().map(str::to_string))
        .ok_or_else(|| UNAVAILABLE.to_string())
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("plivoile-connector-{name}"));
        let _ = fs::remove_dir_all(&dir);
        dir
    }
    pub const A: &str = "0123456789abcdef0123456789abcdef";
    pub const B: &str = "fedcba9876543210fedcba9876543210";

    #[test]
    fn names_follow_closed_patterns() {
        assert!(valid_copy("copie-1.txt"));
        assert!(valid_copy("copie-9999.txt"));
        assert!(!valid_copy("copie-0.txt"));
        assert!(!valid_copy("copie-01.txt"));
        assert!(!valid_copy("copie-10000.txt"));
        assert!(!valid_copy("copie-1.docx"));
        assert!(!valid_copy("../copie-1.txt"));
        assert!(!valid_copy("copie-1.txt/../../vault-device.key"));
        assert!(!valid_copy("reponse-1.txt"));
        assert!(valid_reply("reponse-2.txt"));
    }

    #[test]
    fn publish_replace_and_revoke() {
        let dir = folder("cycle");
        assert!(connected_in(&dir).is_empty());
        publish_in(&dir, A, &["un".into(), "deux".into()]).unwrap();
        assert_eq!(connected_in(&dir), vec![A.to_string()]);
        assert_eq!(copies_in(&dir, A).unwrap(), ["copie-1.txt", "copie-2.txt"]);
        publish_in(&dir, A, &["trois".into()]).unwrap();
        assert_eq!(copies_in(&dir, A).unwrap(), ["copie-1.txt"]);
        assert_eq!(read_copy_in(&dir, A, "copie-1.txt").unwrap(), "trois");
        assert!(read_copy_in(&dir, A, "copie-2.txt").is_err());
        revoke_in(&dir, A).unwrap();
        revoke_in(&dir, A).unwrap();
        assert!(connected_in(&dir).is_empty());
        assert!(copies_in(&dir, A).is_err());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn stale_expired_and_unselected_copies_are_refused() {
        let base = folder("expiry");
        let dir = base.join(A);
        publish_in(&base, A, &["synthetic".into()]).unwrap();
        let marker = dir.join(CONSENT);
        let folder = dir.join(COPIES);
        fs::write(folder.join("copie-2.txt"), "extra").unwrap();
        assert_eq!(copies_in(&base, A).unwrap().len(), 1);
        assert!(read_copy_in(&base, A, "copie-2.txt").is_err());
        assert!(read_copy_in(&base, B, "copie-1.txt").is_err());
        fs::write(folder.join("copie-1.txt"), "changed").unwrap();
        assert!(read_copy_in(&base, A, "copie-1.txt").is_err());
        let hashes = grant(&dir).unwrap();
        fs::write(
            &marker,
            serde_json::to_vec(&(now().unwrap() - TTL, hashes)).unwrap(),
        )
        .unwrap();
        assert!(connected_in(&base).is_empty());
        assert!(deposit_in(&base, A, "test").is_err());
        fs::remove_file(marker).unwrap();
        fs::write(dir.join("consent"), b"").unwrap();
        assert!(copies_in(&base, A).is_err());
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn invalid_publications_are_refused() {
        let dir = folder("invalid");
        assert!(publish_in(&dir, "../x", &["a".into()]).is_err());
        assert!(publish_in(&dir, A, &["  ".into()]).is_err());
        assert!(publish_in(&dir, A, &["a\0b".into()]).is_err());
        assert!(publish_in(&dir, A, &vec!["a".to_string(); MAX_COPIES + 1]).is_err());
        assert!(connected_in(&dir).is_empty());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn replies_are_numbered_and_never_replaced() {
        let dir = folder("replies");
        assert!(deposit_in(&dir, A, "texte").is_err());
        publish_in(&dir, A, &["copie".into()]).unwrap();
        assert_eq!(deposit_in(&dir, A, "première").unwrap(), "reponse-1.txt");
        assert_eq!(deposit_in(&dir, A, "seconde").unwrap(), "reponse-2.txt");
        assert!(deposit_in(&dir, A, "").is_err());
        // Publishing again keeps the replies.
        publish_in(&dir, A, &["autre".into()]).unwrap();
        assert_eq!(
            replies_in(&dir, A).unwrap(),
            vec![
                ("reponse-1.txt".to_string(), "première".to_string()),
                ("reponse-2.txt".to_string(), "seconde".to_string())
            ]
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_folder_without_consent_is_not_a_project() {
        let dir = folder("consent");
        fs::create_dir_all(dir.join(B).join(COPIES)).unwrap();
        fs::write(dir.join(B).join(COPIES).join("copie-1.txt"), b"x").unwrap();
        assert!(connected_in(&dir).is_empty());
        assert!(read_copy_in(&dir, B, "copie-1.txt").is_err());
        assert!(deposit_in(&dir, B, "x").is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}
