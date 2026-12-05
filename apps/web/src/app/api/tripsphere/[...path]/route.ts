import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
type Context = { params: Promise<{ path: string[] }> };
const uuid = "[0-9a-fA-F-]{36}";
function allowed(path: string, method: string) {
  if (method === "POST" && ["auth/register", "auth/login"].includes(path)) return true;
  if (method === "GET" && ["search", "destinations/analytics"].includes(path)) return true;
  if (method === "POST" && path === "holds") return true;
  if (method === "POST" && path === "reservations") return true;
  if (method === "GET" && path === "reservations") return true;
  if (method === "GET" && path === "manager/properties") return true;
  if (method === "POST" && path === "manager/properties") return true;
  if (method === "POST" && new RegExp(`^manager/properties/${uuid}/room-types$`).test(path)) return true;
  if (method === "POST" && new RegExp(`^manager/room-types/${uuid}/rates$`).test(path)) return true;
  if (method === "GET" && new RegExp(`^properties/${uuid}$`).test(path)) return true;
  if (method === "POST" && new RegExp(`^reservations/${uuid}/(pay|cancel)$`).test(path)) return true;
  if (method === "POST" && new RegExp(`^refunds/${uuid}/process$`).test(path)) return true;
  return false;
}

async function forward(request: NextRequest, context: Context) {
  const path = (await context.params).path.join("/");
  if (request.method === "POST" && path === "auth/logout") {
    const response = NextResponse.json({ data: { signedOut: true } });
    response.cookies.set("tripsphere_access", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
    return response;
  }
  if (!allowed(path, request.method)) return NextResponse.json({ error: { code: "NOT_FOUND", message: "The requested resource was not found." } }, { status: 404 });
  const base = process.env.API_BASE_URL ?? "http://localhost:4000/api/v1";
  const target = new URL(`${base.replace(/\/$/, "")}/${path}`);
  target.search = request.nextUrl.search;
  const token = request.cookies.get("tripsphere_access")?.value;
  const headers = new Headers({ accept: "application/json" });
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const idempotencyKey = request.headers.get("idempotency-key");
  if (idempotencyKey) headers.set("idempotency-key", idempotencyKey);
  if (token) headers.set("authorization", `Bearer ${token}`);
  let body: string | undefined;
  if (request.method === "POST") {
    body = await request.text();
    if (body.length > 32_768) return NextResponse.json({ error: { code: "REQUEST_TOO_LARGE", message: "Request body is too large." } }, { status: 413 });
  }
  let upstream: Response;
  try {
    upstream = await fetch(target, { method: request.method, headers, body, cache: "no-store", signal: AbortSignal.timeout(5000) });
  } catch {
    return NextResponse.json({ error: { code: "API_UNAVAILABLE", message: "TripSphere API is temporarily unavailable." } }, { status: 503 });
  }
  const payload = await upstream.json().catch(() => ({ error: { code: "INVALID_UPSTREAM_RESPONSE", message: "TripSphere API returned an invalid response." } }));
  if (upstream.ok && (path === "auth/login" || path === "auth/register")) {
    const result = payload as { data?: { accessToken?: string; user?: unknown } };
    if (result.data?.accessToken) {
      const response = NextResponse.json({ data: { user: result.data.user } }, { status: upstream.status });
      response.cookies.set("tripsphere_access", result.data.accessToken, {
        httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 900,
      });
      return response;
    }
  }
  return NextResponse.json(payload, { status: upstream.status });
}

export const GET = forward;
export const POST = forward;
