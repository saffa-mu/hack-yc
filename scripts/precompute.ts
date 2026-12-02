// Warms the model cache and calibration memory so the deployed demo can replay real runs
// without spending quota. Run with the key injected by the secret broker:
//   node ~/.claude/secret-broker/secret.mjs exec --with global/GEMINI_API_KEY=GEMINI_API_KEY -- npm run precompute
import { mkdir, writeFile } from "node:fs/promises";
import { runBiasProbe } from "@/harness/evals/biasProbe";
import { runHarness } from "@/harness/loop/pipeline";
import { PRESETS } from "@/harness/presets";
import type { CaseId } from "@/harness/tools/evidence";

// Args: "bias" runs just the probe; "<caseId>:<presetId>" runs those jobs in order; none runs everything.
const args = process.argv.slice(2);
const only = args[0];

async function drain(caseId: CaseId, presetId: string) {
  const preset = PRESETS.find((p) => p.id === presetId)!;
  const t0 = Date.now();
  for await (const e of runHarness({ caseId, decision: preset.decision })) {
    if (e.type === "trace") console.log(`  ${e.call.cache === "hit" ? "cache" : e.call.model} | ${e.call.label} | ${e.call.ms}ms ${e.call.attempts.map((a) => `${a.model}:${a.outcome}`).join(",")}`);
    if (e.type === "stage" && e.status === "done") console.log(`[${caseId}/${presetId}] ${e.stage}: ${e.summary ?? ""}`);
    if (e.type === "crowd") console.log(`  crowd: ${e.personas.length}/${e.requested} kept, rejections: ${e.rejections.map((r) => r.rule).join(",")}`);
    if (e.type === "error") console.log(`ERROR ${e.message}`);
  }
  console.log(`[${caseId}/${presetId}] finished in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}

if (only?.includes(":")) {
  for (const job of args) {
    const [caseId, presetId] = job.split(":");
    await drain(caseId as CaseId, presetId);
  }
} else if (only !== "bias") {
  // First pass writes both backtests to memory; the second replays every preset against the final memory.
  await drain("heroku-free-tier", "kill-free-tier");
  await drain("docker-free-team", "kill-free-tier");
  for (const caseId of ["heroku-free-tier", "docker-free-team"] as const) {
    for (const p of PRESETS) await drain(caseId, p.id);
  }
}

if (!only?.includes(":")) {
  const probe = await runBiasProbe("heroku-free-tier");
  await mkdir("data/evals", { recursive: true });
  await writeFile("data/evals/bias-probe.json", JSON.stringify(probe, null, 2));
  console.log(`Bias probe: max shift ${(probe.maxShift * 100).toFixed(1)} pts, ${probe.passed ? "PASSED" : "FAILED"}`);
}
