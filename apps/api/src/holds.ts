import type { Pool } from "pg";

export type HoldInput = {
  roomTypeId: string;
  ratePlanId: string;
  travelerId: string;
  checkIn: string;
  checkOut: string;
  quantity: number;
  idempotencyKey: string;
};

export class HoldError extends Error {
  constructor(readonly code: "NOT_FOUND" | "UNAVAILABLE" | "IDEMPOTENCY_CONFLICT", message: string) {
    super(message);
    this.name = "HoldError";
  }
}

/**
 * Locks the room-type row while expiring stale holds and measuring overlapping
 * holds plus confirmed stays. The lock serializes all capacity changes for
 * this room type, preventing two concurrent requests from overselling it.
 */
export async function createInventoryHold(pool: Pool, input: HoldInput) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const room = await client.query<{ sellable_units: number }>(
      "SELECT sellable_units FROM room_types WHERE id = $1 FOR UPDATE",
      [input.roomTypeId],
    );
    if (!room.rowCount) throw new HoldError("NOT_FOUND", "Room type not found.");

    const prior = await client.query<{ id: string; room_type_id: string; rate_plan_id: string; check_in: string; check_out: string; quantity: number; status: string; expires_at: Date }>(
      `SELECT id, room_type_id, rate_plan_id, check_in::text, check_out::text, quantity, status, expires_at
       FROM inventory_holds WHERE traveler_id = $1 AND idempotency_key = $2`,
      [input.travelerId, input.idempotencyKey],
    );
    if (prior.rowCount) {
      const hold = prior.rows[0];
      const sameRequest = hold.room_type_id === input.roomTypeId && hold.rate_plan_id === input.ratePlanId
        && hold.check_in === input.checkIn && hold.check_out === input.checkOut && hold.quantity === input.quantity;
      if (!sameRequest) throw new HoldError("IDEMPOTENCY_CONFLICT", "That idempotency key was already used for a different request.");
      await client.query("COMMIT");
      return { ...hold, replayed: true };
    }

    const rate = await client.query("SELECT 1 FROM rate_plans WHERE id = $1 AND room_type_id = $2", [input.ratePlanId, input.roomTypeId]);
    if (!rate.rowCount) throw new HoldError("NOT_FOUND", "Rate plan not found for this room type.");

    await client.query(
      `UPDATE inventory_holds SET status = 'expired'
       WHERE room_type_id = $1 AND status = 'active' AND expires_at <= now()`,
      [input.roomTypeId],
    );
    const capacity = await client.query<{ booked_units: string }>(
      `SELECT
         COALESCE((SELECT SUM(h.quantity) FROM inventory_holds h
           WHERE h.room_type_id = $1 AND h.status = 'active' AND h.expires_at > now()
             AND h.check_in < $3::date AND h.check_out > $2::date), 0)
         + COALESCE((SELECT SUM(h.quantity) FROM reservations r
           JOIN inventory_holds h ON h.id = r.hold_id
           WHERE h.room_type_id = $1 AND (r.status IN ('confirmed','refund_pending')
             OR (r.status = 'pending_payment' AND h.expires_at > now()))
             AND h.check_in < $3::date AND h.check_out > $2::date), 0) AS booked_units`,
      [input.roomTypeId, input.checkIn, input.checkOut],
    );
    const bookedUnits = Number(capacity.rows[0].booked_units);
    if (bookedUnits + input.quantity > room.rows[0].sellable_units) {
      throw new HoldError("UNAVAILABLE", "There are not enough rooms available for those dates.");
    }

    const inserted = await client.query<{ id: string; status: string; expires_at: Date }>(
      `INSERT INTO inventory_holds
         (room_type_id, rate_plan_id, traveler_id, check_in, check_out, quantity, status, expires_at, idempotency_key)
       VALUES ($1, $2, $3, $4::date, $5::date, $6, 'active', now() + interval '10 minutes', $7)
       ON CONFLICT (traveler_id, idempotency_key) DO NOTHING
       RETURNING id, status, expires_at`,
      [input.roomTypeId, input.ratePlanId, input.travelerId, input.checkIn, input.checkOut, input.quantity, input.idempotencyKey],
    );
    if (!inserted.rowCount) {
      const replay = await client.query<{ id: string; room_type_id: string; rate_plan_id: string; check_in: string; check_out: string; quantity: number; status: string; expires_at: Date }>(
        `SELECT id, room_type_id, rate_plan_id, check_in::text, check_out::text, quantity, status, expires_at
         FROM inventory_holds WHERE traveler_id = $1 AND idempotency_key = $2`,
        [input.travelerId, input.idempotencyKey],
      );
      const hold = replay.rows[0];
      const sameRequest = hold && hold.room_type_id === input.roomTypeId && hold.rate_plan_id === input.ratePlanId
        && hold.check_in === input.checkIn && hold.check_out === input.checkOut && hold.quantity === input.quantity;
      if (!sameRequest) throw new HoldError("IDEMPOTENCY_CONFLICT", "That idempotency key was already used for a different request.");
      await client.query("COMMIT");
      return { ...hold, replayed: true };
    }
    await client.query("COMMIT");
    return { ...inserted.rows[0], replayed: false };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
