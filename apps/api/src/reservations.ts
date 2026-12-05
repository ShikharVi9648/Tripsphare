import type { Pool } from "pg";
import { randomUUID } from "node:crypto";

export async function listTravelerReservations(pool: Pool, travelerId: string) {
  const result = await pool.query<{
    id: string; status: string; confirmation_code: string; check_in: string; check_out: string;
    property_name: string; city: string; country_code: string; room_type: string; currency: string;
    total_minor_units: string; created_at: string;
  }>(
    `SELECT r.id,r.status,r.confirmation_code,h.check_in::text,h.check_out::text,
            p.name AS property_name,p.city,p.country_code,rt.name AS room_type,
            r.currency,r.total_minor_units::text,r.created_at::text
     FROM reservations r JOIN inventory_holds h ON h.id=r.hold_id
     JOIN room_types rt ON rt.id=h.room_type_id JOIN properties p ON p.id=rt.property_id
     WHERE r.traveler_id=$1 ORDER BY r.created_at DESC LIMIT 100`, [travelerId]);
  return result.rows;
}

export class ReservationError extends Error {
  constructor(readonly code: "NOT_FOUND" | "HOLD_EXPIRED" | "INVALID_STATE" | "IDEMPOTENCY_CONFLICT" | "CANCELLATION_NOT_ALLOWED", message: string) {
    super(message);
    this.name = "ReservationError";
  }
}

async function recordMockConfirmationEmail(client: { query: (sql: string, params?: unknown[]) => Promise<unknown> }, reservationId: string) {
  await client.query(
    `INSERT INTO provider_events (provider,event_id,processed_at,outcome)
     VALUES ('email-mock',$1,now(),'mock_sent') ON CONFLICT (provider,event_id) DO NOTHING`,
    [`reservation-confirmed:${reservationId}`]);
}

export async function reconcileSandboxPaymentWebhook(pool: Pool, eventId: string, reservationId: string, outcome: "succeeded" | "failed") {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      `INSERT INTO provider_events (provider,event_id,outcome) VALUES ('sandbox',$1,$2)
       ON CONFLICT (provider,event_id) DO NOTHING RETURNING event_id`, [eventId, outcome]);
    if (!inserted.rowCount) {
      const prior = await client.query<{ outcome: string }>("SELECT outcome FROM provider_events WHERE provider='sandbox' AND event_id=$1", [eventId]);
      if (prior.rows[0]?.outcome !== outcome) throw new ReservationError("IDEMPOTENCY_CONFLICT", "That provider event ID was already used for a different outcome.");
      await client.query("COMMIT");
      return { reservationId, status: outcome === "succeeded" ? "confirmed" : "payment_failed", replayed: true };
    }
    const reservation = await client.query<{ id: string; hold_id: string; status: string; total_minor_units: string; currency: string }>(
      "SELECT id,hold_id,status,total_minor_units::text,currency FROM reservations WHERE id=$1 FOR UPDATE", [reservationId]);
    const row = reservation.rows[0];
    if (!row) throw new ReservationError("NOT_FOUND", "Reservation not found.");
    if (row.status !== "pending_payment") throw new ReservationError("INVALID_STATE", "Only a pending reservation can receive a payment callback.");
    await client.query(
      `INSERT INTO payments (reservation_id,provider,idempotency_key,status,amount_minor_units,currency)
       VALUES ($1,'sandbox',$2,$3,$4,$5)`, [reservationId, `webhook:${eventId}`, outcome, row.total_minor_units, row.currency]);
    const status = outcome === "succeeded" ? "confirmed" : "payment_failed";
    await client.query("UPDATE reservations SET status=$2,updated_at=now() WHERE id=$1", [reservationId, status]);
    if (outcome === "failed") await client.query("UPDATE inventory_holds SET status='released' WHERE id=$1", [row.hold_id]);
    if (outcome === "succeeded") await recordMockConfirmationEmail(client, reservationId);
    await client.query("UPDATE provider_events SET processed_at=now() WHERE provider='sandbox' AND event_id=$1", [eventId]);
    await client.query("COMMIT");
    return { reservationId, status, replayed: false };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

