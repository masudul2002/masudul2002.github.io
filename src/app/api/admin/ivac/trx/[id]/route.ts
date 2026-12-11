import { NextResponse, type NextRequest } from "next/server";
import {
  adminReviewPaymentRequest,
  getAuthenticatedAdminContext,
} from "@/lib/ivac/service";
import {
  formatZodError,
  reviewPaymentRequestSchema,
} from "@/lib/ivac/types";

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
      return NextResponse.json(
        { error: "Payment request ID is required." },
        { status: 400 }
      );
    }

    const body: unknown = await request.json().catch(() => null);
    const parsed = reviewPaymentRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const result = await adminReviewPaymentRequest(
      auth.supabase,
      auth.adminEmail,
      trimmedId,
      parsed.data
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to review payment request.";
    const lower = message.toLowerCase();
    const status = lower.includes("not found")
      ? 404
      : lower.includes("invalid") || lower.includes("missing")
        ? 400
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
