import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { randomUUID } from "node:crypto";
import { createHmac } from "node:crypto";
import jwt from "jsonwebtoken";
import { Pool } from "pg";
import { app } from "./app.js";
const server = app.listen(0);
let base = "";
before(async () => {
  process.env.JWT_SECRET = "test-only-trip-sphere-auth-secret-32-bytes";
  process.env.SANDBOX_WEBHOOK_SECRET = "test-only-sandbox-webhook-secret-32-bytes";
  await new Promise<void>((resolve) => server.listening ? resolve() : server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(() => server.close());
test("liveness reports service status and request id", async () => {
  const response = await fetch(`${base}/health/live`);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "ok");
  assert.ok(response.headers.get("x-request-id"));
});
test("unknown routes return a stable safe error", async () => {
  const response = await fetch(`${base}/missing`);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: { code: "NOT_FOUND", message: "The requested resource was not found." } });
});
test("search rejects impossible dates and inverted price filters", async () => {
  const invalidDate = await fetch(`${base}/api/v1/search?destination=Bali&checkIn=2027-02-30&checkOut=2027-03-03`);
  assert.equal(invalidDate.status, 400);
  const invalidPrice = await fetch(`${base}/api/v1/search?destination=Bali&checkIn=2027-02-10&checkOut=2027-02-12&minPrice=500&maxPrice=100`);
  assert.equal(invalidPrice.status, 400);
});
test("hold input rejects impossible dates before reaching persistence", async () => {
  const token = jwt.sign({ role: "traveler" }, process.env.JWT_SECRET!, { subject: "00000000-0000-4000-8000-000000000003", issuer: "tripsphere", audience: "tripsphere-web" });
  const response = await fetch(`${base}/api/v1/holds`, {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "invalid-date-test", authorization: `Bearer ${token}` },
    body: JSON.stringify({
      roomTypeId: "00000000-0000-4000-8000-000000000001",
      ratePlanId: "00000000-0000-4000-8000-000000000002",
      checkIn: "2027-02-30", checkOut: "2027-03-03", quantity: 1,
    }),
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "INVALID_INPUT");
});
test("hold endpoint rejects requests without a verified account token", async () => {
  const response = await fetch(`${base}/api/v1/holds`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.code, "UNAUTHENTICATED");
});
test("itinerary endpoint rejects anonymous access", async () => {
  const response = await fetch(`${base}/api/v1/reservations`);
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.code, "UNAUTHENTICATED");
});
test("property-manager tokens cannot create traveler holds", async () => {
  const token = jwt.sign({ role: "property_manager" }, process.env.JWT_SECRET!, { subject: "00000000-0000-4000-8000-000000000003", issuer: "tripsphere", audience: "tripsphere-web" });
  const response = await fetch(`${base}/api/v1/holds`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: "{}" });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error.code, "FORBIDDEN");
});
test("traveler tokens cannot read property management data", async () => {
  const token = jwt.sign({ role: "traveler" }, process.env.JWT_SECRET!, { subject: "00000000-0000-4000-8000-000000000003", issuer: "tripsphere", audience: "tripsphere-web" });
  const response = await fetch(`${base}/api/v1/manager/properties`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error.code, "FORBIDDEN");
});
test("sandbox payment webhook rejects an invalid signature", async () => {
  const response = await fetch(`${base}/api/v1/webhooks/sandbox/payment`, {
    method: "POST", headers: { "content-type": "application/json", "x-sandbox-event-id": "test-event-1", "x-sandbox-signature": "invalid" },
    body: JSON.stringify({ reservationId: "00000000-0000-4000-8000-000000000004", outcome: "succeeded" }),
  });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.code, "INVALID_SIGNATURE");
});
test("sandbox payment webhook accepts a valid signature before reconciliation", async () => {
  const eventId = "test-event-valid";
  const reservationId = "00000000-0000-4000-8000-000000000004";
  const outcome = "succeeded";
  const signature = createHmac("sha256", process.env.SANDBOX_WEBHOOK_SECRET!).update(`${eventId}.${reservationId}.${outcome}`).digest("hex");
  const response = await fetch(`${base}/api/v1/webhooks/sandbox/payment`, {
    method: "POST", headers: { "content-type": "application/json", "x-sandbox-event-id": eventId, "x-sandbox-signature": signature },
    body: JSON.stringify({ reservationId, outcome }),
  });
  assert.notEqual(response.status, 401);
  assert.ok([404, 503].includes(response.status));
});
test("registration creates traveler-only accounts and login checks the password", { skip: !process.env.DATABASE_URL }, async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const email = `${randomUUID()}@example.test`;
  const password = "correct-horse-battery-staple";
  try {
    const registration = await fetch(`${base}/api/v1/auth/register`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, fullName: "Test Traveler", role: "admin" }),
    });
    assert.equal(registration.status, 201);
    const created = (await registration.json()).data;
    assert.equal(created.user.role, "traveler");
    assert.equal("password_hash" in created.user, false);
    assert.ok(created.accessToken);

    const login = await fetch(`${base}/api/v1/auth/login`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: email.toUpperCase(), password }),
    });
    assert.equal(login.status, 200);
    assert.equal((await login.json()).data.user.email, email);
    const wrongPassword = await fetch(`${base}/api/v1/auth/login`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: "incorrect-password" }),
    });
    assert.equal(wrongPassword.status, 401);
  } finally {
    await pool.query("DELETE FROM users WHERE email = $1", [email]);
    await pool.end();
  }
});
