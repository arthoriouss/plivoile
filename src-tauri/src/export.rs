use std::{fs::OpenOptions, io::Write};
use tauri_plugin_dialog::DialogExt;

fn allowed(name: &str) -> bool {
    matches!(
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

#[tauri::command]
pub async fn save_copy(
    app: tauri::AppHandle,
    name: String,
    bytes: Vec<u8>,
) -> Result<bool, String> {
    if !allowed(&name) || bytes.is_empty() || bytes.len() > 25_000_000 {
        return Err("Export non valide".into());
    }
    let ext = name.rsplit('.').next().unwrap_or_default();
    let Some(file) = app
        .dialog()
        .file()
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
}
