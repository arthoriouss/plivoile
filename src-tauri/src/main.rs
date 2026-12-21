#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod connector;
mod device_key;
#[cfg(any(debug_assertions, test))]
mod engine_bridge;
mod engine_manifest;
mod export;
mod hybrid_host;
mod mcp;
mod missions;
#[cfg(any(debug_assertions, test))]
mod pdf_pilot;
fn main() {
    // Started by an AI client as a local MCP server: no window, no updater.
    let args: Vec<_> = std::env::args_os().skip(1).collect();
    if args.len() == 1 && args[0] == "--mcp" {
        if let Some(base) = mcp::default_base() {
            mcp::serve(&base);
        }
        return;
    }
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
        connector::connector_publish,
        connector::connector_revoke,
        connector::connector_projects,
        connector::connector_replies,
        connector::connector_server,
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
        connector::connector_publish,
        connector::connector_revoke,
        connector::connector_projects,
        connector::connector_replies,
        connector::connector_server,
        hybrid_host::local_engine_expected,
        hybrid_host::analyze_local,
        hybrid_host::warm_local_engine,
        hybrid_host::cancel_local_analysis
    ]);
    builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .build(tauri::generate_context!())
        .expect("Impossible de démarrer Plivoile")
        .run(|app, event| {
            if let tauri::RunEvent::Ready = event {
                connector::end_session(app);
            }
            if let tauri::RunEvent::Exit = event {
                connector::end_session(app);
                hybrid_host::shutdown();
            }
        });
}
