import Link from "next/link";
import CheckoutForm from "./checkout-form";

type Query = { roomTypeId?: string; ratePlanId?: string; checkIn?: string; checkOut?: string; guests?: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function dateIsValid(value?: string) { if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const parsed = new Date(`${value}T00:00:00Z`); return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value; }

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const guests = Number(query.guests ?? "2");
  const valid = !!query.roomTypeId && uuid.test(query.roomTypeId) && !!query.ratePlanId && uuid.test(query.ratePlanId)
    && dateIsValid(query.checkIn) && dateIsValid(query.checkOut) && query.checkOut! > query.checkIn!
    && Number.isInteger(guests) && guests > 0 && guests <= 16;
  return valid ? <CheckoutForm roomTypeId={query.roomTypeId!} ratePlanId={query.ratePlanId!} checkIn={query.checkIn!} checkOut={query.checkOut!} guests={guests}/> : <main className="search-page"><header className="topbar"><Link className="brand" href="/"><span className="brand-mark">t</span> tripsphere</Link></header><section className="search-results"><h1>Choose a room before checkout.</h1><p>Search available stays and select a room to begin a reservation.</p><Link href="/">Return to exploring ↗</Link></section></main>;
}
