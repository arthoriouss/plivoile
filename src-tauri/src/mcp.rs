//! Local MCP server, started by an AI client as `plivoile.exe --mcp`.
//!
//! Newline-delimited JSON-RPC on stdin/stdout, no network. It serves only the
//! connector folder (`connector.rs`): checked copies of the projects the user
//! connected, and replies the AI deposits. It never opens the missions, kept
//! files or device key, and writes nothing but protocol responses.

use crate::connector;
use serde_json::{json, Value};
use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};

const VERSIONS: [&str; 3] = ["2025-06-18", "2025-03-26", "2024-11-05"];
/// One request; a reply is 1 MB of text at most, escaped.
const MAX_LINE: usize = 4_000_000;
const REFUSED: &str = "Projet inconnu ou non connecté à Plivoile.";
const NO_COPY: &str = "Copie introuvable dans ce projet.";

/// The folder the desktop app uses through `app_local_data_dir()`.
pub fn default_base() -> Option<PathBuf> {
    let local = std::env::var_os("LOCALAPPDATA")?;
    Some(
        PathBuf::from(local)
            .join("com.arthoriouss.plivoile")
            .join(connector::FOLDER),
    )
}

pub fn serve(base: &Path) {
    let stdin = std::io::stdin();
    let mut input = stdin.lock();
    let mut out = std::io::stdout().lock();
    loop {
        let reply = match read_line(&mut input) {
            Line::End => return,
            Line::TooLong => Some(error(Value::Null, -32700, "Requête trop volumineuse.")),
            Line::Text(line) if line.trim_ascii().is_empty() => continue,
            Line::Text(line) => match serde_json::from_slice::<Value>(&line) {
                Ok(request) => handle(base, &request),
                Err(_) => Some(error(Value::Null, -32700, "Requête illisible.")),
            },
        };
        if let Some(reply) = reply {
            let sent = writeln!(out, "{reply}").and_then(|_| out.flush());
            if sent.is_err() {
                return;
            }
        }
    }
}

enum Line {
    Text(Vec<u8>),
    TooLong,
    End,
}

/// Reads one line, discarding the rest of it beyond `MAX_LINE`.
fn read_line(input: &mut impl BufRead) -> Line {
    let mut line = vec![];
    let mut long = false;
    loop {
        let Ok(buf) = input.fill_buf() else {
            return Line::End;
        };
        if buf.is_empty() {
            return if line.is_empty() && !long {
                Line::End
            } else if long {
                Line::TooLong
            } else {
                Line::Text(line)
            };
        }
        let (chunk, done) = match buf.iter().position(|&b| b == b'\n') {
            Some(i) => (&buf[..i], Some(i + 1)),
            None => (buf, None),
        };
        if !long && line.len() + chunk.len() <= MAX_LINE {
            line.extend_from_slice(chunk);
        } else {
            long = true;
            line.clear();
        }
        let used = done.unwrap_or(buf.len());
        input.consume(used);
        if done.is_some() {
            return if long {
                Line::TooLong
            } else {
                Line::Text(line)
            };
        }
    }
}

fn error(id: Value, code: i64, message: &str) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}})
}

fn tools() -> Value {
    let project = json!({
        "type": "string",
        "description": "Identifiant du projet (32 caractères hexadécimaux), donné par list_projects.",
        "pattern": "^[0-9a-f]{32}$"
    });
    json!([
        {
            "name": "list_projects",
            "description": "Liste les projets Plivoile que l’utilisateur a connectés, avec le nombre de copies pseudonymisées de chacun.",
            "inputSchema": {"type": "object", "properties": {}, "additionalProperties": false},
            "annotations": {"readOnlyHint": true, "openWorldHint": false}
        },
        {
            "name": "list_copies",
            "description": "Liste les copies pseudonymisées d’un projet connecté. Les valeurs réelles y sont remplacées par des codes comme [[PER_0123456789AB]] : conservez ces codes tels quels.",
            "inputSchema": {"type": "object", "properties": {"project": project}, "required": ["project"], "additionalProperties": false},
            "annotations": {"readOnlyHint": true, "openWorldHint": false}
        },
        {
            "name": "read_copy",
            "description": "Lit le texte d’une copie pseudonymisée d’un projet connecté.",
            "inputSchema": {"type": "object", "properties": {"project": project, "copy": {"type": "string", "description": "Nom donné par list_copies, par exemple copie-1.txt.", "pattern": "^copie-[1-9][0-9]{0,3}\\.txt$"}}, "required": ["project", "copy"], "additionalProperties": false},
            "annotations": {"readOnlyHint": true, "openWorldHint": false}
        },
        {
            "name": "deposit_reply",
            "description": "Dépose une réponse texte dans un projet connecté, pour que l’utilisateur la restitue dans Plivoile. Gardez chaque code [[...]] exactement tel qu’il apparaît dans les copies. Une réponse ne remplace jamais une autre.",
            "inputSchema": {"type": "object", "properties": {"project": project, "text": {"type": "string", "description": "Texte de la réponse, 1 Mo au plus."}}, "required": ["project", "text"], "additionalProperties": false},
            "annotations": {"readOnlyHint": false, "destructiveHint": false, "idempotentHint": false, "openWorldHint": false}
        }
    ])
}

