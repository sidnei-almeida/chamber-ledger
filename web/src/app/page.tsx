import { Dashboard } from "@/components/Dashboard";
import { pageOverview } from "@/lib/page-data";

export default async function Page() {
  return <Dashboard data={await pageOverview()} />;
}
