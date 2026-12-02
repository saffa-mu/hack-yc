// Memory: the calibration file. Every backtest and every real A/B result is written here,
// and every new decision is corrected by what is stored here.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CalibrationMemory, CaseCalibration, FeedbackEntry, MemorySummary } from "@/harness/types";
import { holdoutChecks } from "./calibration";

const SEED = path.join(process.cwd(), "data", "memory", "calibration.json");
// Serverless deployments can only write under /tmp; they start from the committed seed.
const LIVE = process.env.VERCEL ? "/tmp/clarion/calibration.json" : SEED;

const empty = (): CalibrationMemory => ({ version: 1, cases: [], feedback: [] });

export async function readMemory(): Promise<CalibrationMemory> {
  for (const file of [LIVE, SEED]) {
    try {
      // data/ is bundled explicitly via outputFileTracingIncludes in next.config.ts.
      return JSON.parse(await readFile(/*turbopackIgnore: true*/ file, "utf8")) as CalibrationMemory;
    } catch {
      /* fall through */
    }
  }
  return empty();
}

async function writeMemory(memory: CalibrationMemory) {
  await mkdir(path.dirname(LIVE), { recursive: true });
  await writeFile(LIVE, JSON.stringify(memory, null, 2));
}

export async function recordCase(calibration: CaseCalibration): Promise<CalibrationMemory> {
  const memory = await readMemory();
  memory.cases = [...memory.cases.filter((c) => c.caseId !== calibration.caseId), calibration];
  await writeMemory(memory);
  return memory;
}

export async function recordFeedback(entry: FeedbackEntry): Promise<CalibrationMemory> {
  const memory = await readMemory();
  memory.feedback = [...memory.feedback, entry];
  await writeMemory(memory);
  return memory;
}

export function summarize(memory: CalibrationMemory): MemorySummary {
  return {
    path: process.env.VERCEL ? LIVE : "data/memory/calibration.json",
    cases: memory.cases.map((c) => ({ caseId: c.caseId, product: c.product, tvd: c.overall.tvd, nActual: c.overall.nActual })),
    feedbackCount: memory.feedback.length,
    holdout: holdoutChecks(memory),
  };
}
