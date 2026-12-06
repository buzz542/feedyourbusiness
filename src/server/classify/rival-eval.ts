import type { Classifier, ClassifyItem, Label, RivalIntent } from "@/server/pipeline/collect-step";

/**
 * The seeded test set for competitor switch alerts (the founder's brief, 6 Dec 2026): 32 invented
 * posts about an invented rival, "Ledgerly", each labeled by hand with the intent a reader would
 * pick, 8 per intent. `scoreRivalIntents` measures a classifier against it. The standard below is
 * the proposed one, for the founder to confirm. CI checks the set and the scoring with fake
 * models; `npm run eval:classifier` with EVAL_LIVE=1 measures the real model by hand (never in CI).
 *
 * Every text is invented: no real post, person, handle or product.
 */

export type SeedRow = { id: string; excerpt: string; intent: RivalIntent };

const s = (id: string, intent: RivalIntent, excerpt: string): SeedRow => ({ id, excerpt, intent });

export const RIVAL_SEED: readonly SeedRow[] = [
  // switching: leaving, cancelling or replacing it
  s(
    "sw1",
    "switching",
    "We are cancelling Ledgerly at the end of the month. What should a team of four move to?",
  ),
  s(
    "sw2",
    "switching",
    "Done with Ledgerly after the third outage this quarter. Looking for something that just works.",
  ),
  s(
    "sw3",
    "switching",
    "Anyone migrated off Ledgerly recently? Our renewal is next week and I do not want to renew.",
  ),
  s(
    "sw4",
    "switching",
    "Ledgerly doubled our price again. I am exporting everything tonight and moving.",
  ),
  s(
    "sw5",
    "switching",
    "Ledgerly support ghosted me for a week, so I am replacing it before the trial of anything else runs out.",
  ),
  s(
    "sw6",
    "switching",
    "Time to drop Ledgerly. Which invoicing tool did you move to and was the import painless?",
  ),
  s(
    "sw7",
    "switching",
    "Switched our whole studio away from Ledgerly yesterday. Happy to share what we picked.",
  ),
  s(
    "sw8",
    "switching",
    "I have had it with Ledgerly's reminders. Moving to anything else this weekend.",
  ),
  // alternative: asking for or comparing alternatives, not leaving yet
  s("al1", "alternative", "What is a cheaper alternative to Ledgerly for a solo consultant?"),
  s("al2", "alternative", "Is there anything like Ledgerly that also handles expenses?"),
  s(
    "al3",
    "alternative",
    "Comparing Ledgerly with two other invoicing apps for a client. What are the real differences?",
  ),
  s(
    "al4",
    "alternative",
    "Looking for a Ledgerly alternative with a better mobile app. Not leaving yet, just curious.",
  ),
  s("al5", "alternative", "Does any competitor of Ledgerly let you white-label the invoices?"),
  s("al6", "alternative", "Besides Ledgerly, what else do freelancers use for recurring invoices?"),
  s(
    "al7",
    "alternative",
    "Thinking about whether to look at options beyond Ledgerly. What is out there?",
  ),
  s(
    "al8",
    "alternative",
    "Ledgerly or something open source? Trying to see the field before I decide anything.",
  ),
  // complaint: unhappy, not leaving, not asking for another
  s(
    "co1",
    "complaint",
    "Ledgerly's CSV export has been broken for a week and nobody has answered.",
  ),
  s(
    "co2",
    "complaint",
    "Why does Ledgerly take ten seconds to open an invoice? It used to be instant.",
  ),
  s("co3", "complaint", "Ledgerly sent my client the same reminder three times. Embarrassing."),
  s(
    "co4",
    "complaint",
    "The new Ledgerly settings page is a maze. Took me twenty minutes to change a logo.",
  ),
  s("co5", "complaint", "Ledgerly still has no dark mode in 2026. Come on."),
  s("co6", "complaint", "Support at Ledgerly took five days to answer a billing question."),
  s(
    "co7",
    "complaint",
    "Ledgerly's tax summary is wrong again this quarter. Third time I have had to fix it by hand.",
  ),
  s(
    "co8",
    "complaint",
    "Anyone else getting a sync error in Ledgerly since the update? Losing patience.",
  ),
  // neutral: mentioned in passing, praised, asked about
  s("ne1", "neutral", "We use Ledgerly for invoices and it does the job. Nothing to add."),
  s("ne2", "neutral", "How do I connect Ledgerly to my calendar? The docs are not clear."),
  s("ne3", "neutral", "Ledgerly just added recurring invoices and it works nicely."),
  s(
    "ne4",
    "neutral",
    "I wrote up how we run billing with Ledgerly, a spreadsheet and a Friday habit.",
  ),
  s(
    "ne5",
    "neutral",
    "If Ledgerly ever raised prices I would probably look around, but it is fine for now.",
  ),
  s(
    "ne6",
    "neutral",
    "Ledgerly founders did a good AMA today. Nice to see them answer hard questions.",
  ),
  s("ne7", "neutral", "Is Ledgerly available in Canada? Asking for a friend who wants to try it."),
  s("ne8", "neutral", "Our accountant prefers Ledgerly exports to the others. Cleaner columns."),
];

