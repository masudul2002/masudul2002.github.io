import { NextResponse, type NextRequest } from "next/server";
import {
  createIvacUser,
  fetchIvacDashboard,
  getAuthenticatedAdminContext,
} from "@/lib/ivac/service";
import { createIvacUserSchema, formatZodError } from "@/lib/ivac/types";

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
    return NextResponse.json(dashboard);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load IVAC SlotFast dashboard.";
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
    const parsed = createIvacUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const user = await createIvacUser(auth.supabase, auth.adminUserId, parsed.data);
    return NextResponse.json({ user }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create user.";
    const status = message.toLowerCase().includes("duplicate") ? 409 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
