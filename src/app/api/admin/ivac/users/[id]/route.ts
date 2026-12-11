import { NextResponse, type NextRequest } from "next/server";
import {
  adminUpdateUserLicense,
  getAuthenticatedAdminContext,
} from "@/lib/ivac/service";
import { formatZodError, updateUserLicenseSchema } from "@/lib/ivac/types";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const auth = await getAuthenticatedAdminContext();
    if (!auth) {
      return NextResponse.json(
        { error: "Unauthorized. Admin sign-in required." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const trimmedUid = id.trim();
    if (!trimmedUid) {
      return NextResponse.json(
        { error: "User UID is required." },
        { status: 400 }
      );
    }

    const body: unknown = await request.json().catch(() => null);
    const parsed = updateUserLicenseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const result = await adminUpdateUserLicense(
      auth.supabase,
      auth.adminEmail,
      trimmedUid,
      parsed.data
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to update user license.";
    const lower = message.toLowerCase();
    const status = lower.includes("not found")
      ? 404
      : lower.includes("valid plan") || lower.includes("invalid")
        ? 400
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
