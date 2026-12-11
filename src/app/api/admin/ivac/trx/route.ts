import { NextResponse, type NextRequest } from "next/server";
import {
  createIvacTrx,
  fetchIvacDashboard,
  getAuthenticatedAdminContext,
} from "@/lib/ivac/service";
import { createIvacTrxSchema, formatZodError } from "@/lib/ivac/types";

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
      trxQueue: dashboard.trxQueue,
      stats: dashboard.stats,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load TrxID queue.";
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
    const parsed = createIvacTrxSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
    }

    const trx = await createIvacTrx(auth.supabase, parsed.data);
    return NextResponse.json({ trx }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to log TrxID request.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
