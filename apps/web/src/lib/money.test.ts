import assert from "node:assert/strict";
import { test } from "node:test";
import { formatMinorMoney } from "./money";

test("formats zero-decimal currencies using their ISO minor-unit exponent", () => {
  assert.match(formatMinorMoney(850000, "IDR"), /850,000/);
});

test("formats two-decimal currencies from minor units", () => {
  assert.match(formatMinorMoney(680000, "INR"), /6,800\.00/);
  assert.match(formatMinorMoney(1525, "USD"), /15\.25/);
});
