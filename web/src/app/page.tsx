import overview from "../../public/data/overview.json";
import { Dashboard } from "@/components/Dashboard";
import type { Overview } from "@/lib/data";

export default function Page() {
  return <Dashboard data={overview as unknown as Overview} />;
}
