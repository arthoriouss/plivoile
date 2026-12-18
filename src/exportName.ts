// The name offered for an exported file: the document's own name with what
// was done to it, unless that name would carry a protected value.

const copied = " - anonymis\u00e9";
const restored = " - restitu\u00e9";
// Longest base kept: well under the limits of Windows paths.
const longest = 120;

/** Lowercase, without accents nor repeated spaces: how a name is compared. */
function folded(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[\s_.\-–—]+/g, " ")
    .trim();
}

/** The name without its extension, made safe for a Windows file name. */
export function baseName(name: string) {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return "";
  return (
    name
      .slice(0, dot)
      // Neither a folder nor a character Windows refuses.
      .replace(/[<>:"/\\|?*\p{Cc}]/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, longest)
      .replace(/^[.\s]+|[.\s]+$/g, "")
  );
}

/**
 * `back`: a restitution, named after the reply it restores. A copy keeps
 * the document's name only when no value protected in it, nor any value
 * offered for protection, can be read in that name: the name leaves with the
 * copy. Pasted text, without a file name, keeps the plain names.
 */
export function exportName(
  name: string,
  format: string,
  back: boolean,
  values: string[],
) {
  const base = baseName(name);
  if (!base) return (back ? "restitution" : "copie") + "." + format;
  if (back) return base + restored + "." + format;
  const plain = " " + folded(base) + " ";
  const leaks = values.some((v) => {
    const f = folded(v);
    return f.length > 0 && plain.includes(f);
  });
  return (leaks ? "document" : base) + copied + "." + format;
}
