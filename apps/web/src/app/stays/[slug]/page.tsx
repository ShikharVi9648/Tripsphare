import Link from "next/link";
import { formatMinorMoney } from "@/lib/money";

type Params = { slug: string };
type Query = { checkIn?: string; checkOut?: string; guests?: string };
type PropertyData = {
  property: { id: string; name: string; description: string; city: string; country_code: string; timezone: string };
  rooms: { room_type_id: string; room_type: string; capacity: number; rate_plan_id: string; rate_plan: string; currency: string; nightly_minor_units: number; available_units: number }[];
};
function validDate(value?: string) { if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const parsed = new Date(`${value}T00:00:00Z`); return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value; }

export default async function StayPage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<Query> }) {
  const { slug: propertyId } = await params;
  const query = await searchParams;
  const guests = Number(query.guests ?? "2");
  const queryValid = validDate(query.checkIn) && validDate(query.checkOut) && query.checkOut! > query.checkIn! && Number.isInteger(guests) && guests > 0 && guests <= 16;
  let listing: PropertyData | null = null;
  let unavailable = false;
  if (queryValid) {
    try {
      const base = process.env.API_BASE_URL ?? "http://localhost:4000/api/v1";
      const url = new URL(`${base.replace(/\/$/, "")}/properties/${encodeURIComponent(propertyId)}`);
      url.searchParams.set("checkIn", query.checkIn!);
      url.searchParams.set("checkOut", query.checkOut!);
      url.searchParams.set("guests", String(guests));
      const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(2500) });
      if (response.status === 404) listing = null;
      else if (!response.ok) unavailable = true;
      else listing = (await response.json() as { data: PropertyData }).data;
    } catch { unavailable = true; }
  }
  return <main className="search-page"><header className="topbar"><Link className="brand" href="/"><span className="brand-mark">t</span> tripsphere</Link><Link className="host-link" href="/">Back to search</Link></header>
    {!queryValid ? <section className="search-results"><h1>Choose travel dates first.</h1><p>Search availability needs valid check-in and check-out dates.</p><Link href="/">Return to exploring ↗</Link></section> : unavailable ? <section className="search-results"><h1>We couldn't load that stay.</h1><p>Check that the TripSphere API and database are running.</p><Link href="/">Return to exploring ↗</Link></section> : !listing ? <section className="search-results"><h1>We couldn't find that stay.</h1><Link href="/">Return to exploring ↗</Link></section> : <article className="property-detail"><p className="eyebrow">{listing.property.city}, {listing.property.country_code}</p><h1>{listing.property.name}</h1><div className="property-art sand">⌂</div><div className="property-copy"><div><h2>A stay with a story.</h2><p>{listing.property.description || "A thoughtfully hosted stay."}</p><p><a href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(`${listing.property.city}, ${listing.property.country_code}`)}`} target="_blank" rel="noreferrer">View this location on OpenStreetMap ↗</a></p><p>{query.checkIn} to {query.checkOut} · {guests} guest{guests === 1 ? "" : "s"}</p><h2>Choose a room</h2>{listing.rooms.length === 0 ? <p>No rooms are available for these dates and guest count.</p> : listing.rooms.map((room) => <section className="room-option" key={`${room.room_type_id}-${room.rate_plan_id}`}><h3>{room.room_type}</h3><p>{room.rate_plan} · up to {room.capacity} guests · {room.available_units} available</p><p className="price"><strong>{formatMinorMoney(room.nightly_minor_units, room.currency)}</strong> per night</p><Link className="room-book" href={`/checkout?roomTypeId=${room.room_type_id}&ratePlanId=${room.rate_plan_id}&checkIn=${query.checkIn}&checkOut=${query.checkOut}&guests=${guests}`}>Reserve this room ↗</Link></section>)}</div><aside><span>Dates selected</span><strong>{guests} guest{guests === 1 ? "" : "s"}</strong><span>{query.checkIn} → {query.checkOut}</span><p>Sign in or create a traveler account to hold this room for 10 minutes.</p></aside></div></article>}
    <footer><Link className="brand" href="/"><span className="brand-mark">t</span> tripsphere</Link><span>Room availability is checked live</span></footer></main>;
}
