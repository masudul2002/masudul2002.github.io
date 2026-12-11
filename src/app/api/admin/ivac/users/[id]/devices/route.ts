import { NextResponse, type NextRequest } from "next/server";
import {
  adminBindUserDevice,
  adminListUserDevices,
  adminSetDeviceRevoked,
  getAuthenticatedAdminContext,
} from "@/lib/ivac/service";
import {
  bindDeviceSchema,
  formatZodError,
  setDeviceRevokedSchema,
} from "@/lib/ivac/types";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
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

    const devices = await adminListUserDevices(auth.supabase, trimmedUid);
    return NextResponse.json({ ok: true, devices });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to list user devices.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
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
    const parsed = bindDeviceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const result = await adminBindUserDevice(
      auth.supabase,
      auth.adminEmail,
      trimmedUid,
      parsed.data.deviceId
    );
    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to bind device.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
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
    const parsed = setDeviceRevokedSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const result = await adminSetDeviceRevoked(
      auth.supabase,
      trimmedUid,
      parsed.data.deviceId,
      parsed.data.revoked
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to update device status.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
