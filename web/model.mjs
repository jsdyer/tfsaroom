// CRA annual limits, in Canadian dollars. The 2027 amount is from the CRA indexation table.
export const limits = Object.freeze({
  2009: 5000, 2010: 5000, 2011: 5000, 2012: 5000, 2013: 5500, 2014: 5500,
  2015: 10000, 2016: 5500, 2017: 5500, 2018: 5500, 2019: 6000, 2020: 6000,
  2021: 6000, 2022: 6000, 2023: 6500, 2024: 7000, 2025: 7000, 2026: 7000, 2027: 7500,
});

export function toCents(text) {
  const value = String(text).trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value)) throw new Error("Enter dollar amounts with up to two decimal places.");
  const [dollars, cents = ""] = value.split(".");
  return Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
}

export function calculateRoom({ birthYear, year, firstResidentYear, rows, opening, residentNow, planned }) {
  const firstYear = Math.max(2009, birthYear + 18, firstResidentYear);
  let room = opening ?? 0;
  let nextAddBack = 0;
  const ledger = [];
  for (let y = opening === null ? firstYear : year; y <= year; y++) {
    const { resident = true, contributions = 0, withdrawals = 0 } = rows.get(y) ?? {};
    const annual = resident && y >= firstYear ? limits[y] * 100 : 0;
    const carry = room;
    const addBack = nextAddBack;
    room += addBack + (opening === null ? annual : 0) - contributions;
    // Excess-removal amounts do not earn new next-year room. Annual totals cannot
    // establish the transaction ordering, so withhold that projection for review.
    nextAddBack = withdrawals;
    ledger.push({ year: y, carry, annual: opening === null ? annual : null, addBack, contributions, withdrawals, room });
  }
  const excess = ledger.some(row => row.room < 0);
  return { room, afterPlanned: room - planned, nextAddBack, excess, eligible: residentNow && year >= firstYear, ledger };
}
