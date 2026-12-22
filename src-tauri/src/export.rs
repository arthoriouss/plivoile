use percent_encoding::percent_decode;
use std::{fs::OpenOptions, io::Write};
use tauri::ipc::{InvokeBody, Request};
use tauri_plugin_dialog::DialogExt;

/// A document's own name with what was done to it, as `exportName` builds
/// it: a plain file name, never a folder, for an exported document only.
fn named_after_document(name: &str) -> bool {
    let Some((stem, ext)) = name.rsplit_once('.') else {
        return false;
    };
    if !matches!(ext, "docx" | "xlsx" | "pdf" | "txt") {
        return false;
    }
    let Some(base) = stem
        .strip_suffix(" - anonymisé")
        .or_else(|| stem.strip_suffix(" - restitué"))
    else {
        return false;
    };
    let length = base.chars().count();
    (1..=120).contains(&length)
        && !base.starts_with(['.', ' '])
        && !base.ends_with(['.', ' '])
        && base
            .chars()
            .all(|c| !c.is_control() && !"<>:\"/\\|?*".contains(c))
}

fn allowed(name: &str) -> bool {
    named_after_document(name)
        || matches!(
            name,
            "copie.docx"
                | "copie.xlsx"
                | "copie.pdf"
                | "copie.txt"
                | "restitution.docx"
                | "restitution.txt"
                | "restitution.xlsx"
                | "restitution.pdf"
                | "mission.plivoile"
                | "espace.plivoile"
                | "journal.csv"
        )
}

/// The bytes of a command called with a file instead of named arguments. The
/// webview may fall back to a JSON list when it cannot send them raw.
pub fn body(request: &Request<'_>) -> Option<Vec<u8>> {
    match request.body() {
        InvokeBody::Raw(bytes) => Some(bytes.clone()),
        InvokeBody::Json(value) => serde_json::from_value(value.clone()).ok(),
    }
}

/// A text sent beside those bytes, percent-encoded: headers are ASCII only.
pub fn header(request: &Request<'_>, name: &str) -> Option<String> {
    decoded(request.headers().get(name)?.as_bytes())
}

fn decoded(value: &[u8]) -> Option<String> {
    percent_decode(value)
        .decode_utf8()
        .ok()
        .map(|text| text.into_owned())
}

#[tauri::command]
pub async fn save_copy(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    request: Request<'_>,
) -> Result<bool, String> {
    let (Some(name), Some(bytes)) = (header(&request, "x-name"), body(&request)) else {
        return Err("Export non valide".into());
    };
    if !allowed(&name) || bytes.is_empty() || bytes.len() > 25_000_000 {
        return Err("Export non valide".into());
    }
    let ext = name.rsplit('.').next().unwrap_or_default();
    let Some(file) = app
        .dialog()
        .file()
        // Without a parent, the window could open behind the app.
        .set_parent(&window)
        .add_filter("Plivoile", &[ext])
        .set_file_name(&name)
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = file.into_path().map_err(|_| "Emplacement non valide")?;
    if path.extension().and_then(|v| v.to_str()) != Some(ext) {
        return Err("Vérifiez l’extension du fichier.".into());
    }
    let mut out = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|_| {
            "Choisissez un nouveau nom dans un dossier accessible. Aucun écrasement autorisé."
        })?;
    out.write_all(&bytes)
        .and_then(|_| out.sync_all())
        .map_err(|_| "Échec de l’écriture de la copie")?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_known_export_names() {
        assert!(allowed("copie.docx"));
        assert!(allowed("copie.xlsx"));
        assert!(allowed("copie.pdf"));
        assert!(allowed("espace.plivoile"));
        assert!(allowed("restitution.xlsx"));
        assert!(allowed("journal.csv"));
        assert!(!allowed("journal.xlsx"));
        assert!(!allowed("copie.xlsm"));
        assert!(!allowed("../copie.docx"));
        assert!(!allowed("mission.exe"));
    }
    #[test]
    fn a_name_is_decoded_then_checked() {
        let read = |value: &str| decoded(value.as_bytes());
        assert_eq!(
            read("bilan%202025%20-%20anonymis%C3%A9.pdf").as_deref(),
            Some("bilan 2025 - anonymisé.pdf")
        );
        // An encoded path is refused like a plain one.
        assert!(!allowed(
            &read("..%2Fbilan%20-%20anonymis%C3%A9.pdf").unwrap()
        ));
        assert_eq!(read("bilan%FF.pdf"), None);
    }
    #[test]
    fn document_names_stay_plain_file_names() {
        assert!(allowed("bilan 2025 - anonymisé.pdf"));
        assert!(allowed("document - anonymisé.xlsx"));
        assert!(allowed("Rapport (version 2) - restitué.docx"));
        assert!(!allowed(" - anonymisé.pdf"));
        assert!(!allowed("bilan - anonymisé.exe"));
        assert!(!allowed("bilan.pdf"));
        assert!(!allowed("../bilan - anonymisé.pdf"));
        assert!(!allowed("..\\bilan - anonymisé.pdf"));
        assert!(!allowed("C:bilan - anonymisé.pdf"));
        assert!(!allowed(".bilan - restitué.txt"));
        assert!(!allowed("bilan\u{7} - restitué.txt"));
        assert!(!allowed(&("x".repeat(121) + " - anonymisé.pdf")));
        assert!(allowed(&("x".repeat(120) + " - anonymisé.pdf")));
    }
}
