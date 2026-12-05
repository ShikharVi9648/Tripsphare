from decimal import Decimal
from typing import Optional
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, field_validator
from .pricing import cancellation_fee, quote

app = FastAPI(title="TripSphere Pricing and Search Ranking", version="1.0.0")

class QuoteRequest(BaseModel):
    nightly_minor_units: int = Field(ge=0)
    nights: int = Field(ge=1, le=365)
    occupancy: Decimal = Field(gt=0, le=1)
    seasonal_multiplier: Decimal = Field(gt=0, le=5)
    discount_rate: Decimal = Field(ge=0, le=1)
    tax_rate: Decimal = Field(ge=0, le=1)

class CancellationFeeRequest(BaseModel):
    total_minor_units: int = Field(ge=0)
    days_before_checkin: int = Field(ge=0, le=3650)
    free_cancellation_days: int = Field(ge=0, le=3650)
    penalty_rate: Decimal = Field(ge=0, le=1)
    fixed_fee_minor_units: int = Field(default=0, ge=0)

class Candidate(BaseModel):
    candidate_id: str = Field(min_length=1, max_length=100)
    city: str = Field(min_length=1, max_length=120)
    country_code: str = Field(min_length=2, max_length=2)
    nightly_minor_units: int = Field(ge=0)
    currency: str = Field(min_length=3, max_length=3)
    available_units: int = Field(ge=1)
    capacity: int = Field(ge=1)
    rating: Optional[Decimal] = Field(default=None, ge=0, le=5)
    review_count: int = Field(default=0, ge=0)

class RankRequest(BaseModel):
    guests: int = Field(ge=1, le=16)
    candidates: list[Candidate] = Field(min_length=1, max_length=500)

    @field_validator("candidates")
    @classmethod
    def unique_candidate_ids(cls, values):
        ids = [item.candidate_id for item in values]
        if len(ids) != len(set(ids)):
            raise ValueError("candidate_id values must be unique")
        return values

class DestinationAnalyticsRequest(BaseModel):
    candidates: list[Candidate] = Field(max_length=5000)

@app.get("/health/live")
def live():
    return {"status": "ok"}

@app.post("/v1/quote")
def create_quote(request: QuoteRequest):
    try:
        result = quote(**request.model_dump())
        return {key: (str(value) if isinstance(value, Decimal) else value) for key, value in result.__dict__.items()}
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

@app.post("/v1/cancellation-fee")
def calculate_cancellation_fee(request: CancellationFeeRequest):
    try:
        result = cancellation_fee(**request.model_dump())
        return {"cancellation_fee_minor_units": result,
                "refund_minor_units": request.total_minor_units - result}
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

@app.post("/v1/rank")
def rank_candidates(request: RankRequest):
    max_price_by_currency = {}
    for item in request.candidates:
        max_price_by_currency[item.currency.upper()] = max(max_price_by_currency.get(item.currency.upper(), 0), item.nightly_minor_units)
    ranked = []
    for item in request.candidates:
        max_price = max_price_by_currency[item.currency.upper()]
        price_score = Decimal(1) if max_price == 0 else Decimal(1) - Decimal(item.nightly_minor_units) / Decimal(max_price)
        review_score = (item.rating / Decimal(5)) if item.rating is not None and item.review_count > 0 else Decimal("0.5")
        availability_score = min(Decimal(item.available_units) / Decimal(5), Decimal(1))
        capacity_score = Decimal(1) if item.capacity >= request.guests else Decimal(0)
        score = price_score * Decimal("0.40") + review_score * Decimal("0.35") + availability_score * Decimal("0.15") + capacity_score * Decimal("0.10")
        signals = ["price" if price_score >= Decimal("0.5") else "price-premium",
                   "guest-rated" if item.rating is not None and item.review_count > 0 else "not-yet-reviewed",
                   "capacity-fit" if capacity_score else "capacity-mismatch"]
        ranked.append({"candidate_id": item.candidate_id, "score": round(float(score), 4), "signals": signals})
    ranked.sort(key=lambda value: (-value["score"], value["candidate_id"]))
    return {"results": ranked, "assumptions": {"price": 0.40, "rating": 0.35, "availability": 0.15, "capacity": 0.10}}

@app.post("/v1/destinations/analytics")
def destination_analytics(request: DestinationAnalyticsRequest):
    groups = {}
    for item in request.candidates:
        key = (item.country_code.upper(), item.city.strip(), item.currency.upper())
        groups.setdefault(key, []).append(item)
    summary = []
    for (country_code, city, currency), items in groups.items():
        rated = [item.rating for item in items if item.rating is not None and item.review_count > 0]
        summary.append({
            "country_code": country_code, "city": city, "listing_count": len(items),
            "average_nightly_minor_units": round(sum(item.nightly_minor_units for item in items) / len(items)),
            "currency": currency,
            "average_rating": round(float(sum(rated) / len(rated)), 2) if rated else None,
            "available_units": sum(item.available_units for item in items),
        })
    summary.sort(key=lambda row: (-row["listing_count"], row["country_code"], row["city"].casefold()))
    return {"destinations": summary}
