// Tool: collect evidence. Loads the cached public comments for a backtest case
// (fetched once by scripts/fetch-hn.mjs) and picks the most informative ones.
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { CaseFile, EvidenceComment } from "@/harness/types";

export const CASES = [
  { id: "heroku-free-tier", label: "Heroku ends its free plan", date: "25 Aug 2022", brands: ["Heroku", "Salesforce"] },
  { id: "docker-free-team", label: "Docker ends free Team orgs", date: "14 Mar 2023", brands: ["Docker Hub", "DockerHub", "Docker"] },
] as const;
export type CaseId = (typeof CASES)[number]["id"];

export async function loadCase(caseId: CaseId): Promise<CaseFile> {
  const file = path.join(process.cwd(), "data", "cases", `${caseId}.json`);
  return JSON.parse(await readFile(file, "utf8")) as CaseFile;
}

const SIGNAL = /\b(pay|paid|price|pricing|cost|free|tier|plan|month|cheap|expensive|migrat\w*|switch\w*|alternative|cancel|leave|left|budget|invoice|team|company|side project|hobby)\b/gi;

/** Keep the comments that say the most about money and switching, capped for the context window. */
export function selectEvidence(comments: EvidenceComment[], max: number, maxChars = 650): EvidenceComment[] {
  return comments
    .map((c) => ({ c, score: (c.text.match(SIGNAL)?.length ?? 0) + Math.min(c.text.length, 900) / 300 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map(({ c }) => ({ ...c, text: c.text.slice(0, maxChars) }))
    .sort((a, b) => a.createdAtUnix - b.createdAtUnix);
}
