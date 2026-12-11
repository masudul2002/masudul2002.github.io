import { NextResponse, type NextRequest } from "next/server";
import {
  deleteIvacUser,
  getAuthenticatedAdminContext,
  updateIvacUser,
} from "@/lib/ivac/service";
import { formatZodError, updateIvacUserSchema } from "@/lib/ivac/types";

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
    const trimmedId = id.trim();
    if (!trimmedId) {
      return NextResponse.json({ error: "User ID is required." }, { status: 400 });
    }

    const body: unknown = await request.json().catch(() => null);
    const parsed = updateIvacUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const user = await updateIvacUser(
      auth.supabase,
      auth.adminUserId,
      trimmedId,
      parsed.data
    );
    return NextResponse.json({ user });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update user.";
    const status = message.toLowerCase().includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const auth = await getAuthenticatedAdminContext();
    if (!auth) {
      return NextResponse.json(
        { error: "Unauthorized. Admin sign-in required." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const trimmedId = id.trim();
    if (!trimmedId) {
      return NextResponse.json({ error: "User ID is required." }, { status: 400 });
    }

    await deleteIvacUser(auth.supabase, trimmedId);
    return NextResponse.json({ deleted: true, id: trimmedId });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete user.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
