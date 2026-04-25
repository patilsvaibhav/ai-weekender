/**
 * http.ts — Convex HTTP router.
 *
 * Registers:
 *   1. Convex Auth's required JWKS / OAuth endpoints via auth.addHttpRoutes()
 *   2. POST /api/complete-task — service worker mark-complete endpoint (POC 5)
 *   3. POST /api/resubscribe  — service worker pushsubscriptionchange endpoint
 *
 * Auth routes registered by @convex-dev/auth:
 *   GET /.well-known/openid-configuration
 *   GET /.well-known/jwks.json
 *
 * POST /api/complete-task:
 *   Called by the service worker when the user taps "Mark Complete" on a push
 *   notification. The service worker has no Convex React client, so it calls
 *   this plain HTTP endpoint with a per-task token for auth.
 *   Body: { taskId: string, token: string }
 *   Returns: { success: true } | { error: string }
 *
 * POST /api/resubscribe:
 *   Called by the service worker's pushsubscriptionchange handler when the
 *   browser rotates push credentials. Upserts the new subscription in Convex.
 *   Body: { oldEndpoint: string, newEndpoint: string, p256dh: string, auth: string }
 *   Returns: { success: true } | { error: string }
 *   Note: because the SW has no auth session, the user is identified by looking
 *   up the old endpoint in the DB. If the old endpoint is unrecognised, the
 *   user must re-enable notifications from the app UI. Acceptable for a
 *   personal tool — a multi-user app would require a session token here.
 *
 * CORS: The service worker makes same-origin-ish fetch requests — the request
 * comes from the browser but the origin is null (service worker context).
 * We set permissive CORS headers so the fetch does not fail. This is
 * acceptable for a personal tool — the token-based auth is the real guard.
 */
import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { auth } from "./auth";

const http = httpRouter();

auth.addHttpRoutes(http);

// ---------------------------------------------------------------------------
// POST /api/complete-task
// ---------------------------------------------------------------------------

const completeTask = httpAction(async (ctx, request) => {
  // Handle CORS preflight (service workers may trigger preflight for POST+JSON)
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders(),
    });
  }

  let body: { taskId?: string; token?: string };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const { taskId, token } = body;

  if (typeof taskId !== "string" || !taskId) {
    return jsonResponse({ error: "taskId is required" }, 400);
  }
  if (typeof token !== "string" || !token) {
    return jsonResponse({ error: "token is required" }, 400);
  }

  // Delegate to the internal mutation which handles token verification and DB writes.
  // `taskId` arrives as a plain string from the JSON body; we cast it to the Convex
  // Id type here. Convex will validate the format at runtime.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let result: { success: boolean; error?: string };
  try {
    result = await ctx.runMutation(internal.remindersHelpers.markTaskComplete, {
      taskId: taskId as any, // Convex validates Id format at runtime
      token,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Internal error";
    return jsonResponse({ error: msg }, 500);
  }

  if (!result.success) {
    // 403 for token auth failures; 400 for not-found or other logic errors
    const status = result.error === "Invalid token" ? 403 : 400;
    return jsonResponse({ error: result.error ?? "Failed" }, status);
  }

  return jsonResponse({ success: true }, 200);
});

http.route({
  path: "/api/complete-task",
  method: "POST",
  handler: completeTask,
});

// Also handle preflight for the complete-task route
http.route({
  path: "/api/complete-task",
  method: "OPTIONS",
  handler: completeTask,
});

// ---------------------------------------------------------------------------
// POST /api/resubscribe
// ---------------------------------------------------------------------------
// Called by the service worker's pushsubscriptionchange handler when the
// browser rotates push credentials. Upserts the new subscription.
// User is identified by the old endpoint, since the SW has no auth session.

const resubscribe = httpAction(async (ctx, request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  let body: {
    oldEndpoint?: string;
    newEndpoint?: string;
    p256dh?: string;
    auth?: string;
  };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const { oldEndpoint, newEndpoint, p256dh, auth: authKey } = body;

  if (typeof oldEndpoint !== "string" || !oldEndpoint) {
    return jsonResponse({ error: "oldEndpoint is required" }, 400);
  }
  if (typeof newEndpoint !== "string" || !newEndpoint) {
    return jsonResponse({ error: "newEndpoint is required" }, 400);
  }
  if (typeof p256dh !== "string" || !p256dh) {
    return jsonResponse({ error: "p256dh is required" }, 400);
  }
  if (typeof authKey !== "string" || !authKey) {
    return jsonResponse({ error: "auth is required" }, 400);
  }

  try {
    await ctx.runMutation(
      internal.remindersHelpers.upsertSubscriptionByOldEndpoint,
      { oldEndpoint, newEndpoint, p256dh, auth: authKey }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Internal error";
    return jsonResponse({ error: msg }, 500);
  }

  return jsonResponse({ success: true }, 200);
});

http.route({
  path: "/api/resubscribe",
  method: "POST",
  handler: resubscribe,
});

http.route({
  path: "/api/resubscribe",
  method: "OPTIONS",
  handler: resubscribe,
});

export default http;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

function jsonResponse(body: object, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...corsHeaders(),
    },
  });
}
