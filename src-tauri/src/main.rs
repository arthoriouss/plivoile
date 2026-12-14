#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(any(debug_assertions, test))]
mod engine_bridge;
mod export;
#[cfg(any(debug_assertions, test))]
mod hybrid_host;
#[cfg(any(debug_assertions, test))]
mod pdf_pilot;
fn main() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_dialog::init());
    #[cfg(debug_assertions)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        export::save_copy,
        engine_bridge::check_local_engine,
        hybrid_host::analyze_local_pilot,
        pdf_pilot::analyze_pdf_pilot
    ]);
    #[cfg(not(debug_assertions))]
    let builder = builder.invoke_handler(tauri::generate_handler![export::save_copy]);
    builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .run(tauri::generate_context!())
        .expect("Impossible de démarrer Plivoile");
}
