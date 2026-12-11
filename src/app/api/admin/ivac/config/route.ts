import { NextResponse, type NextRequest } from "next/server";
import {
  fetchIvacDashboard,
  getAuthenticatedAdminContext,
  updateIvacConfig,
} from "@/lib/ivac/service";
import { formatZodError, updateIvacConfigSchema } from "@/lib/ivac/types";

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

    const dashboard = await fetchIvacDashboard(auth.supabase);
    return NextResponse.json({
      provider: dashboard.provider,
      providerLabel: dashboard.providerLabel,
      config: dashboard.config,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load config.";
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
    const parsed = updateIvacConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const config = await updateIvacConfig(
      auth.supabase,
      auth.adminUserId,
      parsed.data
    );
    return NextResponse.json({ config });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to save config.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
