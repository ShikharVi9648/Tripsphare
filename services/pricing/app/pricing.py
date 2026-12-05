from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP


@dataclass(frozen=True)
class Quote:
    nightly_minor_units: int
    nights: int
    subtotal_minor_units: int
    discount_minor_units: int
    tax_minor_units: int
    total_minor_units: int


def quote(*, nightly_minor_units: int, nights: int, occupancy: Decimal = Decimal("1"),
          seasonal_multiplier: Decimal = Decimal("1"), discount_rate: Decimal = Decimal("0"),
          tax_rate: Decimal = Decimal("0")) -> Quote:
    if nightly_minor_units < 0 or nights < 1:
        raise ValueError("nightly price must be non-negative and nights must be positive")
    if not Decimal("0") < occupancy <= Decimal("1"):
        raise ValueError("occupancy must be greater than 0 and at most 1")
    if seasonal_multiplier <= 0 or not Decimal("0") <= discount_rate <= Decimal("1") or not Decimal("0") <= tax_rate <= Decimal("1"):
        raise ValueError("rates must be within their supported ranges")
    money = lambda value: int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    base = Decimal(nightly_minor_units * nights) * seasonal_multiplier * occupancy
    subtotal = money(base)
    discount = money(Decimal(subtotal) * discount_rate)
    tax = money(Decimal(subtotal - discount) * tax_rate)
    return Quote(nightly_minor_units, nights, subtotal, discount, tax, subtotal - discount + tax)


def cancellation_fee(*, total_minor_units: int, days_before_checkin: int, free_cancellation_days: int,
                    penalty_rate: Decimal = Decimal("0"), fixed_fee_minor_units: int = 0) -> int:
    if total_minor_units < 0 or days_before_checkin < 0 or free_cancellation_days < 0 or fixed_fee_minor_units < 0:
        raise ValueError("amounts and day counts must be non-negative")
    if not Decimal("0") <= penalty_rate <= Decimal("1"):
        raise ValueError("penalty rate must be between 0 and 1")
    if days_before_checkin >= free_cancellation_days:
        return 0
    variable = (Decimal(total_minor_units) * penalty_rate).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    return min(total_minor_units, fixed_fee_minor_units + int(variable))
