import express, { type Request, type Response, type NextFunction } from "express";
import { randomUUID } from "node:crypto";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { pool, databaseIsReady } from "./db.js";
import { createInventoryHold, HoldError } from "./holds.js";
import { authenticate, authIsConfigured, issueAccessToken, requireRole } from "./auth.js";
import bcrypt from "bcryptjs";
import { cancelReservation, createReservation, listTravelerReservations, processSandboxPayment, processSandboxRefund, reconcileSandboxPaymentWebhook, ReservationError } from "./reservations.js";
import { searchAvailable } from "./search.js";

const holdSchema = z.object({
  roomTypeId: z.string().uuid(), ratePlanId: z.string().uuid(),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  quantity: z.number().int().min(1).max(10),
}).refine((value) => {
  const start = new Date(`${value.checkIn}T00:00:00Z`);
  const end = new Date(`${value.checkOut}T00:00:00Z`);
  return start.toISOString().slice(0, 10) === value.checkIn && end.toISOString().slice(0, 10) === value.checkOut && value.checkOut > value.checkIn;
}, { message: "Check-out must be a real calendar date after check-in.", path: ["checkOut"] });
const registerSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(72).refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Password must be at most 72 UTF-8 bytes."),
  fullName: z.string().trim().min(1).max(120),
});
const loginSchema = z.object({ email: z.string().trim().email().max(254), password: z.string().min(1).max(72) });
const reservationSchema = z.object({ holdId: z.string().uuid() });
const paymentSchema = z.object({ outcome: z.enum(["succeeded", "failed"]) });
const refundSchema = z.object({ outcome: z.enum(["succeeded", "failed"]) });
const sandboxWebhookSchema = z.object({ reservationId: z.string().uuid(), outcome: z.enum(["succeeded", "failed"]) });
const searchSchema = z.object({
  destination: z.string().trim().min(1).max(100),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  guests: z.coerce.number().int().min(1).max(16).default(2),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
}).refine((query) => {
  const start = new Date(`${query.checkIn}T00:00:00Z`);
  const end = new Date(`${query.checkOut}T00:00:00Z`);
  return start.toISOString().slice(0, 10) === query.checkIn && end.toISOString().slice(0, 10) === query.checkOut && query.checkOut > query.checkIn
    && (query.minPrice === undefined || query.maxPrice === undefined || query.minPrice <= query.maxPrice);
}, { message: "Use real dates in increasing order and a minimum price no greater than the maximum." });
const analyticsSchema = z.object({
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  guests: z.coerce.number().int().min(1).max(16).default(2),
}).refine((query) => {
  const start = new Date(`${query.checkIn}T00:00:00Z`);
  const end = new Date(`${query.checkOut}T00:00:00Z`);
  return start.toISOString().slice(0, 10) === query.checkIn && end.toISOString().slice(0, 10) === query.checkOut && query.checkOut > query.checkIn;
}, { message: "Provide real check-in and check-out dates in increasing order." });
const availabilitySchema = z.object({
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  guests: z.coerce.number().int().min(1).max(16).default(2),
}).refine((query) => {
  const start = new Date(`${query.checkIn}T00:00:00Z`);
  const end = new Date(`${query.checkOut}T00:00:00Z`);
  return start.toISOString().slice(0, 10) === query.checkIn && end.toISOString().slice(0, 10) === query.checkOut && query.checkOut > query.checkIn;
}, { message: "Provide real check-in and check-out dates in increasing order." });
const managerPropertySchema = z.object({
  name: z.string().trim().min(2).max(160), slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(160),
  description: z.string().trim().max(2000).default(""), city: z.string().trim().min(1).max(100),
  countryCode: z.string().regex(/^[A-Z]{2}$/), timezone: z.string().trim().min(1).max(64),
});
const roomTypeSchema = z.object({ name: z.string().trim().min(2).max(120), capacity: z.number().int().min(1).max(16), sellableUnits: z.number().int().min(1).max(1000) });
const ratePlanSchema = z.object({ name: z.string().trim().min(2).max(120), currency: z.string().regex(/^[A-Z]{3}$/), nightlyMinorUnits: z.number().int().min(0).max(2147483647) });

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "32kb" }));
  app.use((req, res, next) => { const id = req.header("x-request-id")?.slice(0, 100) || randomUUID(); res.setHeader("x-request-id", id); next(); });
  app.get("/health/live", (_req, res) => res.json({ status: "ok" }));
  app.get("/health/ready", async (_req, res) => {
    const ready = await databaseIsReady();
    return res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "not_ready", checks: { database: ready ? "ok" : "unavailable" } });
  });
  app.get("/api/v1", (_req, res) => res.json({ name: "TripSphere API", version: "1.0", status: "in-progress" }));
  app.post("/api/v1/webhooks/sandbox/payment", async (req, res, next) => {
    const parsed = sandboxWebhookSchema.safeParse(req.body);
    const eventId = req.header("x-sandbox-event-id")?.trim() ?? "";
    const supplied = req.header("x-sandbox-signature")?.trim() ?? "";
    const secret = process.env.SANDBOX_WEBHOOK_SECRET;
    if (!parsed.success || !/^[A-Za-z0-9._-]{1,128}$/.test(eventId)) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Provide a valid reservation, outcome, and event ID." } });
    if (!secret || secret.length < 32) return res.status(503).json({ error: { code: "WEBHOOK_UNAVAILABLE", message: "Sandbox webhook verification is not configured." } });
    const message = `${eventId}.${parsed.data.reservationId}.${parsed.data.outcome}`;
    const expected = createHmac("sha256", secret).update(message).digest();
    const received = /^[a-f0-9]{64}$/i.test(supplied) ? Buffer.from(supplied, "hex") : Buffer.alloc(0);
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return res.status(401).json({ error: { code: "INVALID_SIGNATURE", message: "The payment callback signature is invalid." } });
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Booking service is not ready." } });
    try {
      const result = await reconcileSandboxPaymentWebhook(pool, eventId, parsed.data.reservationId, parsed.data.outcome);
      return res.json({ data: result, mode: "sandbox" });
    } catch (error) {
      if (error instanceof ReservationError) return res.status(error.code === "NOT_FOUND" ? 404 : 409).json({ error: { code: error.code, message: error.message } });
      return next(error);
    }
  });
  app.get("/api/v1/search", async (req, res, next) => {
    const parsed = searchSchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: { code: "INVALID_SEARCH", message: parsed.error.issues[0]?.message ?? "Search query is invalid." } });
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Search service is not ready." } });
    try {
      const candidates = await searchAvailable(pool, parsed.data);
      const serviceUrl = process.env.PRICING_SERVICE_URL;
      let results = candidates.map((item) => ({ ...item, rankingScore: null as number | null, rankingSignals: null as string[] | null }));
      let ranking = "price_fallback";
      if (serviceUrl && candidates.length) {
        try {
          const response = await fetch(`${serviceUrl.replace(/\/$/, "")}/v1/rank`, {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ guests: parsed.data.guests, candidates: candidates.map((item) => ({
              candidate_id: item.rate_plan_id, city: item.city, country_code: item.country_code,
              nightly_minor_units: item.nightly_minor_units, currency: item.currency,
              available_units: item.available_units, capacity: item.capacity,
              rating: item.rating, review_count: item.review_count,
            })) }),
            signal: AbortSignal.timeout(1200),
          });
          if (!response.ok) throw new Error("Search ranking service returned an error.");
          const ranked = await response.json() as { results: { candidate_id: string; score: number; signals: string[] }[] };
          const index = new Map(ranked.results.map((entry) => [entry.candidate_id, entry]));
          results = candidates.map((item) => ({ ...item, rankingScore: index.get(item.rate_plan_id)?.score ?? null, rankingSignals: index.get(item.rate_plan_id)?.signals ?? null }))
            .sort((a, b) => (b.rankingScore ?? -1) - (a.rankingScore ?? -1) || a.nightly_minor_units - b.nightly_minor_units);
          ranking = "fastapi";
        } catch { /* Keep search available with a clear price-order fallback when ranking is down. */ }
      }
      return res.json({ data: results, meta: { count: results.length, ranking } });
    } catch (error) { return next(error); }
  });
  app.get("/api/v1/destinations/analytics", async (req, res, next) => {
    const parsed = analyticsSchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: { code: "INVALID_SEARCH", message: parsed.error.issues[0]?.message ?? "Analytics query is invalid." } });
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Search service is not ready." } });
    const serviceUrl = process.env.PRICING_SERVICE_URL;
    if (!serviceUrl) return res.status(503).json({ error: { code: "RANKING_UNAVAILABLE", message: "Search analytics service is not configured." } });
    try {
      const candidates = await searchAvailable(pool, { destination: "*", ...parsed.data, limit: 500 });
      if (!candidates.length) return res.json({ data: { destinations: [] }, meta: { count: 0 } });
      let response: globalThis.Response;
      try {
        response = await fetch(`${serviceUrl.replace(/\/$/, "")}/v1/destinations/analytics`, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ candidates: candidates.map((item) => ({
            candidate_id: item.rate_plan_id, city: item.city, country_code: item.country_code,
            nightly_minor_units: item.nightly_minor_units, currency: item.currency,
            available_units: item.available_units, capacity: item.capacity,
            rating: item.rating, review_count: item.review_count,
          })) }), signal: AbortSignal.timeout(1200),
        });
      } catch {
        return res.status(503).json({ error: { code: "RANKING_UNAVAILABLE", message: "Search analytics service is temporarily unavailable." } });
      }
      if (!response.ok) return res.status(503).json({ error: { code: "RANKING_UNAVAILABLE", message: "Search analytics service could not complete the request." } });
      const data = await response.json();
      return res.json({ data, meta: { count: (data as { destinations: unknown[] }).destinations.length } });
    } catch (error) { return next(error); }
  });
  app.get("/api/v1/properties/:propertyId", async (req, res, next) => {
    const propertyId = z.string().uuid().safeParse(req.params.propertyId);
    const query = availabilitySchema.safeParse(req.query);
    if (!propertyId.success || !query.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Provide a valid property ID, check-in, and check-out." } });
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Property service is not ready." } });
    try {
      const property = await pool.query<{ id: string; name: string; description: string; city: string; country_code: string; timezone: string }>(
        "SELECT id,name,description,city,country_code,timezone FROM properties WHERE id=$1", [propertyId.data]);
      if (!property.rowCount) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Property not found." } });
      const rooms = await searchAvailable(pool, { destination: "*", ...query.data, limit: 50, propertyId: propertyId.data });
      return res.json({ data: { property: property.rows[0], rooms } });
    } catch (error) { return next(error); }
  });
  app.get("/api/v1/manager/properties", authenticate, requireRole("property_manager", "admin"), async (req, res, next) => {
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Property service is not ready." } });
    try {
      const properties = await pool.query(
        `SELECT p.id,p.name,p.slug,p.description,p.city,p.country_code,p.timezone,
                COALESCE((SELECT json_agg(json_build_object('id',rt.id,'name',rt.name,'capacity',rt.capacity,'sellableUnits',rt.sellable_units,
                                      'rates',COALESCE((SELECT json_agg(json_build_object('id',rp.id,'name',rp.name,'currency',rp.currency,'nightlyMinorUnits',rp.nightly_minor_units)
                                                        FROM rate_plans rp WHERE rp.room_type_id=rt.id),'[]'::json))
                          ORDER BY rt.name) FROM room_types rt WHERE rt.property_id=p.id),'[]'::json) AS rooms
         FROM properties p WHERE p.manager_id=$1 ORDER BY p.created_at DESC`, [req.actor!.id]);
      return res.json({ data: properties.rows, meta: { count: properties.rowCount } });
    } catch (error) { return next(error); }
  });
  app.post("/api/v1/manager/properties", authenticate, requireRole("property_manager", "admin"), async (req, res, next) => {
    const parsed = managerPropertySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: parsed.error.issues[0]?.message ?? "Property details are invalid." } });
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Property service is not ready." } });
    try {
      const result = await pool.query(
        `INSERT INTO properties (manager_id,name,slug,description,city,country_code,timezone)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id,name,slug,city,country_code,timezone`,
        [req.actor!.id, parsed.data.name, parsed.data.slug, parsed.data.description, parsed.data.city, parsed.data.countryCode, parsed.data.timezone]);
      return res.status(201).json({ data: result.rows[0] });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") return res.status(409).json({ error: { code: "SLUG_IN_USE", message: "Choose a different property slug." } });
      return next(error);
    }
  });
  app.post("/api/v1/manager/properties/:propertyId/room-types", authenticate, requireRole("property_manager", "admin"), async (req, res, next) => {
    const propertyId = z.string().uuid().safeParse(req.params.propertyId);
    const parsed = roomTypeSchema.safeParse(req.body);
    if (!propertyId.success || !parsed.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Provide a valid property ID, room name, capacity, and sellable units." } });
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Property service is not ready." } });
    try {
      const result = await pool.query(
        `INSERT INTO room_types (property_id,name,capacity,sellable_units)
         SELECT p.id,$3,$4,$5 FROM properties p WHERE p.id=$1 AND p.manager_id=$2
         RETURNING id,property_id,name,capacity,sellable_units`,
        [propertyId.data, req.actor!.id, parsed.data.name, parsed.data.capacity, parsed.data.sellableUnits]);
      if (!result.rowCount) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Property not found." } });
      return res.status(201).json({ data: result.rows[0] });
    } catch (error) { return next(error); }
  });
  app.post("/api/v1/manager/room-types/:roomTypeId/rates", authenticate, requireRole("property_manager", "admin"), async (req, res, next) => {
    const roomTypeId = z.string().uuid().safeParse(req.params.roomTypeId);
    const parsed = ratePlanSchema.safeParse(req.body);
    if (!roomTypeId.success || !parsed.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Provide a valid room type and rate details." } });
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Property service is not ready." } });
    try {
      const result = await pool.query(
        `INSERT INTO rate_plans (room_type_id,name,currency,nightly_minor_units)
         SELECT rt.id,$3,$4,$5 FROM room_types rt JOIN properties p ON p.id=rt.property_id
         WHERE rt.id=$1 AND p.manager_id=$2
         RETURNING id,room_type_id,name,currency,nightly_minor_units`,
        [roomTypeId.data, req.actor!.id, parsed.data.name, parsed.data.currency, parsed.data.nightlyMinorUnits]);
      if (!result.rowCount) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Room type not found." } });
      return res.status(201).json({ data: result.rows[0] });
    } catch (error) { return next(error); }
  });
  app.post("/api/v1/auth/register", async (req, res, next) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: parsed.error.issues[0]?.message ?? "Request body is invalid." } });
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Account service is not ready." } });
    if (!authIsConfigured()) return res.status(503).json({ error: { code: "AUTH_UNAVAILABLE", message: "Authentication is not configured." } });
    try {
      const email = parsed.data.email.toLowerCase();
      const passwordHash = await bcrypt.hash(parsed.data.password, 12);
      const result = await pool.query<{ id: string; email: string; full_name: string; role: "traveler" }>(
        "INSERT INTO users (email, password_hash, full_name) VALUES ($1,$2,$3) RETURNING id,email,full_name,role",
        [email, passwordHash, parsed.data.fullName],
      );
      const user = result.rows[0];
      return res.status(201).json({ data: { user: { id: user.id, email: user.email, fullName: user.full_name, role: user.role }, accessToken: issueAccessToken(user) } });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") return res.status(409).json({ error: { code: "EMAIL_IN_USE", message: "An account already exists for this email." } });
      return next(error);
    }
  });
  app.post("/api/v1/auth/login", async (req, res, next) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Provide a valid email and password." } });
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Account service is not ready." } });
    if (!authIsConfigured()) return res.status(503).json({ error: { code: "AUTH_UNAVAILABLE", message: "Authentication is not configured." } });
    try {
      const result = await pool.query<{ id: string; email: string; full_name: string; role: "traveler" | "property_manager" | "booking_support" | "admin"; password_hash: string }>(
        "SELECT id,email,full_name,role,password_hash FROM users WHERE email = $1",
        [parsed.data.email.toLowerCase()],
      );
      const user = result.rows[0];
      if (!user || !(await bcrypt.compare(parsed.data.password, user.password_hash))) return res.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "Email or password is incorrect." } });
      return res.json({ data: { user: { id: user.id, email: user.email, fullName: user.full_name, role: user.role }, accessToken: issueAccessToken(user) } });
    } catch (error) { return next(error); }
  });
  app.post("/api/v1/holds", authenticate, requireRole("traveler"), async (req, res, next) => {
    const parsed = holdSchema.safeParse(req.body);
    const idempotencyKey = req.header("idempotency-key")?.trim();
    if (!parsed.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: parsed.error.issues[0]?.message ?? "Request body is invalid." } });
    if (!idempotencyKey || idempotencyKey.length > 128) return res.status(400).json({ error: { code: "INVALID_IDEMPOTENCY_KEY", message: "Provide an Idempotency-Key header of at most 128 characters." } });
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Booking service is not ready." } });
    try {
      const hold = await createInventoryHold(pool, { ...parsed.data, travelerId: req.actor!.id, idempotencyKey });
      return res.status(hold.replayed ? 200 : 201).json({ data: { id: hold.id, status: hold.status, expiresAt: hold.expires_at, replayed: hold.replayed } });
    } catch (error) {
      if (error instanceof HoldError) {
        const status = error.code === "NOT_FOUND" ? 404 : error.code === "UNAVAILABLE" ? 409 : 409;
        return res.status(status).json({ error: { code: error.code, message: error.message } });
      }
      return next(error);
    }
  });
  app.post("/api/v1/reservations", authenticate, requireRole("traveler"), async (req, res, next) => {
    const parsed = reservationSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Provide a valid holdId." } });
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Booking service is not ready." } });
    try {
      const reservation = await createReservation(pool, req.actor!.id, parsed.data.holdId);
      return res.status(reservation.replayed ? 200 : 201).json({ data: { ...reservation } });
    } catch (error) {
      if (error instanceof ReservationError) {
        const status = error.code === "NOT_FOUND" ? 404 : error.code === "HOLD_EXPIRED" ? 409 : 409;
        return res.status(status).json({ error: { code: error.code, message: error.message } });
      }
      return next(error);
    }
  });
  app.get("/api/v1/reservations", authenticate, requireRole("traveler"), async (req, res, next) => {
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Booking service is not ready." } });
    try {
      const reservations = await listTravelerReservations(pool, req.actor!.id);
      return res.json({ data: reservations, meta: { count: reservations.length } });
    } catch (error) { return next(error); }
  });
  app.post("/api/v1/reservations/:reservationId/pay", authenticate, requireRole("traveler"), async (req, res, next) => {
    const reservationId = z.string().uuid().safeParse(req.params.reservationId);
    const parsed = paymentSchema.safeParse(req.body);
    const idempotencyKey = req.header("idempotency-key")?.trim();
    if (!reservationId.success || !parsed.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Provide a reservation ID and sandbox payment outcome." } });
    if (!idempotencyKey || idempotencyKey.length > 128) return res.status(400).json({ error: { code: "INVALID_IDEMPOTENCY_KEY", message: "Provide an Idempotency-Key header of at most 128 characters." } });
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Booking service is not ready." } });
    try {
      const result = await processSandboxPayment(pool, req.actor!.id, reservationId.data, idempotencyKey, parsed.data.outcome);
      return res.json({ data: result, mode: "sandbox" });
    } catch (error) {
      if (error instanceof ReservationError) {
        const status = error.code === "NOT_FOUND" ? 404 : 409;
        return res.status(status).json({ error: { code: error.code, message: error.message } });
      }
      return next(error);
    }
  });
  app.post("/api/v1/reservations/:reservationId/cancel", authenticate, requireRole("traveler"), async (req, res, next) => {
    const reservationId = z.string().uuid().safeParse(req.params.reservationId);
    const idempotencyKey = req.header("idempotency-key")?.trim();
    if (!reservationId.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Provide a valid reservation ID." } });
    if (!idempotencyKey || idempotencyKey.length > 128) return res.status(400).json({ error: { code: "INVALID_IDEMPOTENCY_KEY", message: "Provide an Idempotency-Key header of at most 128 characters." } });
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Booking service is not ready." } });
    try {
      const result = await cancelReservation(pool, req.actor!.id, reservationId.data, idempotencyKey);
      return res.status(result.replayed ? 200 : 201).json({ data: result, mode: "sandbox" });
    } catch (error) {
      if (error instanceof ReservationError) return res.status(error.code === "NOT_FOUND" ? 404 : 409).json({ error: { code: error.code, message: error.message } });
      return next(error);
    }
  });
  app.post("/api/v1/refunds/:refundId/process", authenticate, requireRole("traveler"), async (req, res, next) => {
    const refundId = z.string().uuid().safeParse(req.params.refundId);
    const parsed = refundSchema.safeParse(req.body);
    const idempotencyKey = req.header("idempotency-key")?.trim();
    if (!refundId.success || !parsed.success) return res.status(400).json({ error: { code: "INVALID_INPUT", message: "Provide a refund ID and sandbox refund outcome." } });
    if (!idempotencyKey || idempotencyKey.length > 128) return res.status(400).json({ error: { code: "INVALID_IDEMPOTENCY_KEY", message: "Provide an Idempotency-Key header of at most 128 characters." } });
    if (!pool) return res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Booking service is not ready." } });
    try {
      const result = await processSandboxRefund(pool, req.actor!.id, refundId.data, idempotencyKey, parsed.data.outcome);
      return res.json({ data: result, mode: "sandbox" });
    } catch (error) {
      if (error instanceof ReservationError) return res.status(error.code === "NOT_FOUND" ? 404 : 409).json({ error: { code: error.code, message: error.message } });
      return next(error);
    }
  });
  app.use((_req, res) => res.status(404).json({ error: { code: "NOT_FOUND", message: "The requested resource was not found." } }));
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError) return res.status(400).json({ error: { code: "INVALID_JSON", message: "Request body must be valid JSON." } });
    console.error("Unhandled request error", err instanceof Error ? err.message : "unknown error");
    return res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." } });
  });
  return app;
}

export const app = createApp();
