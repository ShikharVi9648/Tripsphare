# Assessment 05: Python pricing engine

## Current evidence

- Pricing logic lives in `services/pricing/app/pricing.py`; the FastAPI endpoint is `POST /v1/quote`.
- Cancellation fee calculation is exposed at `POST /v1/cancellation-fee` and applies a configurable free-cancellation boundary, proportional penalty, and fixed fee.
- Monetary values use integer minor units. Seasonal and occupancy factors, discounts, and tax use `Decimal`; rounding is explicit (`ROUND_HALF_UP`).
- Validation run: `python3 -m pytest -q` from `services/pricing` — **7 passed** (pricing, cancellation fees, ranking, and analytics tests).
- Covered cases: sample arithmetic, invalid negative nightly price, and invalid zero-night stay.

## Remaining before acceptance

- Integrate the pricing cancellation-fee result with the reservation cancellation transaction; the booking API currently uses its documented full-refund educational policy.
- API request/response example and endpoint validation tests.
- A small reproducible correctness/performance benchmark.
- Decision note for order of seasonal factor, occupancy factor, discount, and tax, with currency-specific precision limitations.
- Demo evidence linked from the final submission.

This evidence is partial and does not claim Assessment 05 is complete.
