import assert from "node:assert/strict";
import { test } from "node:test";
import { validateSearch } from "./validation.js";

test("accepts valid destination, calendar dates and guest count", () => {
  assert.equal(validateSearch({ destination: " Bali ", checkIn: "2027-01-10", checkOut: "2027-01-15", guests: "2" }).valid, true);
});
test("rejects reversed, impossible and malformed dates", () => {
  for (const [checkIn, checkOut] of [["2027-02-30", "2027-03-03"], ["2027-04-10", "2027-04-09"], ["10/04/2027", "2027-04-12"]]) {
    assert.equal(validateSearch({ destination: "Bali", checkIn, checkOut }).valid, false);
  }
});
test("rejects blank destination and out-of-range guest count", () => {
  assert.equal(validateSearch({ destination: " ", checkIn: "2027-01-10", checkOut: "2027-01-12", guests: "2" }).valid, false);
  assert.equal(validateSearch({ destination: "Bali", checkIn: "2027-01-10", checkOut: "2027-01-12", guests: "17" }).valid, false);
});