fn text(message: impl Into<String>, failed: bool) -> Value {
    json!({"content": [{"type": "text", "text": message.into()}], "isError": failed})
}

fn arg<'a>(args: &'a Value, name: &str) -> &'a str {
    args.get(name).and_then(Value::as_str).unwrap_or_default()
}

fn call(base: &Path, name: &str, args: &Value) -> Value {
    match name {
        "list_projects" => {
            let projects: Vec<Value> = connector::connected_in(base)
                .into_iter()
                .map(|id| {
                    let copies = connector::copies_in(base, &id).map_or(0, |c| c.len());
                    json!({"project": id, "copies": copies})
                })
                .collect();
            text(json!({"projects": projects}).to_string(), false)
        }
        "list_copies" => match connector::copies_in(base, arg(args, "project")) {
            Ok(copies) => text(json!({"copies": copies}).to_string(), false),
            Err(()) => text(REFUSED, true),
        },
        "read_copy" => {
            let project = arg(args, "project");
            if connector::copies_in(base, project).is_err() {
                return text(REFUSED, true);
            }
            match connector::read_copy_in(base, project, arg(args, "copy")) {
                Ok(copy) => text(copy, false),
                Err(()) => text(NO_COPY, true),
            }
        }
        "deposit_reply" => {
            match connector::deposit_in(base, arg(args, "project"), arg(args, "text")) {
                Ok(name) => text(
                    format!(
                        "Réponse déposée ({name}). L’utilisateur la restituera depuis l’onglet Projets de Plivoile."
                    ),
                    false,
                ),
                Err(message) => text(message, true),
            }
        }
        _ => text("Outil inconnu.", true),
    }
}

