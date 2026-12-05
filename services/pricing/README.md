# Pricing service

FastAPI service for deterministic quote calculations. Prices use integer currency minor units; rates and intermediate calculations use `Decimal` with half-up rounding. This service is not an authority for inventory or reservation state.

`POST /v1/quote` applies seasonal and occupancy factors, discount, and tax. `POST /v1/cancellation-fee` returns a fee and refund from the free-cancellation boundary, proportional penalty, and fixed fee. The reservation API currently applies its simpler documented full-refund policy rather than calling this fee endpoint.

The search endpoints rank validated availability snapshots and aggregate destination summaries. Ranking weights are 40% relative nightly price (compared only within each currency), 35% guest rating (neutral 0.5 until reviewed), 15% available units (capped at five units), and 10% guest-capacity fit. Ties sort by candidate ID for deterministic output. Analytics aggregate only by destination and currency so unlike currencies are never averaged together.

Run with `python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt && uvicorn app.main:app --reload --port 8000`. API docs are available at `/docs`. Run checks with `pytest`.
