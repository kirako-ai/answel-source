import { NextResponse, type NextRequest } from "next/server";
import { buildSupportIdentity, readSupportConfig } from "@/lib/supportIdentity";

// Per request: reads the caller's session and the runtime configuration.
export const dynamic = "force-dynamic";

/**
 * Identity of the signed-in member for the support widget (#56). The caller sends its Convex
 * Auth token; the backend decides who it is. 404 when the support widget is not configured,
 * 401 without a valid session.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const config = readSupportConfig();
  if (!config) {
    return NextResponse.json({ error: "not_configured" }, { status: 404 });
  }

  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  let workspaceId: string | undefined;
  try {
    const body: unknown = await request.json();
    if (
      body &&
      typeof body === "object" &&
      typeof (body as { workspaceId?: unknown }).workspaceId === "string"
    ) {
      workspaceId = (body as { workspaceId: string }).workspaceId;
    }
  } catch {
    // No body: the member's default workspace is used.
  }

  try {
    const identity = await buildSupportIdentity(config, token, workspaceId);
    if (!identity) {
      return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
    }
    return NextResponse.json(identity, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 502 });
  }
}
