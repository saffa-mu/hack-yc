// The model adapter: one typed entry point to Gemini with
// a fallback chain, retry/backoff, schema validation with repair, and a disk cache.
// Everything that makes it reliable lives here so the harness can treat the model as a tool.
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { CallTrace } from "@/harness/types";

export type Tier = "reason" | "bulk";

/** Reasoning steps use Flash; repetitive labelling uses Flash Lite (separate, larger quota). */
const CHAINS: Record<Tier, string[]> = {
  // 3.8 and 3.6 Flash were returning "high demand" most of the build day; the preview answered reliably.
  reason: ["gemini-3-flash-preview", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
  bulk: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3-flash-preview"],
};

const SEED_CACHE = path.join(process.cwd(), "data", "cache", "llm");
// Serverless file systems are read-only outside /tmp; committed cache entries stay readable.
const WRITE_CACHE = process.env.VERCEL ? "/tmp/clarion/llm" : SEED_CACHE;
// Vercel stops a function at 300 s, so a slow model must give way to the next one in the chain well before that.
const ATTEMPT_TIMEOUT_MS = process.env.VERCEL ? 80_000 : 240_000;

interface CacheEntry {
  model: string;
  ms: number;
  createdAt: string;
  output: unknown;
}

export class NoModelKeyError extends Error {
  constructor() {
    super("No GEMINI_API_KEY is configured, and this exact request is not in the cache.");
  }
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Gemini accepts a subset of JSON Schema; Zod still enforces the full constraints locally. */
const UNSUPPORTED = new Set(["$schema", "minimum", "maximum", "minItems", "maxItems"]);
function sanitize(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(sanitize);
  if (node && typeof node === "object") {
    return Object.fromEntries(Object.entries(node).filter(([k]) => !UNSUPPORTED.has(k)).map(([k, v]) => [k, sanitize(v)]));
  }
  return node;
}

function jsonSchemaFor(schema: z.ZodType): Record<string, unknown> {
  return sanitize(z.toJSONSchema(schema)) as Record<string, unknown>;
}

async function readCache(key: string): Promise<CacheEntry | null> {
  for (const dir of [WRITE_CACHE, SEED_CACHE]) {
    try {
      return JSON.parse(await readFile(path.join(dir, `${key}.json`), "utf8")) as CacheEntry;
    } catch {
      /* not cached in this directory */
    }
  }
  return null;
}

async function writeCache(key: string, entry: CacheEntry) {
  await mkdir(WRITE_CACHE, { recursive: true });
  await writeFile(path.join(WRITE_CACHE, `${key}.json`), JSON.stringify(entry, null, 1));
}

async function generate(model: string, system: string, prompt: string, schema: Record<string, unknown>, temperature: number) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new NoModelKeyError();
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature, responseMimeType: "application/json", responseJsonSchema: schema },
    }),
    signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
  });
  // Keep enough of the body to see the quota id (…PerDay… vs …PerMinute…) further down.
  if (!res.ok) throw new HttpError(res.status, (await res.text()).slice(0, 3000));
  const json = (await res.json()) as {
    candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  };
  const candidate = json.candidates?.[0];
  const text = candidate?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
  if (!text) throw new HttpError(502, `Empty response (${candidate?.finishReason ?? "no candidate"})`);
  return text;
}

const isDailyQuota = (e: HttpError) => e.status === 429 && /PerDay|per day/i.test(e.message);
const isTransient = (e: HttpError) => [429, 500, 502, 503, 504].includes(e.status);

export interface ModelCall<T> {
  label: string;
  tier: Tier;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  temperature?: number;
}

export async function callModel<T>(call: ModelCall<T>): Promise<{ data: T; trace: CallTrace }> {
  const { label, tier, system, prompt, schema, temperature = 0.4 } = call;
  const jsonSchema = jsonSchemaFor(schema);
  const key = createHash("sha256").update(JSON.stringify({ tier, system, prompt, jsonSchema, temperature })).digest("hex").slice(0, 32);
  const started = Date.now();
  const trace: CallTrace = { id: randomUUID(), label, tier, model: null, cache: "miss", ms: 0, attempts: [] };

  const cached = await readCache(key);
  if (cached) {
    const parsed = schema.safeParse(cached.output);
    if (parsed.success) {
      return { data: parsed.data, trace: { ...trace, model: cached.model, cache: "hit", ms: Date.now() - started, originalMs: cached.ms } };
    }
  }

  let repairNote = "";
  for (const model of CHAINS[tier]) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const t0 = Date.now();
      try {
        const raw = await generate(model, system, prompt + repairNote, jsonSchema, temperature);
        const parsed = schema.safeParse(JSON.parse(raw));
        if (!parsed.success) {
          // Guardrail: schema check failed — loop once more with the validator's complaint attached.
          repairNote = `\n\nYour previous reply failed validation:\n${z.prettifyError(parsed.error).slice(0, 600)}\nReturn JSON that matches the schema exactly.`;
          trace.attempts.push({ model, outcome: "schema-retry", ms: Date.now() - t0 });
          continue;
        }
        const ms = Date.now() - started;
        trace.attempts.push({ model, outcome: "ok", ms: Date.now() - t0 });
        await writeCache(key, { model, ms, createdAt: new Date().toISOString(), output: parsed.data });
        return { data: parsed.data, trace: { ...trace, model, ms } };
      } catch (e) {
        if (e instanceof NoModelKeyError) throw e;
        if (e instanceof SyntaxError) {
          repairNote = "\n\nYour previous reply was not valid JSON. Return only JSON matching the schema.";
          trace.attempts.push({ model, outcome: "invalid-json", ms: Date.now() - t0 });
          continue;
        }
        if (e instanceof HttpError) {
          const detail = e.status === 400 ? `: ${e.message.match(/"message":\s*"([^"]{0,140})/)?.[1] ?? ""}` : "";
          trace.attempts.push({ model, outcome: `http-${e.status}${detail}`, ms: Date.now() - t0 });
          // Daily quota, bad request or a busy model on its second try: move down the chain.
          if (isDailyQuota(e) || !isTransient(e) || (e.status === 503 && attempt >= 2)) break;
          await sleep(1500 * attempt * attempt);
          continue;
        }
        trace.attempts.push({ model, outcome: e instanceof Error ? e.name : "error", ms: Date.now() - t0 });
        break;
      }
    }
  }
  throw new Error(`${label}: every model in the ${tier} chain failed (${trace.attempts.map((a) => `${a.model}:${a.outcome}`).join(", ")})`);
}
