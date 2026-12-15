#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod device_key;
#[cfg(any(debug_assertions, test))]
mod engine_bridge;
mod engine_manifest;
mod export;
mod hybrid_host;
mod missions;
#[cfg(any(debug_assertions, test))]
mod pdf_pilot;
fn main() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_dialog::init());
    #[cfg(debug_assertions)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        export::save_copy,
        device_key::device_vault_key,
        missions::missions_list,
        missions::mission_save,
        missions::mission_delete,
        missions::mission_file_save,
        missions::mission_file_read,
        engine_bridge::check_local_engine,
        hybrid_host::local_engine_expected,
        hybrid_host::analyze_local,
        hybrid_host::warm_local_engine,
        hybrid_host::cancel_local_analysis,
        pdf_pilot::analyze_pdf_pilot
    ]);
    #[cfg(not(debug_assertions))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        export::save_copy,
        device_key::device_vault_key,
        missions::missions_list,
        missions::mission_save,
        missions::mission_delete,
        missions::mission_file_save,
        missions::mission_file_read,
        hybrid_host::local_engine_expected,
        hybrid_host::analyze_local,
        hybrid_host::warm_local_engine,
        hybrid_host::cancel_local_analysis
    ]);
    builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .build(tauri::generate_context!())
        .expect("Impossible de démarrer Plivoile")
        .run(|_, event| {
            if let tauri::RunEvent::Exit = event {
                hybrid_host::shutdown();
            }
        });
}
