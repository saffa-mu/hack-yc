import { readFile } from "node:fs/promises";
import path from "node:path";
import { Lab } from "@/components/Lab";
import type { BiasProbeResult } from "@/harness/evals/biasProbe";
import { readMemory, summarize } from "@/harness/memory/store";

export const dynamic = "force-dynamic";

async function readBiasProbe(): Promise<BiasProbeResult | null> {
  try {
    return JSON.parse(await readFile(path.join(process.cwd(), "data", "evals", "bias-probe.json"), "utf8")) as BiasProbeResult;
  } catch {
    return null;
  }
}

export default async function Page() {
  const [memory, biasProbe] = await Promise.all([readMemory().then(summarize), readBiasProbe()]);
  return <Lab initialMemory={memory} biasProbe={biasProbe} />;
}
