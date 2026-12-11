import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireAdminUser } from "@/lib/supabase/guard";
import {
  fetchIvacDashboard,
  getActiveIvacProvider,
} from "@/lib/ivac/service";
import {
  computeIvacStats,
  DEFAULT_IVAC_CONFIG,
  type IvacDashboardPayload,
} from "@/lib/ivac/types";
import IvacAdminClient from "@/components/admin/IvacAdminClient";

export const metadata = {
  title: "IVAC SlotFast | Admin",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function IvacSlotFastAdminPage() {
  const user = await requireAdminUser();
  const supabase = await createSupabaseServerClient();

  let initialData: IvacDashboardPayload;
  let initialError: string | null = null;

  try {
    initialData = await fetchIvacDashboard(supabase);
  } catch (err: unknown) {
    const providerInfo = getActiveIvacProvider();
    initialError =
      err instanceof Error
        ? err.message
        : "Failed to load IVAC SlotFast management data.";
    initialData = {
      provider: providerInfo.provider,
      providerLabel: providerInfo.label,
      users: [],
      trxQueue: [],
      config: { ...DEFAULT_IVAC_CONFIG },
      stats: computeIvacStats([], []),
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
