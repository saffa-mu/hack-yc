// One-off evidence fetch. Pulls public Hacker News comments (Algolia API, no key)
// written before and after a real price change, strips usernames and HTML,
// and writes data/cases/<id>.json. The app never fetches live during a demo.
import { mkdir, writeFile } from "node:fs/promises";

const DAY = 86_400;

const CASES = [
  {
    id: "heroku-free-tier",
    product: "Heroku",
    change: "Heroku removes its free plan (free dynos, Postgres and Redis). Cheapest paid tier becomes $5–7/month.",
    anonymizedChange:
      "A popular cloud app-hosting platform announces it will remove its free plan in about 2.5 months. Free apps and free databases will be shut down; the cheapest paid plan will cost roughly $5–7 per month.",
    announcedAt: "2022-08-25",
    queries: ["heroku free", "heroku pricing", "heroku dyno"],
  },
  {
    id: "docker-free-team",
    product: "Docker",
    change: "Docker sunsets the free Team plan for organisations; orgs must pay or lose access to their images.",
    anonymizedChange:
      "A widely used developer container platform announces that free organisation accounts will be shut down in 30 days. Organisations must move to a paid team plan (about $9–15 per user per month) or their shared images may be deleted.",
    announcedAt: "2023-03-14",
    queries: ["docker free team", "docker hub free", "docker pricing"],
  },
];

const decode = (html) =>
  html
    .replace(/<p>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&#x2F;/g, "/")
    .replace(/&amp;/g, "&")
    .replace(/\s+\n/g, "\n")
    .trim();

async function search(query, from, to) {
  const url =
    "https://hn.algolia.com/api/v1/search_by_date?" +
    new URLSearchParams({
      query,
      tags: "comment",
      hitsPerPage: "1000",
      numericFilters: `created_at_i>${from},created_at_i<${to}`,
    });
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HN ${res.status} for ${query}`);
  const json = await res.json();
  return json.hits;
}

async function collect(queries, from, to) {
  const seen = new Map();
  for (const q of queries) {
    for (const hit of await search(q, from, to)) {
      const text = decode(hit.comment_text ?? "");
      if (text.length < 80 || seen.has(hit.objectID)) continue;
      seen.set(hit.objectID, {
        id: `hn-${hit.objectID}`,
        createdAt: new Date(hit.created_at_i * 1000).toISOString(),
        createdAtUnix: hit.created_at_i,
        story: hit.story_title ?? null,
        url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
        text: text.slice(0, 1200),
      });
    }
  }
  return [...seen.values()].sort((a, b) => a.createdAtUnix - b.createdAtUnix);
}

await mkdir("data/cases", { recursive: true });
for (const c of CASES) {
  const t = Math.floor(Date.parse(`${c.announcedAt}T00:00:00Z`) / 1000);
  const before = await collect(c.queries, t - 365 * DAY, t);
  const after = await collect(c.queries, t, t + 60 * DAY);
  const { queries, ...meta } = c;
  const out = { ...meta, announcedAtUnix: t, source: "Hacker News via hn.algolia.com", queries, fetchedAt: new Date().toISOString(), before, after };
  await writeFile(`data/cases/${c.id}.json`, JSON.stringify(out, null, 2));
  console.log(`${c.id}: ${before.length} before, ${after.length} after`);
}
