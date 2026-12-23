import { published } from "@/lib/published";

const FILES = /^(executive|years\/\d{4}|deputies\/\d{1,9})\.json$/;

/** The details that the dashboard loads when a reader opens a year, a deputy or the federal government. */
export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/");
  if (!FILES.test(path)) return Response.json({ error: "not found" }, { status: 404 });
  try {
    const content = await published(path);
    if (!content) return Response.json({ error: "not found" }, { status: 404 });
    return new Response(content, {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400, stale-if-error=604800",
      },
    });
  } catch (error) {
    console.error(`data: ${path} failed:`, error);
    return Response.json({ error: "data" }, { status: 503 });
  }
}
