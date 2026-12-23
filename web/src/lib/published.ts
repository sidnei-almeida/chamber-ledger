import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";
import type { Overview } from "./data";

/** A file written by `pipeline.export`: from the database, or from the local copy when there is none. */
export async function published(path: string): Promise<string | null> {
  if (!process.env.NEON_URL) {
    return readFile(join(/* turbopackIgnore: true */ process.cwd(), "..", "data", "site", path), "utf8").catch(() => null);
  }
  const rows = await neon(process.env.NEON_URL)`select content from site_files where path = ${path}`;
  return rows.length ? (rows[0].content as string) : null;
}

export async function readOverview(): Promise<Overview> {
  const content = await published("overview.json");
  if (!content) throw new Error("No published data: run pipeline.export and pipeline.load");
  return JSON.parse(content) as Overview;
}

const KEPT = 10 * 60_000;
let kept: { at: number; overview: Promise<Overview> } | undefined;

/** For the question agent. Kept in memory, because one question reads it several times. */
export function currentOverview(): Promise<Overview> {
  if (kept && Date.now() - kept.at < KEPT) return kept.overview;
  const before = kept?.overview;
  // Without an answer from the database, the last data is better than none.
  const overview = readOverview().catch((error) => { if (before) return before; throw error; });
  const mine = (kept = { at: Date.now(), overview });
  overview.catch(() => { if (kept === mine) kept = undefined; });
  return overview;
}
