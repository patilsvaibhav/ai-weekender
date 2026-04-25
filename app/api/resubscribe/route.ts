/**
 * app/api/resubscribe/route.ts
 *
 * Thin Next.js proxy for the Convex HTTP action POST /api/resubscribe.
 *
 * WHY THIS EXISTS:
 * The service worker's pushsubscriptionchange handler needs to persist a new
 * push subscription to Convex when the browser rotates credentials. Like the
 * complete-task endpoint, this must be a same-origin relative URL for the SW.
 *
 * This route forwards the new subscription (endpoint, p256dh, auth) to the
 * Convex HTTP action, which calls the push.subscribe mutation to upsert it.
 */

import { NextRequest, NextResponse } from "next/server";

const CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL;

export async function POST(req: NextRequest) {
  if (!CONVEX_URL) {
    return NextResponse.json(
      { error: "NEXT_PUBLIC_CONVEX_URL is not configured" },
      { status: 500 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const convexEndpoint = `${CONVEX_URL}/api/resubscribe`;

  let convexRes: Response;
  try {
    convexRes = await fetch(convexEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Upstream request failed";
    return NextResponse.json({ error: msg }, { status: 502 });
  }

  const data = await convexRes.json().catch(() => ({}));
  return NextResponse.json(data, { status: convexRes.status });
}
