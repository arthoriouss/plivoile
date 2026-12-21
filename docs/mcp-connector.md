# Local MCP connector for pseudonymised copies

- Status: Pilot
- Scope: Claude Desktop (or any local MCP client) on the same Windows session

## Goal

An accountant asks Claude Desktop to work on a project's documents, for
example to draft a balance sheet note. Claude reads the pseudonymised copies
of that project, writes its answer back as a reply, and the accountant
restores the reply in Plivoile. Codes such as `[[PER_<12 hex>]]` travel to the
AI. Missed or deliberately visible information can travel with them. Preview the selected text before granting access. The client can forward text to a remote service.

## Hard rules

1. The connector never exposes the vault, the original documents, the device
   key or saved restitutions. Its residual check covers known vault values only.
2. It is local only: MCP over stdio, no socket, no network.
3. The user opts in per selected copy for 30 minutes, from the Projects page, and can revoke it.
4. Every exposed copy has passed the app's export checks, then a second
   residual check against the project's vault before it is published.

## Design

### Which process serves it

The installed `plivoile.exe` started with the single argument `--mcp`. In that
mode `main` never builds the Tauri app: no window, no updater, no device key,
no engine. It runs a small JSON-RPC loop on stdin/stdout
(`src-tauri/src/mcp.rs`) and exits when stdin closes. One binary keeps
signing and updates unchanged; a Windows GUI-subsystem executable still uses
the pipes its parent passes, which is how Claude Desktop starts MCP servers.

Claude Desktop configuration (shown in the app when a project is connected):

```json
{
  "mcpServers": {
    "plivoile": {
      "command": "C:\\Users\\<user>\\AppData\\Local\\Plivoile\\plivoile.exe",
      "args": ["--mcp"]
    }
  }
}
```

### What it can reach: the connector folder

The MCP process only reads and writes
`%LOCALAPPDATA%\com.arthoriouss.plivoile\connector\`, the same folder the app
reaches through `app_local_data_dir()`:

```
connector/
  <project id>/
    grant-v2             issuance time and project-bound digests, written last
    copies/copie-1.txt   plain text of each checked copy
    replies/reponse-1.txt  text deposited by the AI, never overwritten
```

The app publishes a project into this folder; the server never opens
`missions/`, `mission-files/` or `vault-device.key`, and it has no code that
could decrypt them. Projects without a `consent` marker do not exist for the
server.

### Publishing (app side, `src/connector.ts`)

When a user chooses **Connecter une IA**, the app:

1. takes the project's kept files whose event is `copie` (never
   `restitution`): these were written only after the review's export checks
   passed (`Review.tsx`, `exportCopy`);
2. reads each one back with the same reader used for imports and extracts its
   text;
3. refuses to publish anything if any vault value of the project still
   appears in that text (case- and whitespace-insensitive);
4. displays the exact texts locally with every checkbox initially clear. Choose **Partager la sélection** to recheck the previewed text and publish only selected copies. New exports do not refresh this grant. Disconnect before making a different selection and save pending replies first.

Each read requires an unexpired grant and a matching digest for the project and ordinal. Changes to the published bytes are rejected. The clock comes from Windows. This checks for stale files and does not authenticate a hostile process running as the same user. Grants apply to local MCP clients collectively.

Exposed names are neutral (`copie-1.txt`, `copie-2.txt`…): the imported file
name and the project name can be real data and are never published. A project
is identified to the AI by its random 32-hex identifier only.

Only text is exposed, never the Office or PDF file itself: images, metadata,
comments or hidden parts cannot carry a value the review did not show.

### Tools

| Tool            | Arguments         | Effect                                         |
| --------------- | ----------------- | ---------------------------------------------- |
| `list_projects` | —                 | Connected project identifiers and copy counts  |
| `list_copies`   | `project`         | Neutral names of the project's copies          |
| `read_copy`     | `project`, `copy` | Text of one copy                               |
| `deposit_reply` | `project`, `text` | Writes `replies/reponse-<n>.txt`, no overwrite |

Every argument is checked against a closed pattern (`[0-9a-f]{32}`,
`copie-<n>.txt`) before a path is built, and the project must be connected.
Anything else is refused with the same message, so the AI cannot probe what
exists outside the connected projects. Replies are UTF-8 text, 1 MB at most,
100 per project; files are opened without following links.

### Restoring a reply

The Projects page lists the replies of a connected project. "Restituer" opens
the project with its vault and starts the usual restitution review on the
reply's text; the restored document is saved only through the existing export
dialog and is never written back to the connector folder.

### Revoking

"Déconnecter" deletes the project's connector folder, copies and replies
included. Deleting the project revokes it too. Explicit project closure asks before disconnecting. Expiry ends server access, with the Projects view refreshing every 30 seconds. Application start and exit invalidate previous grants and remove published copies on a best-effort basis, preserving replies for reconnection. Legacy empty consent markers grant no access in this version. Restart existing client processes after upgrading. A crash may leave local plaintext files until the next launch. Revocation cannot recall material already read.

## Threat model

| Threat                                                                       | Mitigation                                                                                                       |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| The AI asks for a file outside the project (`..`, another id, the vault key) | Closed patterns, consent marker, fixed folder; refused without detail. Tested.                                   |
| A copy still holds a known vault value                                       | Export checks at review, then residual check against the vault before publishing; publication is all-or-nothing. |
| Real values in names                                                         | Neutral copy names; project shown by identifier only.                                                            |
| Restitutions exposed                                                         | Only `copie` events are published; restored output never goes to the connector folder.                           |
| A large or malformed request                                                 | Bounded lines (4 MB), bounded replies, JSON-RPC errors; no panic path on input.                                  |
| Network exposure                                                             | stdio only; the MCP mode does not start the updater or open a socket.                                            |
| Logs                                                                         | The server writes nothing but protocol responses; no content, names or ids in stderr.                            |
| A reply that overwrites or plants files                                      | Server-chosen names, `create_new`, fixed folder, text only.                                                      |

### Out of scope / limits

- Same Windows user: another program running as this user can read the
  connector folder, as it can read any exported copy. The boundary is that
  the MCP process holds no key and is only given checked copies; it is not an
  OS sandbox. The published copies are as sensitive as an exported copy.
- The AI client itself (Claude Desktop) sends the copies to its model: that
  is the purpose, and why only checked, pseudonymised text is published.
- Copies made before connecting are published only if they were kept with the
  project ("Non gardé" copies cannot be).
- The reply is restored as text; Office formatting is not rebuilt.
