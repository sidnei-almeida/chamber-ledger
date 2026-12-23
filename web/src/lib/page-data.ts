import { cacheLife } from "next/cache";
import type { Overview } from "./data";
import { readOverview } from "./published";

/** The pages ask the database again every hour. If it does not answer, they keep what they have. */
export async function pageOverview(): Promise<Overview> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 3600, expire: 30 * 86_400 });
  return readOverview();
}
