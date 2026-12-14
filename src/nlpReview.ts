export type Candidate = {
  start: number;
  end: number;
  kind: string;
  sources: string[];
};

const kinds = new Set(
  "PER ORG LOC ADR DOB EMP NIR REF EMAIL TEL IBAN TVA SIREN SIRET".split(" "),
);
const sources = new Set([
  "fr-rules",
  "presidio-business-fr",
  "gliner-multi-v21",
]);

export function reviewCandidates(text: string, response: unknown): Candidate[] {
  const fail = () => {
    throw Error("Réponse du moteur NLP invalide.");
  };
  if (!response || typeof response !== "object") return fail();
  const result = response as Record<string, unknown>;
  if (
    Object.keys(result).length !== 3 ||
    result.protocol_version !== 1 ||
    result.offset_encoding !== "utf16" ||
    !Array.isArray(result.detections) ||
    result.detections.length > 10000
  )
    return fail();
  const boundaries = new Set([0]);
  let cursor = 0;
  for (const char of text) {
    cursor += char.length;
    boundaries.add(cursor);
  }
  const bySpan = new Map<string, Candidate>();
  for (const hit of result.detections) {
    if (
      !hit ||
      typeof hit !== "object" ||
      Object.keys(hit).length !== 5 ||
      !Number.isInteger(hit.start) ||
      !Number.isInteger(hit.end) ||
      !boundaries.has(hit.start) ||
      !boundaries.has(hit.end) ||
      hit.start >= hit.end ||
      !kinds.has(hit.kind) ||
      !sources.has(hit.detector) ||
      (hit.confidence !== null &&
        (typeof hit.confidence !== "number" ||
          !Number.isFinite(hit.confidence) ||
          hit.confidence < 0 ||
          hit.confidence > 1))
    )
      return fail();
    const key = [hit.start, hit.end, hit.kind].join(":");
    const previous = bySpan.get(key);
    if (previous) {
      if (!previous.sources.includes(hit.detector))
        previous.sources.push(hit.detector);
    } else {
      bySpan.set(key, {
        start: hit.start,
        end: hit.end,
        kind: hit.kind,
        sources: [hit.detector],
      });
    }
  }
  return [...bySpan.values()].sort(
    (a, b) => a.start - b.start || b.end - a.end,
  );
}
