# Assessment 06: FastAPI search and recommendation

## Current implementation

- Express `/api/v1/search` reads destination, date range, guest count, and optional nightly-price filters, and returns only room types with available capacity.
- The Next.js search results page calls the live API, displays ranked inventory, and exposes min/max price filters. Property detail fetches the selected property's current room/rate options for the chosen dates.
- Availability aggregation uses the same half-open date boundaries as reservation holds and excludes active holds and pending/confirmed reservations from sellable inventory.
- Express sends the filtered candidate snapshot to FastAPI `/v1/rank`. If ranking is unavailable, the search still returns available rooms ordered by price and declares `ranking: price_fallback` in response metadata.
- Express `/api/v1/destinations/analytics` sends available candidate snapshots to FastAPI `/v1/destinations/analytics`.
- The Python service ranks by relative price (40%), guest rating (35%), available units (15%), and guest-capacity fit (10%). Price comparisons are within the same currency only. Unreviewed inventory receives a neutral rating signal; ties are deterministic. Analytics group by destination and currency.

## Evidence

- PostgreSQL integration test confirmed a room appears in availability before a hold and disappears while that overlapping hold is active.
- FastAPI tests cover ranking order/weights, duplicate identifiers, invalid guest counts, and destination aggregation — **6 pricing/search tests passed**.
- API validation tests reject impossible dates and inverted price bounds.

## Remaining before acceptance

- Add measured query-plan/index evidence at realistic inventory volume.
- End-to-end test the Express-to-FastAPI HTTP call and fallback path.
- Add optional amenities, property-rating data, and more filters once those source fields are modeled.
- Run and attach CI evidence and demonstration screenshots.

Search uses the database as its source of truth; FastAPI ranks snapshots and does not own authoritative availability.
