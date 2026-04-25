/**
 * app/api/complete-task/route.ts
 *
 * Thin Next.js proxy for the Convex HTTP action POST /api/complete-task.
 *
 * WHY THIS EXISTS:
 * Service workers can only make same-origin fetch requests using relative URLs
 * (e.g. fetch("/api/complete-task")). The Convex HTTP action lives at the
 * Convex deployment URL (e.g. https://[deployment].convex.cloud/api/complete-task),
 * which is a different origin. Without this proxy, the SW's relative-path fetch
 * would hit Next.js and receive a 404.
 *
 * This route forwards the request body verbatim and relays the response back,
 * so the SW sees the same JSON the Convex action returns.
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

  const convexEndpoint = `${CONVEX_URL}/api/complete-task`;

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
