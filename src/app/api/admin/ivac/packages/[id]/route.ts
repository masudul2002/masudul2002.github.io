import { NextResponse, type NextRequest } from "next/server";
import {
  adminDeletePackage,
  getAuthenticatedAdminContext,
} from "@/lib/ivac/service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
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
      return NextResponse.json(
        { error: "Package ID is required." },
        { status: 400 }
      );
    }

    const result = await adminDeletePackage(auth.supabase, trimmedId);
    return NextResponse.json({
      ok: true,
      deleted: true,
      id: trimmedId,
      ...result,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to delete package.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
