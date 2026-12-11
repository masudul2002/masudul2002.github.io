import { NextResponse } from "next/server";
import {
  fetchIvacAdminDashboard,
  getAuthenticatedAdminContext,
} from "@/lib/ivac/service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await getAuthenticatedAdminContext();
    if (!auth) {
      return NextResponse.json(
        { error: "Unauthorized. Admin sign-in required." },
        { status: 401 }
      );
    }

    const dashboard = await fetchIvacAdminDashboard(auth.supabase);
    return NextResponse.json({
      ok: true,
      provider: dashboard.provider,
      providerLabel: dashboard.providerLabel,
      projectId: dashboard.projectId,
      requests: dashboard.requests,
      kpis: dashboard.kpis,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to load TrxID queue.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
