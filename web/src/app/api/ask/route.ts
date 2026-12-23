import { z } from "zod";
import { connection } from "next/server";
import { ask, AskError, outage } from "@/lib/agent";
import { ready } from "@/lib/agent/ready";
import { recognise } from "@/lib/questions";

export const maxDuration = 60;

const language = z.enum(["pt", "en"]);
const body = z.object({
  question: z.string().trim().min(3).max(400),
  history: z.array(z.object({ question: z.string().max(400), answer: z.string().max(20_000).transform((text) => text.slice(0, 1500)), lang: language.optional() })).max(3).default([]),
  /** The language of the page, for questions whose words do not tell. */
  lang: language.default("pt"),
  /** The evaluation sends false, to test the AI on questions that have a ready answer too. */
  ready: z.boolean().default(true),
});

// Per server instance, so only a first barrier against one visitor using up the daily quota.
const WINDOW = 10 * 60_000;
const LIMIT = 12;
const visits = new Map<string, number[]>();

function tooMany(visitor: string): boolean {
  const now = Date.now();
  const recent = (visits.get(visitor) ?? []).filter((time) => now - time < WINDOW);
  if (visits.size > 5000) visits.clear();
  // Refused requests do not count, or retrying would never end the wait.
  if (recent.length >= LIMIT) return true;
  visits.set(visitor, [...recent, now]);
  return false;
}

/** Whether the AI can answer, so that the page can say it before someone writes a question. */
export async function GET() {
  await connection();
  return Response.json({ outage: outage() });
}

export async function POST(request: Request) {
  const input = body.safeParse(await request.json().catch(() => null));
  if (!input.success) return Response.json({ error: "invalid" }, { status: 400 });
  const { question, history } = input.data;
  const known = input.data.ready ? recognise(question) : undefined;
  if (known) {
    try {
      return Response.json(await ready(known.id, known.lang));
    } catch (error) {
      console.error("ask: ready answer failed:", error);
      return Response.json({ error: "data" }, { status: 503 });
    }
  }
  // Ready answers cost no quota, so only questions for the AI count towards the visitor's limit.
  const out = outage();
  if (out) return Response.json({ error: out }, { status: 503 });
  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  if (process.env.NODE_ENV === "production" && tooMany(visitor)) return Response.json({ error: "busy" }, { status: 429 });
  try {
    return Response.json(await ask(question, history, { signal: request.signal, page: input.data.lang }));
  } catch (error) {
    return Response.json({ error: error instanceof AskError ? error.outage : "failed" }, { status: 503 });
  }
}
