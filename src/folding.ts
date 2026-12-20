// Folding shared by the refusal check and the search for other forms of a
// name. For refusal and matching only: never to choose a replacement.

/** Case, accents, invisible characters, apostrophes, dashes and spaces
 * aside. */
export function normalize(text: string) {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}+/gu, "")
    .replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/gu, "")
    .replace(/[’ʼ]/gu, "'")
    .replace(/[‐‑–]/gu, "-")
    .replace(/\s+/gu, " ")
    .trim();
}

let letters: Map<string, string> | undefined;
/** Every Latin character a folded letter stands for, as a class: "e"
 * covers "é", "È"… */
export function letterClass(base: string) {
  if (!letters) {
    const groups = new Map<string, string[]>();
    for (let c = 0x41; c <= 0x24f; c++) {
      const ch = String.fromCodePoint(c);
      const folded = normalize(ch);
      if (folded.length === 1 && /\p{L}/u.test(ch))
        groups.set(folded, [...(groups.get(folded) ?? []), ch]);
    }
    letters = new Map([...groups].map(([k, v]) => [k, "[" + v.join("") + "]"]));
  }
  return letters.get(base);
}