export interface RivalScore {
  posts: number;
  /** Share of posts given the intent the founder's labels expect. */
  accuracy: number;
  /** Among posts called switching, the share that really are. */
  switchingPrecision: number | null;
  /** Among real switching posts, the share called switching. */
  switchingRecall: number | null;
  /** Posts the classifier did not label as a rival mention at all. */
  missed: number;
}

/** The proposed standard, for the founder to confirm (see docs/PLAN.md D8 note on Feature 2). */
export const RIVAL_STANDARD = { accuracy: 0.85, switchingPrecision: 0.9, switchingRecall: 0.8 };

export function scoreRivalIntents(rows: readonly SeedRow[], labels: readonly Label[]): RivalScore {
  const byId = new Map(labels.map((l) => [l.id, l]));
  let right = 0;
  let calledSwitching = 0;
  let calledRight = 0;
  let realSwitching = 0;
  let missed = 0;
  for (const row of rows) {
    const intent = byId.get(row.id)?.rival?.intent ?? null;
    if (!intent) missed++;
    if (intent === row.intent) right++;
    if (intent === "switching") {
      calledSwitching++;
      if (row.intent === "switching") calledRight++;
    }
    if (row.intent === "switching") realSwitching++;
  }
  const ratio = (a: number, b: number) => (b === 0 ? null : a / b);
  return {
    posts: rows.length,
    accuracy: right / rows.length,
    switchingPrecision: ratio(calledRight, calledSwitching),
    switchingRecall: ratio(calledRight, realSwitching),
    missed,
  };
}

export function meetsStandard(score: RivalScore, standard = RIVAL_STANDARD): boolean {
  return (
    score.accuracy >= standard.accuracy &&
    (score.switchingPrecision ?? 0) >= standard.switchingPrecision &&
    (score.switchingRecall ?? 0) >= standard.switchingRecall
  );
}

/** Classify the seed in batches of 20 and score it. */
export async function runRivalEval(args: {
  classifier: Classifier;
  productId: string;
  rows?: readonly SeedRow[];
}): Promise<RivalScore> {
  const rows = args.rows ?? RIVAL_SEED;
  const labels: Label[] = [];
  for (let i = 0; i < rows.length; i += 20) {
    const batch: ClassifyItem[] = rows
      .slice(i, i + 20)
      .map((r) => ({ id: r.id, source: "reddit", community: "r/freelance", excerpt: r.excerpt }));
    labels.push(...(await args.classifier.classify(args.productId, batch)));
  }
  return scoreRivalIntents(rows, labels);
}

export const formatRivalScore = (r: RivalScore): string =>
  [
    `Rival intent, ${r.posts} seeded posts`,
    `Accuracy ${r.accuracy.toFixed(2)} (standard ${RIVAL_STANDARD.accuracy})`,
    `Switching precision ${r.switchingPrecision?.toFixed(2) ?? "n/a"} (standard ${RIVAL_STANDARD.switchingPrecision})`,
    `Switching recall ${r.switchingRecall?.toFixed(2) ?? "n/a"} (standard ${RIVAL_STANDARD.switchingRecall})`,
    `Not labeled as a rival mention: ${r.missed}`,
  ].join("\n");
