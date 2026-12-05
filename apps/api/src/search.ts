import type { Pool } from "pg";

export type SearchInput = {
  destination: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  minPrice?: number;
  maxPrice?: number;
  limit: number;
  propertyId?: string;
};

export async function searchAvailable(pool: Pool, input: SearchInput) {
  const result = await pool.query<{
    property_id: string; property_name: string; city: string; country_code: string; timezone: string;
    room_type_id: string; room_type: string; capacity: number; rate_plan_id: string; rate_plan: string;
    currency: string; nightly_minor_units: number; available_units: number; rating: number | null; review_count: number;
  }>(
    `WITH candidates AS (
     SELECT p.id AS property_id,p.name AS property_name,p.city,p.country_code,p.timezone,
            rt.id AS room_type_id,rt.name AS room_type,rt.capacity,rp.id AS rate_plan_id,rp.name AS rate_plan,
            rp.currency,rp.nightly_minor_units,
            GREATEST(0,rt.sellable_units
              - COALESCE((SELECT SUM(h.quantity) FROM inventory_holds h
                WHERE h.room_type_id=rt.id AND h.status='active' AND h.expires_at>now()
                  AND h.check_in<$3::date AND h.check_out>$2::date),0)
              - COALESCE((SELECT SUM(h.quantity) FROM reservations r JOIN inventory_holds h ON h.id=r.hold_id
                WHERE h.room_type_id=rt.id AND (r.status IN ('confirmed','refund_pending')
                  OR (r.status='pending_payment' AND h.expires_at>now()))
                  AND h.check_in<$3::date AND h.check_out>$2::date),0))::int AS available_units,
            NULL::numeric AS rating,0::int AS review_count
     FROM properties p JOIN room_types rt ON rt.property_id=p.id JOIN rate_plans rp ON rp.room_type_id=rt.id
     WHERE ($1='*' OR lower(p.city) LIKE '%' || lower($1) || '%' OR lower(p.country_code)=lower($1))
       AND rt.capacity >= $4
       AND ($5::int IS NULL OR rp.nightly_minor_units >= $5)
       AND ($6::int IS NULL OR rp.nightly_minor_units <= $6)
       AND ($8::uuid IS NULL OR p.id=$8)
     )
     SELECT * FROM candidates WHERE available_units > 0
     ORDER BY nightly_minor_units ASC,property_id,room_type_id LIMIT $7`,
    [input.destination, input.checkIn, input.checkOut, input.guests, input.minPrice ?? null, input.maxPrice ?? null, input.limit, input.propertyId ?? null],
  );
  return result.rows;
}
