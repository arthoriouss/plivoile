import { expect, it } from "vitest";
import { verifyCopy, word } from "../documents";
import { detect, locate, makeEntry, transform } from "../engine";
import { recheck } from "../recheck";

// Independently authored evaluation cases. Gold is never passed to detection,
// the simulated reviewer, or the export checks. Each marked value occurs once.
type Scenario = {
  text: string;
  gold: string[];
  protect?: string[];
  visible?: string[];
  outcome?: "cancel" | "corrupt";
};
const scenarios: Scenario[] = [
  {
    text: "Contact : gestion@brindille.invalid",
    gold: ["gestion@brindille.invalid"],
  },
  {
    text: "Réunion du groupe zéphyrol. Contact : bureau@brume.invalid",
    gold: ["zéphyrol", "bureau@brume.invalid"],
  },
  {
    text: "Séance du groupe nébulis.",
    gold: ["nébulis"],
    protect: ["nébulis"],
  },
  {
    text: "Contact : accueil@aubeline.invalid",
    gold: ["accueil@aubeline.invalid"],
    visible: ["accueil@aubeline.invalid"],
  },
  { text: "La séance est levée.", gold: [] },
  { text: "Clôture du trimestre.", gold: [], protect: ["trimestre"] },
  {
    text: "Contact : secretariat@cerfine.invalid",
    gold: ["secretariat@cerfine.invalid"],
    outcome: "cancel",
  },
  {
    text: "Contact : liaison@ondelle.invalid",
    gold: ["liaison@ondelle.invalid"],
    outcome: "corrupt",
  },
];

function stage() {
  return {
    cases: 0,
    positive: 0,
    complete: 0,
    expected: 0,
    missed: 0,
    intentional: 0,
    falsePositives: 0,
    decisions: 0,
  };
}

function score(
  t: ReturnType<typeof stage>,
  c: Scenario,
  text: string,
  visible: string[],
  falsePositives: number,
  decisions: number,
) {
  t.cases++;
  t.falsePositives += falsePositives;
  t.decisions += decisions;
  if (!c.gold.length) return;
  t.positive++;
  t.expected += c.gold.length;
  const left = c.gold.filter((value) => text.includes(value));
  if (!left.length) t.complete++;
  for (const value of left) {
    if (visible.includes(value)) t.intentional++;
    else t.missed++;
  }
}

async function run(format: "txt" | "docx") {
  const detection = stage(),
    review = stage(),
    readback = stage();
  let blocked = 0,
    cancelled = 0;
  for (const c of scenarios) {
    for (const value of c.gold) expect(c.text.split(value).length).toBe(2);
    const hits = detect(c.text);
    const visible = c.visible ?? [];
    const protect = c.protect ?? [];
    const entries = [
      ...hits.filter((e) => !visible.includes(e.value)),
      ...protect.map((value) => makeEntry(value)),
    ];
    const automatic = locate(c.text, hits);
    const reviewed = locate(c.text, entries);
    // Exact residual checks are valid only for these indivisible annotations.
    // Fail on partial masking instead of crediting a broken substring as covered.
    for (const span of [...automatic, ...reviewed]) {
      for (const value of c.gold) {
        const a = c.text.indexOf(value),
          b = a + value.length;
        if (span.start < b && span.end > a)
          expect(span.start <= a && span.end >= b).toBe(true);
      }
    }
    const unnecessary = (spans: typeof reviewed) =>
      spans.filter(
        (s) =>
          !c.gold.some((v) => {
            const a = c.text.indexOf(v);
            return s.start < a + v.length && s.end > a;
          }),
      ).length;
    score(
      detection,
      c,
      transform(c.text, automatic),
      [],
      unnecessary(automatic),
      0,
    );
    const preview = transform(c.text, reviewed);
    const decisions = visible.length + protect.length;
    score(review, c, preview, visible, unnecessary(reviewed), decisions);
    if (c.outcome === "cancel") {
      cancelled++;
      continue;
    }
    const serialized = c.outcome === "corrupt" ? c.text : preview;
    const blob =
      format === "txt"
        ? new Blob([serialized])
        : word([[{ text: serialized }]]);
    const verified = verifyCopy(blob, format, preview, entries);
    if (c.outcome === "corrupt") {
      await expect(verified).rejects.toThrow(/diffère|subsiste/);
      blocked++;
      continue;
    }
    const copy = await verified;
    const check = recheck(copy, [...entries.map((e) => e.value), ...visible]);
    if (check.blocking.length) {
      blocked++;
      continue;
    }
    // Scripted reviewer leaves any advisory findings visible.
    score(
      readback,
      c,
      copy.text,
      visible,
      unnecessary(reviewed),
      decisions + check.review.length,
    );
  }
  return { detection, review, readback, blocked, cancelled };
}

it.each(["txt", "docx"] as const)(
  "tracks privacy through serialized %s readback",
  async (format) => {
    const result = await run(format);
    if (process.env.PLIVOILE_BENCH) console.log(format, "rules", result);
    expect(result.detection).toMatchObject({
      cases: 8,
      positive: 6,
      expected: 7,
      missed: 2,
      complete: 4,
    });
    expect(result.review).toMatchObject({
      missed: 1,
      intentional: 1,
      falsePositives: 1,
      decisions: 3,
    });
    expect(result).toMatchObject({
      blocked: 1,
      cancelled: 1,
      readback: {
        cases: 6,
        positive: 4,
        expected: 5,
        complete: 2,
        missed: 1,
        intentional: 1,
        falsePositives: 1,
      },
    });
  },
);
