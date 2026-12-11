import { NextResponse, type NextRequest } from "next/server";
import {
  adminSaveAppConfig,
  fetchIvacAdminDashboard,
  getAuthenticatedAdminContext,
} from "@/lib/ivac/service";
import { formatZodError, saveAppConfigSchema } from "@/lib/ivac/types";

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
      appConfig: dashboard.appConfig,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to load app config.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await getAuthenticatedAdminContext();
    if (!auth) {
      return NextResponse.json(
        { error: "Unauthorized. Admin sign-in required." },
        { status: 401 }
      );
    }

    const body: unknown = await request.json().catch(() => null);
    const parsed = saveAppConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const result = await adminSaveAppConfig(
      auth.supabase,
      auth.adminEmail,
      parsed.data
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to save app config.";
    const status = message.includes("https://") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
