from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def candidate(identifier, price, rating, units=2, capacity=2):
    return {"candidate_id": identifier, "city": "Test City", "country_code": "US",
            "nightly_minor_units": price, "currency": "USD", "available_units": units,
            "capacity": capacity, "rating": rating, "review_count": 10 if rating is not None else 0}

def test_ranking_orders_candidates_by_documented_signal_weights():
    response = client.post("/v1/rank", json={"guests": 2, "candidates": [candidate("b", 20000, 5), candidate("a", 10000, 4)]})
    assert response.status_code == 200
    body = response.json()
    assert body["results"][0]["candidate_id"] == "a"
    assert body["assumptions"] == {"price": 0.4, "rating": 0.35, "availability": 0.15, "capacity": 0.1}

def test_rank_rejects_duplicate_ids_and_invalid_guest_counts():
    assert client.post("/v1/rank", json={"guests": 2, "candidates": [candidate("a", 100, 4), candidate("a", 100, 4)]}).status_code == 422
    assert client.post("/v1/rank", json={"guests": 0, "candidates": [candidate("a", 100, 4)]}).status_code == 422

def test_destination_analytics_aggregates_without_revealing_personal_data():
    response = client.post("/v1/destinations/analytics", json={"candidates": [candidate("a", 10000, 4.5), candidate("b", 20000, None)]})
    assert response.status_code == 200
    row = response.json()["destinations"][0]
    assert row["listing_count"] == 2
    assert row["average_nightly_minor_units"] == 15000
    assert row["average_rating"] == 4.5
    assert row["available_units"] == 4
