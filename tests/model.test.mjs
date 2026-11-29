import test from "node:test";
import assert from "node:assert/strict";
import { calculateRoom, toCents } from "../web/model.mjs";

const base = { birthYear: 1990, firstResidentYear: 2024, year: 2026, opening: null,
  rows: new Map(), residentNow: true, planned: 0 };

test("uses annual limits for eligible years including the CRA figure for 2027", () => {
  assert.equal(calculateRoom(base).room, 2100000);
  assert.equal(calculateRoom({ ...base, year: 2027 }).room, 2850000);
  assert.equal(calculateRoom({ ...base, birthYear: 2008 }).room, 700000);
});

test("full nonresident years skip annual room and withdrawals are credited the next year", () => {
  const rows = new Map([[2024, { contributions: 200000, withdrawals: 50000 }], [2025, { resident: false }], [2026, { withdrawals: 100000 }]]);
  const result = calculateRoom({ ...base, rows, planned: 10000, residentNow: false });
  assert.equal(result.room, 1250000);
  assert.equal(result.afterPlanned, 1240000);
  assert.equal(result.nextAddBack, 100000);
  assert.equal(result.eligible, false);
});

test("known opening room already includes calendar-year credits", () => {
  const result = calculateRoom({ ...base, opening: 108000, rows: new Map([[2026, { contributions: 110000 }]]) });
  assert.equal(result.room, -2000);
  assert.equal(result.excess, true);
  assert.equal(result.ledger[0].annual, null);
});

test("converts amounts without floating-point drift", () => {
  assert.equal(toCents("0.29"), 29);
  assert.throws(() => toCents("1.001"), /decimal/);
  assert.throws(() => toCents("-4"), /decimal/);
});
