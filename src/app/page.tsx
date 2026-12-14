
import CmsDashboard from "@/components/cms/cms-dashboard";
import { requireCmsUser } from "@/lib/firebase/session";

export default async function Home() {
  const user = await requireCmsUser();

  return <CmsDashboard user={user} />;
}
