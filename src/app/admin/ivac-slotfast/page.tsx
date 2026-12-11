import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireAdminUser } from "@/lib/supabase/guard";
import {
  fetchIvacAdminDashboard,
  getActiveIvacProvider,
} from "@/lib/ivac/service";
import {
  computeAdminKpis,
  DEFAULT_APP_CONFIG,
  type IvacAdminDashboardData,
} from "@/lib/ivac/types";
import IvacAdminClient from "@/components/admin/IvacAdminClient";

export const metadata = {
  title: "IVAC SlotFast | Super Admin",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function IvacSlotFastAdminPage() {
  const user = await requireAdminUser();
  const supabase = await createSupabaseServerClient();

  let initialData: IvacAdminDashboardData;
  let initialError: string | null = null;

  try {
    initialData = await fetchIvacAdminDashboard(supabase);
  } catch (err: unknown) {
    const providerInfo = getActiveIvacProvider();
    initialError =
      err instanceof Error
        ? err.message
        : "Failed to load IVAC SlotFast Super Admin data.";
    initialData = {
      provider: providerInfo.provider,
      providerLabel: providerInfo.label,
      projectId: providerInfo.projectId,
      users: [],
      packages: [],
      requests: [],
      appConfig: { ...DEFAULT_APP_CONFIG },
      kpis: computeAdminKpis([], []),
      serverTimeMs: 0,
    };
  }

  return (
    <IvacAdminClient
      adminEmail={user.email ?? ""}
      initialData={initialData}
      initialError={initialError}
    />
  );
}
