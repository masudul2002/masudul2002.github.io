import { NextResponse, type NextRequest } from "next/server";
import {
  adminCreatePackage,
  fetchIvacAdminDashboard,
  getAuthenticatedAdminContext,
} from "@/lib/ivac/service";
import { createPackageSchema, formatZodError } from "@/lib/ivac/types";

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
      packages: dashboard.packages,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to load packages.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getAuthenticatedAdminContext();
    if (!auth) {
      return NextResponse.json(
        { error: "Unauthorized. Admin sign-in required." },
        { status: 401 }
      );
    }

    const body: unknown = await request.json().catch(() => null);
    const parsed = createPackageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const result = await adminCreatePackage(
      auth.supabase,
      auth.adminEmail,
      parsed.data
    );
    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to create package.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