/// One JSON-RPC message; `None` for notifications.
pub fn handle(base: &Path, request: &Value) -> Option<Value> {
    let Some(object) = request.as_object() else {
        return Some(error(Value::Null, -32600, "Requête non valide."));
    };
    let method = object.get("method").and_then(Value::as_str);
    let id = match object.get("id") {
        // A notification, or a response to us: nothing to answer.
        None => return None,
        Some(id) if id.is_string() || id.is_i64() || id.is_u64() => id.clone(),
        Some(_) => return Some(error(Value::Null, -32600, "Requête non valide.")),
    };
    let Some(method) = method else {
        return Some(error(id, -32600, "Requête non valide."));
    };
    let params = object.get("params").cloned().unwrap_or(json!({}));
    let result = match method {
        "initialize" => {
            let asked = params
                .get("protocolVersion")
                .and_then(Value::as_str)
                .unwrap_or_default();
            let version = VERSIONS
                .iter()
                .find(|v| **v == asked)
                .unwrap_or(&VERSIONS[0]);
            json!({
                "protocolVersion": version,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "plivoile", "version": env!("CARGO_PKG_VERSION")},
                "instructions": "Plivoile expose uniquement les copies pseudonymisées des projets que l’utilisateur a connectés. Les codes [[...]] remplacent des valeurs réelles : ne tentez pas de les deviner et recopiez-les à l’identique dans vos réponses."
            })
        }
        "ping" => json!({}),
        "tools/list" => json!({"tools": tools()}),
        "tools/call" => {
            let Some(name) = params.get("name").and_then(Value::as_str) else {
                return Some(error(id, -32602, "Outil manquant."));
            };
            let args = params.get("arguments").cloned().unwrap_or(json!({}));
            call(base, name, &args)
        }
        _ => return Some(error(id, -32601, "Méthode inconnue.")),
    };
    Some(json!({"jsonrpc": "2.0", "id": id, "result": result}))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::connector::tests::{folder, A, B};
    use crate::connector::{deposit_in, publish_in, replies_in};
    use std::fs;

    fn tool(base: &Path, name: &str, args: Value) -> Value {
        let reply = handle(
            base,
            &json!({"jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": {"name": name, "arguments": args}}),
        )
        .unwrap();
        assert_eq!(reply["id"], 7);
        reply["result"].clone()
    }
    fn said(result: &Value) -> &str {
        result["content"][0]["text"].as_str().unwrap()
    }

    #[test]
    fn initialize_and_list_tools() {
        let dir = folder("mcp-init");
        let reply = handle(
            &dir,
            &json!({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-03-26"}}),
        )
        .unwrap();
        assert_eq!(reply["result"]["protocolVersion"], "2025-03-26");
        assert!(handle(
            &dir,
            &json!({"jsonrpc": "2.0", "method": "notifications/initialized"})
        )
        .is_none());
        let reply = handle(
            &dir,
            &json!({"jsonrpc": "2.0", "id": "a", "method": "tools/list"}),
        )
        .unwrap();
        let names: Vec<&str> = reply["result"]["tools"]
            .as_array()
            .unwrap()
            .iter()
            .map(|t| t["name"].as_str().unwrap())
            .collect();
        assert_eq!(
            names,
            ["list_projects", "list_copies", "read_copy", "deposit_reply"]
        );
        let unknown = handle(
            &dir,
            &json!({"jsonrpc": "2.0", "id": 2, "method": "resources/read"}),
        )
        .unwrap();
        assert_eq!(unknown["error"]["code"], -32601);
    }

    #[test]
    fn reads_copies_and_deposits_replies_of_a_connected_project() {
        let dir = folder("mcp-flow");
        publish_in(&dir, A, &["Le client [[ORG_0123456789AB]].".into()]).unwrap();
        let listed = tool(&dir, "list_projects", json!({}));
        assert_eq!(
            said(&listed),
            json!({"projects": [{"project": A, "copies": 1}]}).to_string()
        );
        let copies = tool(&dir, "list_copies", json!({"project": A}));
        assert_eq!(said(&copies), r#"{"copies":["copie-1.txt"]}"#);
        let copy = tool(
            &dir,
            "read_copy",
            json!({"project": A, "copy": "copie-1.txt"}),
        );
        assert_eq!(copy["isError"], false);
        assert_eq!(said(&copy), "Le client [[ORG_0123456789AB]].");
        let deposited = tool(
            &dir,
            "deposit_reply",
            json!({"project": A, "text": "Bilan de [[ORG_0123456789AB]]."}),
        );
        assert_eq!(deposited["isError"], false);
        assert_eq!(
            replies_in(&dir, A).unwrap(),
            vec![(
                "reponse-1.txt".to_string(),
                "Bilan de [[ORG_0123456789AB]].".to_string()
            )]
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn requests_outside_the_project_are_refused() {
        let dir = folder("mcp-outside");
        publish_in(&dir, A, &["copie".into()]).unwrap();
        // Files the server must never reach, beside and above the folder.
        fs::write(dir.join("vault-device.key"), b"secret").unwrap();
        fs::create_dir_all(dir.join(B).join("copies")).unwrap();
        fs::write(dir.join(B).join("copies").join("copie-1.txt"), b"x").unwrap();
        for (project, copy) in [
            (B, "copie-1.txt"),
            ("..", "copie-1.txt"),
            ("../missions", "copie-1.txt"),
            (A, "../../vault-device.key"),
            (A, "..\\..\\vault-device.key"),
            (A, "copie-2.txt"),
            (A, "C:\\Windows\\win.ini"),
            (A, "copie-1.txt:stream"),
        ] {
            let result = tool(&dir, "read_copy", json!({"project": project, "copy": copy}));
            assert_eq!(result["isError"], true, "{project} {copy}");
            assert!(!said(&result).contains("secret"));
        }
        for project in [B, "..", "", "0123456789ABCDEF0123456789ABCDEF"] {
            assert_eq!(
                tool(&dir, "list_copies", json!({"project": project}))["isError"],
                true
            );
            assert_eq!(
                tool(
                    &dir,
                    "deposit_reply",
                    json!({"project": project, "text": "x"})
                )["isError"],
                true
            );
        }
        assert!(!dir.join(B).join("replies").exists());
        assert!(deposit_in(&dir, A, "ok").is_ok());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn malformed_messages_get_errors() {
        let dir = folder("mcp-malformed");
        assert_eq!(
            handle(&dir, &json!([1, 2])).unwrap()["error"]["code"],
            -32600
        );
        assert_eq!(
            handle(&dir, &json!({"id": 1})).unwrap()["error"]["code"],
            -32600
        );
        assert_eq!(
            handle(
                &dir,
                &json!({"id": 1, "method": "tools/call", "params": {}})
            )
            .unwrap()["error"]["code"],
            -32602
        );
        let unknown = tool(&dir, "delete_vault", json!({}));
        assert_eq!(unknown["isError"], true);
    }

    #[test]
    fn long_lines_are_dropped_without_losing_the_next() {
        let mut long = vec![b'x'; MAX_LINE + 10];
        long.extend_from_slice(b"\n{\"id\":1}\n");
        let mut input = std::io::BufReader::with_capacity(1024, &long[..]);
        assert!(matches!(read_line(&mut input), Line::TooLong));
        assert!(matches!(read_line(&mut input), Line::Text(l) if l == b"{\"id\":1}"));
        assert!(matches!(read_line(&mut input), Line::End));
    }
}
