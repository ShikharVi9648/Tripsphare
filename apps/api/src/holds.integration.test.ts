import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Pool } from "pg";
import { createInventoryHold, HoldError } from "./holds.js";
import { cancelReservation, createReservation, listTravelerReservations, processSandboxPayment, processSandboxRefund, reconcileSandboxPaymentWebhook, ReservationError } from "./reservations.js";
import { searchAvailable } from "./search.js";

const connectionString = process.env.TEST_DATABASE_URL;
test("serializes overlapping holds, replays idempotently, and releases expired holds", { skip: !connectionString }, async () => {
  const pool = new Pool({ connectionString });
  const propertyId = randomUUID();
  const roomTypeId = randomUUID();
  const ratePlanId = randomUUID();
  const travelerA = randomUUID();
  const travelerB = randomUUID();
  const managerId = randomUUID();
  const webhookEventId = `webhook-test-${randomUUID()}`;
  try {
    await pool.query("INSERT INTO users (id,email,password_hash,full_name,role) VALUES ($1,$2,'test-hash','Manager','property_manager'),($3,$4,'test-hash','Traveler A','traveler'),($5,$6,'test-hash','Traveler B','traveler')", [managerId, `${managerId}@test.example`, travelerA, `${travelerA}@test.example`, travelerB, `${travelerB}@test.example`]);
    await pool.query("INSERT INTO properties (id, manager_id, name, slug, city, country_code, timezone) VALUES ($1,$2,'Concurrency Test',$3,'Test City','US','America/Los_Angeles')", [propertyId, managerId, `test-${propertyId}`]);
    await pool.query("INSERT INTO room_types (id, property_id, name, capacity, sellable_units) VALUES ($1,$2,'Test room',2,1)", [roomTypeId, propertyId]);
    await pool.query("INSERT INTO rate_plans (id, room_type_id, name, currency, nightly_minor_units) VALUES ($1,$2,'Flexible','USD',10000)", [ratePlanId, roomTypeId]);
    const base = { roomTypeId, ratePlanId, checkIn: "2030-07-10", checkOut: "2030-07-13", quantity: 1 };
    const beforeHold = await searchAvailable(pool, { destination: "Test City", checkIn: base.checkIn, checkOut: base.checkOut, guests: 2, limit: 10 });
    assert.equal(beforeHold.length, 1);
    assert.equal(beforeHold[0].available_units, 1);
    const contenders = await Promise.allSettled([
      createInventoryHold(pool, { ...base, travelerId: travelerA, idempotencyKey: "race-a-" + randomUUID() }),
      createInventoryHold(pool, { ...base, travelerId: travelerB, idempotencyKey: "race-b-" + randomUUID() }),
    ]);
    assert.equal(contenders.filter((result) => result.status === "fulfilled").length, 1);
    const rejected = contenders.find((result) => result.status === "rejected");
    assert.ok(rejected && rejected.status === "rejected" && rejected.reason instanceof HoldError && rejected.reason.code === "UNAVAILABLE");
    const duringHold = await searchAvailable(pool, { destination: "Test City", checkIn: base.checkIn, checkOut: base.checkOut, guests: 2, limit: 10 });
    assert.equal(duringHold.length, 0);

    await pool.query("DELETE FROM inventory_holds WHERE room_type_id = $1", [roomTypeId]);
    const key = "replay-" + randomUUID();
    const first = await createInventoryHold(pool, { ...base, travelerId: travelerA, idempotencyKey: key });
    const replay = await createInventoryHold(pool, { ...base, travelerId: travelerA, idempotencyKey: key });
    assert.equal(replay.id, first.id);
    assert.equal(replay.replayed, true);
    await pool.query("UPDATE inventory_holds SET expires_at = now() - interval '1 minute' WHERE id = $1", [first.id]);
    const afterExpiry = await createInventoryHold(pool, { ...base, travelerId: travelerB, idempotencyKey: "after-expiry-" + randomUUID() });
    assert.equal(afterExpiry.status, "active");
    const failedBooking = await createReservation(pool, travelerB, afterExpiry.id);
    assert.equal(failedBooking.status, "pending_payment");
    assert.equal(failedBooking.total_minor_units, "30000");
    const failedPayment = await processSandboxPayment(pool, travelerB, failedBooking.id, "failed-" + randomUUID(), "failed");
    assert.equal(failedPayment.status, "payment_failed");
    const failedState = await pool.query("SELECT status FROM reservations WHERE id=$1", [failedBooking.id]);
    const releasedState = await pool.query("SELECT status FROM inventory_holds WHERE id=$1", [afterExpiry.id]);
    assert.equal(failedState.rows[0].status, "payment_failed");
    assert.equal(releasedState.rows[0].status, "released");

    const newHold = await createInventoryHold(pool, { ...base, travelerId: travelerA, idempotencyKey: "payment-success-" + randomUUID() });
    const reservation = await createReservation(pool, travelerA, newHold.id);
    await assert.rejects(createReservation(pool, travelerB, newHold.id), (error: unknown) => error instanceof ReservationError && error.code === "NOT_FOUND");
    const paymentKey = "success-" + randomUUID();
    const success = await processSandboxPayment(pool, travelerA, reservation.id, paymentKey, "succeeded");
    assert.equal(success.status, "confirmed");
    const emailMock = await pool.query("SELECT outcome FROM provider_events WHERE provider='email-mock' AND event_id=$1", [`reservation-confirmed:${reservation.id}`]);
    assert.equal(emailMock.rows[0]?.outcome, "mock_sent");
    const itinerary = await listTravelerReservations(pool, travelerA);
    assert.equal(itinerary.some((item) => item.id === reservation.id && item.status === "confirmed"), true);
    assert.equal((await listTravelerReservations(pool, travelerB)).some((item) => item.id === reservation.id), false);
    const replayed = await processSandboxPayment(pool, travelerA, reservation.id, paymentKey, "succeeded");
    assert.equal(replayed.replayed, true);
    assert.equal(replayed.status, "confirmed");
    await assert.rejects(processSandboxPayment(pool, travelerA, reservation.id, paymentKey, "failed"), (error: unknown) => error instanceof ReservationError && error.code === "IDEMPOTENCY_CONFLICT");
    const cancellationKey = "cancel-" + randomUUID();
    const cancellation = await cancelReservation(pool, travelerA, reservation.id, cancellationKey);
    assert.equal(cancellation.status, "pending");
    const cancellationReplay = await cancelReservation(pool, travelerA, reservation.id, cancellationKey);
    assert.equal(cancellationReplay.replayed, true);
    const cancelledState = await pool.query("SELECT status FROM reservations WHERE id=$1", [reservation.id]);
    const cancelledHoldState = await pool.query("SELECT status FROM inventory_holds WHERE id=$1", [newHold.id]);
    assert.equal(cancelledState.rows[0].status, "cancelled");
    assert.equal(cancelledHoldState.rows[0].status, "released");
    const refundKey = "refund-" + randomUUID();
    const refund = await processSandboxRefund(pool, travelerA, cancellation.id, refundKey, "succeeded");
    assert.equal(refund.status, "succeeded");
    assert.equal((await processSandboxRefund(pool, travelerA, cancellation.id, refundKey, "succeeded")).replayed, true);

    const callbackHold = await createInventoryHold(pool, { ...base, checkIn: "2030-08-10", checkOut: "2030-08-12", travelerId: travelerB, idempotencyKey: "webhook-hold-" + randomUUID() });
    const callbackReservation = await createReservation(pool, travelerB, callbackHold.id);
    const callback = await reconcileSandboxPaymentWebhook(pool, webhookEventId, callbackReservation.id, "succeeded");
    assert.equal(callback.status, "confirmed");
    assert.equal((await reconcileSandboxPaymentWebhook(pool, webhookEventId, callbackReservation.id, "succeeded")).replayed, true);
    await assert.rejects(reconcileSandboxPaymentWebhook(pool, webhookEventId, callbackReservation.id, "failed"), (error: unknown) => error instanceof ReservationError && error.code === "IDEMPOTENCY_CONFLICT");
  } finally {
    await pool.query("DELETE FROM provider_events WHERE provider='sandbox' AND event_id=$1", [webhookEventId]).catch(() => undefined);
    await pool.query("DELETE FROM provider_events WHERE provider='sandbox' AND event_id IN (SELECT 'sandbox:' || r.id::text || ':' || p.idempotency_key FROM payments p JOIN reservations r ON r.id=p.reservation_id WHERE r.hold_id IN (SELECT id FROM inventory_holds WHERE room_type_id=$1) UNION SELECT 'sandbox-refund:' || f.id::text || ':' || f.process_key FROM refunds f WHERE f.reservation_id IN (SELECT id FROM reservations WHERE hold_id IN (SELECT id FROM inventory_holds WHERE room_type_id=$1)))", [roomTypeId]).catch(() => undefined);
    await pool.query("DELETE FROM provider_events WHERE provider='email-mock' AND event_id IN (SELECT 'reservation-confirmed:' || id::text FROM reservations WHERE hold_id IN (SELECT id FROM inventory_holds WHERE room_type_id=$1))", [roomTypeId]).catch(() => undefined);
    await pool.query("DELETE FROM refunds WHERE reservation_id IN (SELECT id FROM reservations WHERE hold_id IN (SELECT id FROM inventory_holds WHERE room_type_id=$1))", [roomTypeId]).catch(() => undefined);
    await pool.query("DELETE FROM payments WHERE reservation_id IN (SELECT id FROM reservations WHERE hold_id IN (SELECT id FROM inventory_holds WHERE room_type_id=$1))", [roomTypeId]).catch(() => undefined);
    await pool.query("DELETE FROM reservations WHERE hold_id IN (SELECT id FROM inventory_holds WHERE room_type_id=$1)", [roomTypeId]).catch(() => undefined);
    await pool.query("DELETE FROM inventory_holds WHERE room_type_id = $1", [roomTypeId]).catch(() => undefined);
    await pool.query("DELETE FROM rate_plans WHERE room_type_id = $1", [roomTypeId]).catch(() => undefined);
    await pool.query("DELETE FROM room_types WHERE id = $1", [roomTypeId]).catch(() => undefined);
    await pool.query("DELETE FROM properties WHERE id = $1", [propertyId]).catch(() => undefined);
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [[managerId, travelerA, travelerB]]).catch(() => undefined);
    await pool.end();
  }
});
