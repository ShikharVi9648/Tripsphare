import Link from "next/link";
import { validateSearch } from "./validation";
import { formatMinorMoney } from "@/lib/money";

type Params = { destination?: string; checkIn?: string; checkOut?: string; guests?: string; minPrice?: string; maxPrice?: string };
type RoomOption = {
  property_id: string; property_name: string; city: string; country_code: string; room_type: string;
  rate_plan: string; currency: string; nightly_minor_units: number; available_units: number;
  capacity: number; rankingScore: number | null; rankingSignals: string[] | null;
};

export default async function SearchPage({ searchParams }: { searchParams: Promise<Params> }) {
  const query = await searchParams;
  const search = validateSearch(query);
  const { destination, checkIn, checkOut, guests, valid } = search;
  const minPrice = query.minPrice ? Number(query.minPrice) : undefined;
  const maxPrice = query.maxPrice ? Number(query.maxPrice) : undefined;
  const filtersValid = (minPrice === undefined || (Number.isInteger(minPrice) && minPrice >= 0))
    && (maxPrice === undefined || (Number.isInteger(maxPrice) && maxPrice >= 0))
    && (minPrice === undefined || maxPrice === undefined || minPrice <= maxPrice);
  let results: RoomOption[] = [];
  let serviceUnavailable = false;
  if (valid && filtersValid) {
    const params = new URLSearchParams({ destination, checkIn, checkOut, guests: String(guests) });
    if (minPrice !== undefined) params.set("minPrice", String(minPrice));
    if (maxPrice !== undefined) params.set("maxPrice", String(maxPrice));
    try {
      const base = process.env.API_BASE_URL ?? "http://localhost:4000/api/v1";
      const response = await fetch(`${base.replace(/\/$/, "")}/search?${params}`, { cache: "no-store", signal: AbortSignal.timeout(2500) });
      if (!response.ok) serviceUnavailable = response.status >= 500;
      else results = ((await response.json()) as { data: RoomOption[] }).data;
    } catch { serviceUnavailable = true; }
  }
  return <main className="search-page"><header className="topbar"><Link className="brand" href="/"><span className="brand-mark">t</span> tripsphere</Link><Link className="host-link" href="/">Back to home</Link></header><section className="search-results"><p className="eyebrow">YOUR NEXT CHAPTER</p><h1>Find a place to land.</h1>
    {!valid || !filtersValid ? <div className="notice"><strong>Check your search details.</strong><p>Choose real dates in order, a destination, 1–16 guests, and a valid optional price range.</p><Link href="/">Update your search ↗</Link></div> : <><p className="results-summary">Available stays near <strong>{destination}</strong>{` · ${checkIn} to ${checkOut} · ${guests} guest${guests === 1 ? "" : "s"}`}</p><form action="/search" className="price-filters"><input type="hidden" name="destination" value={destination}/><input type="hidden" name="checkIn" value={checkIn}/><input type="hidden" name="checkOut" value={checkOut}/><input type="hidden" name="guests" value={guests}/><label>Minimum nightly price (minor units)<input aria-label="Minimum nightly price in minor currency units" type="number" name="minPrice" min="0" defaultValue={query.minPrice} placeholder="No minimum"/></label><label>Maximum nightly price (minor units)<input aria-label="Maximum nightly price in minor currency units" type="number" name="maxPrice" min="0" defaultValue={query.maxPrice} placeholder="No maximum"/></label><button type="submit">Apply price filters</button></form>{serviceUnavailable ? <div className="notice"><strong>Search is temporarily unavailable.</strong><p>Check that the TripSphere API and PostgreSQL are running, then try again.</p></div> : results.length === 0 ? <div className="notice"><strong>No available stays match those details.</strong><p>Try another destination or date range.</p></div> : <div className="result-list">{results.map((stay) => <article className="result-card" key={`${stay.property_id}-${stay.room_type}-${stay.rate_plan}`}><Link href={`/stays/${stay.property_id}?checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}&guests=${guests}`} className="result-image sand" aria-label={`View ${stay.property_name}`}><span>⌂</span></Link><div><p className="eyebrow">{stay.city}, {stay.country_code}</p><h2><Link href={`/stays/${stay.property_id}?checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}&guests=${guests}`}>{stay.property_name}</Link></h2><p>{stay.room_type} · {stay.rate_plan} · up to {stay.capacity} guests</p><p className="price"><strong>{formatMinorMoney(stay.nightly_minor_units, stay.currency)}</strong> night · {stay.available_units} available</p>{stay.rankingSignals && <span className="stay-sub">Matched on {stay.rankingSignals.join(" · ")}</span>}</div></article>)}</div>}</>}
  </section><footer><Link className="brand" href="/"><span className="brand-mark">t</span> tripsphere</Link><span>Availability is checked from current inventory</span></footer></main>;
}
