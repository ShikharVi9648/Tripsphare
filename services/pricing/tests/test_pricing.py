from decimal import Decimal
import pytest
from app.pricing import cancellation_fee, quote

def test_quote_uses_minor_units_and_explicit_rounding():
    result = quote(nightly_minor_units=10001, nights=3, occupancy=Decimal("1"),
                   seasonal_multiplier=Decimal("1.1"), discount_rate=Decimal("0.1"), tax_rate=Decimal("0.08"))
    assert result.subtotal_minor_units == 33003
    assert result.discount_minor_units == 3300
    assert result.tax_minor_units == 2376
    assert result.total_minor_units == 32079

@pytest.mark.parametrize("kwargs", [{"nightly_minor_units": -1, "nights": 1}, {"nightly_minor_units": 10, "nights": 0}])
def test_rejects_invalid_quote_inputs(kwargs):
    with pytest.raises(ValueError):
        quote(**kwargs)

def test_cancellation_fee_respects_free_cancellation_boundary_and_caps_at_total():
    assert cancellation_fee(total_minor_units=10000, days_before_checkin=3,
                            free_cancellation_days=2, penalty_rate=Decimal("0.25")) == 0
    assert cancellation_fee(total_minor_units=10000, days_before_checkin=1,
                            free_cancellation_days=2, penalty_rate=Decimal("0.25"),
                            fixed_fee_minor_units=500) == 3000
    assert cancellation_fee(total_minor_units=10000, days_before_checkin=0,
                            free_cancellation_days=2, penalty_rate=Decimal("1"),
                            fixed_fee_minor_units=5000) == 10000
