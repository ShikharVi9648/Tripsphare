# Assessment 01 — Traveler journey

## Implemented

- Search form and result filters for destination, dates, guests, and price.
- Property detail and available room/rate display backed by the API.
- Room selection sends the chosen IDs and stay dates to checkout.
- Checkout can register or sign in, create a temporary hold, create the reservation, and choose a successful or failed sandbox payment.
- Confirmed travelers can view their itinerary at `/trips`, sign out, and cancel a future stay through the sandbox refund flow.
- Property managers can sign in at `/host`, create a property, add room capacity and add nightly rate plans; API owner checks tie those records to the authenticated manager.
- Browser calls use a same-origin allowlisted API proxy. The proxy keeps the short-lived access token in an HTTP-only, `SameSite=Lax` cookie and forwards it only to the API.

## Verification

- `pnpm test` passes 9 API tests and 5 web tests; 2 database tests skip without PostgreSQL variables. `pnpm lint`, `pnpm typecheck`, and `pnpm build` pass after adding checkout, itinerary, host portal, and proxy routes.
- PostgreSQL booking/concurrency tests have passed against a local PostgreSQL 16 instance in development; current environment has no database service.

## Remaining evidence and limitations

- Add browser screenshots and an end-to-end run covering registration through successful payment and the failed-payment path.
- Keyboard and screen-reader checks are not recorded yet.
- Portal screenshots, keyboard review, and browser end-to-end coverage remain to be captured.
- Payment is a sandbox choice; no payment provider or real card data is used.