export async function cancelReservation(pool: Pool, travelerId: string, reservationId: string, idempotencyKey: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const reservation = await client.query<{ id: string; hold_id: string; status: string; total_minor_units: string; currency: string; check_in: string; property_timezone: string; local_today: string }>(
      `SELECT r.id,r.hold_id,r.status,r.total_minor_units::text,r.currency,h.check_in::text,
              p.timezone AS property_timezone,(now() AT TIME ZONE p.timezone)::date::text AS local_today
       FROM reservations r JOIN inventory_holds h ON h.id=r.hold_id
       JOIN room_types rt ON rt.id=h.room_type_id JOIN properties p ON p.id=rt.property_id
       WHERE r.id=$1 AND r.traveler_id=$2 FOR UPDATE OF r`, [reservationId, travelerId]);
    const row = reservation.rows[0];
    if (!row) throw new ReservationError("NOT_FOUND", "Reservation not found.");
    const existing = await client.query<{ id: string; status: string; amount_minor_units: string }>(
      "SELECT id,status,amount_minor_units::text FROM refunds WHERE reservation_id=$1", [reservationId]);
    if (existing.rowCount) {
      const refund = await client.query("SELECT idempotency_key FROM refunds WHERE id=$1", [existing.rows[0].id]);
      if (refund.rows[0].idempotency_key !== idempotencyKey) throw new ReservationError("IDEMPOTENCY_CONFLICT", "This reservation already has a cancellation request.");
      await client.query("COMMIT");
      return { reservationId, ...existing.rows[0], replayed: true };
    }
    if (row.status !== "confirmed") throw new ReservationError("INVALID_STATE", "Only a confirmed reservation can be cancelled.");
    if (row.check_in <= row.local_today) throw new ReservationError("CANCELLATION_NOT_ALLOWED", "This educational policy allows cancellation only before local check-in day.");
    const paid = await client.query("SELECT 1 FROM payments WHERE reservation_id=$1 AND status='succeeded'", [reservationId]);
    if (!paid.rowCount) throw new ReservationError("INVALID_STATE", "A successful payment record is required before cancellation.");
    const refund = await client.query<{ id: string; status: string; amount_minor_units: string }>(
      `INSERT INTO refunds (reservation_id,idempotency_key,status,amount_minor_units,currency)
       VALUES ($1,$2,'pending',$3,$4) RETURNING id,status,amount_minor_units::text`,
      [reservationId, idempotencyKey, row.total_minor_units, row.currency]);
    await client.query("UPDATE reservations SET status='cancelled',updated_at=now() WHERE id=$1", [reservationId]);
    await client.query("UPDATE inventory_holds SET status='released' WHERE id=$1", [row.hold_id]);
    await client.query("COMMIT");
    return { reservationId, ...refund.rows[0], replayed: false };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

export async function processSandboxRefund(pool: Pool, travelerId: string, refundId: string, idempotencyKey: string, outcome: "succeeded" | "failed") {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<{ id: string; reservation_id: string; status: string; idempotency_key: string }>(
      `SELECT f.id,f.reservation_id,f.status,f.idempotency_key
       FROM refunds f JOIN reservations r ON r.id=f.reservation_id
       WHERE f.id=$1 AND r.traveler_id=$2 FOR UPDATE OF f`, [refundId, travelerId]);
    const refund = result.rows[0];
    if (!refund) throw new ReservationError("NOT_FOUND", "Refund not found.");
    const replay = await client.query<{ status: string }>("SELECT status FROM refunds WHERE id=$1 AND process_key=$2", [refundId, idempotencyKey]);
    if (replay.rowCount) {
      if (replay.rows[0].status !== outcome) throw new ReservationError("IDEMPOTENCY_CONFLICT", "That refund key was already used for a different outcome.");
      await client.query("COMMIT");
      return { refundId, status: outcome, replayed: true };
    }
    if (!['pending', 'failed'].includes(refund.status)) throw new ReservationError("INVALID_STATE", "Only a pending or failed sandbox refund can be processed.");
    await client.query("UPDATE refunds SET status=$2,process_key=$3,updated_at=now() WHERE id=$1", [refundId, outcome, idempotencyKey]);
    const eventId = `sandbox-refund:${refundId}:${idempotencyKey}`;
    await client.query("INSERT INTO provider_events (provider,event_id,processed_at,outcome) VALUES ('sandbox',$1,now(),$2) ON CONFLICT DO NOTHING", [eventId, outcome]);
    await client.query("COMMIT");
    return { refundId, status: outcome, replayed: false };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

export async function createReservation(pool: Pool, travelerId: string, holdId: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const holdResult = await client.query<{ id: string; rate_plan_id: string; check_in: string; check_out: string; quantity: number; status: string; expires_at: Date }>(
      `SELECT id,rate_plan_id,check_in::text,check_out::text,quantity,status,expires_at
       FROM inventory_holds WHERE id=$1 AND traveler_id=$2 FOR UPDATE`, [holdId, travelerId]);
    const hold = holdResult.rows[0];
    if (!hold) throw new ReservationError("NOT_FOUND", "Inventory hold not found.");
    const existing = await client.query<{ id: string; status: string; confirmation_code: string; total_minor_units: string; currency: string }>(
      "SELECT id,status,confirmation_code,total_minor_units::text,currency FROM reservations WHERE hold_id=$1", [holdId]);
    if (existing.rowCount) {
      await client.query("COMMIT");
      return { ...existing.rows[0], replayed: true };
    }
    if (hold.status !== "active" || hold.expires_at <= new Date()) throw new ReservationError("HOLD_EXPIRED", "The inventory hold is no longer active.");
    const rate = await client.query<{ currency: string; nightly_minor_units: number }>(
      "SELECT currency,nightly_minor_units FROM rate_plans WHERE id=$1", [hold.rate_plan_id]);
    if (!rate.rowCount) throw new ReservationError("NOT_FOUND", "Rate plan not found.");
    const nights = Math.round((Date.parse(`${hold.check_out}T00:00:00Z`) - Date.parse(`${hold.check_in}T00:00:00Z`)) / 86_400_000);
    const total = BigInt(rate.rows[0].nightly_minor_units) * BigInt(nights) * BigInt(hold.quantity);
    const inserted = await client.query<{ id: string; status: string; confirmation_code: string; total_minor_units: string; currency: string }>(
      `INSERT INTO reservations (hold_id,traveler_id,status,confirmation_code,currency,total_minor_units)
       VALUES ($1,$2,'pending_payment',$3,$4,$5) RETURNING id,status,confirmation_code,total_minor_units::text,currency`,
      [holdId, travelerId, `TS-${randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`, rate.rows[0].currency, total.toString()]);
    await client.query("UPDATE inventory_holds SET status='converted' WHERE id=$1", [holdId]);
    await client.query("COMMIT");
    return { ...inserted.rows[0], replayed: false };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

export async function processSandboxPayment(pool: Pool, travelerId: string, reservationId: string, idempotencyKey: string, outcome: "succeeded" | "failed") {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const reservation = await client.query<{ id: string; hold_id: string; status: string; total_minor_units: string; currency: string }>(
      "SELECT id,hold_id,status,total_minor_units::text,currency FROM reservations WHERE id=$1 AND traveler_id=$2 FOR UPDATE", [reservationId, travelerId]);
    const row = reservation.rows[0];
    if (!row) throw new ReservationError("NOT_FOUND", "Reservation not found.");
    const prior = await client.query<{ status: "succeeded" | "failed" }>(
      "SELECT status FROM payments WHERE reservation_id=$1 AND idempotency_key=$2", [reservationId, idempotencyKey]);
    if (prior.rowCount) {
      if (prior.rows[0].status !== outcome) throw new ReservationError("IDEMPOTENCY_CONFLICT", "That payment key was already used for a different outcome.");
      await client.query("COMMIT");
      return { reservationId, status: row.status, paymentStatus: prior.rows[0].status, replayed: true };
    }
    if (row.status !== "pending_payment") throw new ReservationError("INVALID_STATE", "Only a pending reservation can be paid.");
    await client.query(
      "INSERT INTO payments (reservation_id,provider,idempotency_key,status,amount_minor_units,currency) VALUES ($1,'sandbox',$2,$3,$4,$5)",
      [reservationId, idempotencyKey, outcome, row.total_minor_units, row.currency]);
    const providerEventId = `sandbox:${reservationId}:${idempotencyKey}`;
    await client.query(
      "INSERT INTO provider_events (provider,event_id,processed_at,outcome) VALUES ('sandbox',$1,now(),$2) ON CONFLICT (provider,event_id) DO NOTHING",
      [providerEventId, outcome]);
    await client.query("UPDATE reservations SET status=$2,updated_at=now() WHERE id=$1", [reservationId, outcome === "succeeded" ? "confirmed" : "payment_failed"]);
    if (outcome === "failed") await client.query("UPDATE inventory_holds SET status='released' WHERE id=$1", [row.hold_id]);
    if (outcome === "succeeded") await recordMockConfirmationEmail(client, reservationId);
    await client.query("COMMIT");
    return { reservationId, status: outcome === "succeeded" ? "confirmed" : "payment_failed", paymentStatus: outcome, replayed: false };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}
