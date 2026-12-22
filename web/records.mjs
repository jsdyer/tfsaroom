// TFSA statement matching. Integer cents and civil dates throughout.
import { limits, toCents } from "./model.mjs";

export const maxRows = 2500;
export const maxBytes = 1_000_000;
export const firstYear = Number(Object.keys(limits)[0]);
export const lastYear = Number(Object.keys(limits).at(-1));
const header = "side,date,account,type,amount";
const annualHeader = "TFSA year,Statement contributions CAD,Statement withdrawals CAD";
const dollars = cents => (cents / 100).toFixed(2);

export function checkDate(value, requirePublishedYear = true) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value) throw Error("Use a real date in YYYY-MM-DD format.");
  const year = Number(value.slice(0, 4));
  if (year < firstYear || (requirePublishedYear && year > lastYear))
    throw Error(`Use a TFSA transaction year from ${firstYear} through ${lastYear}.`);
  return value;
}

export function entry({ side, date, account, type, amount }) {
  side = side.trim().toLowerCase();
  type = type.trim().toLowerCase();
  if (!["statement", "cra"].includes(side)) throw Error("Use statement or CRA for the source.");
  if (!["contribution", "withdrawal", "transfer"].includes(type))
    throw Error("Choose contribution, withdrawal or transfer.");
  date = checkDate(date.trim());
  account = account.trim().normalize("NFC").replace(/ +/g, " ");
  // Require a letter first to keep the exported nickname a plain spreadsheet cell.
  if (account && (!/^\p{L}[\p{L}\p{M}\d &.'’()/-]{0,39}$/u.test(account) || /\d{4}/.test(account)))
    throw Error("Use a short nickname starting with a letter, up to 40 characters. Omit account numbers.");
  const cents = toCents(amount);
  if (!cents) throw Error("Enter a positive amount. Use the type to identify a withdrawal.");
  return { side, date, account, type, cents };
}

// Blank account names are deliberately never paired. A matched group still
// requires review when either source repeats the same transaction.
export function compare(rows, through) {
  if (rows.length > maxRows) throw Error(`Use up to ${maxRows} rows in one worksheet.`);
  const year = Number(checkDate(through).slice(0, 4));
  const totals = () => ({ contribution: 0, withdrawal: 0 });
  const statement = totals(), cra = totals();
  const groups = new Map(), accounts = new Map();
  const items = rows.map((row, index) => {
    const item = { ...row, index, status: "unmatched", duplicate: false };
    if (!row.date.startsWith(String(year)) || row.date > through) {
      item.status = "outside";
    } else if (row.type === "transfer") {
      item.status = "transfer";
    } else {
      const nickname = row.account.toLowerCase();
      if (!accounts.has(nickname)) accounts.set(nickname, {
        name: row.account, statement: totals(), cra: totals(), unpaired: 0
      });
      accounts.get(nickname)[row.side][row.type] += row.cents;
      (row.side === "statement" ? statement : cra)[row.type] += row.cents;
      const key = JSON.stringify([nickname, row.date, row.type, row.cents]);
      if (!groups.has(key)) groups.set(key, { statement: [], cra: [] });
      groups.get(key)[row.side].push(item);
    }
    return item;
  });
  let pairs = 0, duplicates = 0;
  for (const group of groups.values()) {
    const both = [...group.statement, ...group.cra];
    if (group.statement.length > 1 || group.cra.length > 1) {
      for (const row of both) row.duplicate = true;
      duplicates++;
    }
    const n = both[0].account ? Math.min(group.statement.length, group.cra.length) : 0;
    for (let i = 0; i < n; i++) {
      const left = group.statement[i], right = group.cra[i];
      left.status = right.status = "matched";
      left.pair = right.index;
      right.pair = left.index;
    }
    pairs += n;
    accounts.get(both[0].account.toLowerCase()).unpaired += both.length - n * 2;
  }
  const count = s => items.filter(row => row.status === s).length;
  const unmatched = count("unmatched");
  const later = items.some(row => row.status === "outside" && row.date.startsWith(String(year)));
  const ready = !unmatched && pairs > 0 && !later && through.endsWith("-12-31");
  return { year, through, items, groups: [...accounts.values()], statement, cra, pairs, unmatched,
    duplicates, transfers: count("transfer"), outside: count("outside"), ready };
}

export function recordsCSV(rows) {
  return [header, ...rows.map(r => [r.side, r.date, r.account, r.type, dollars(r.cents)].join(","))].join("\r\n");
}

export function readRecords(text, defaultSide) {
  if (text.length > maxBytes) throw Error("Use a UTF-8 CSV no larger than 1 MB.");
  const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n|\r/);
  // Template columns never contain commas or embedded newlines. Accept
  // spreadsheet quoting around simple cells and reject other dialects.
  function cells(line) {
    return line.split(",").map(v => v.trim().replace(/^"([^"]*)"$/, "$1"));
  }
  const columns = cells(lines.shift()).join(",").toLowerCase();
  if (![header, header.slice(5)].includes(columns))
    throw Error("Use the template header. Remove all other columns, including personal identifiers.");
  const rows = [];
  for (const [i, line] of lines.entries()) {
    if (!line.trim()) continue;
    const values = cells(line);
    if (columns !== header) values.unshift(defaultSide || "");
    if (values.length !== 5) throw Error(`Line ${i + 2} has the wrong number of columns. Omit commas inside amounts and nicknames.`);
    const [side, date, account, type, amount] = values;
    try {
      rows.push(entry({ side, date, account, type, amount }));
    } catch (error) { throw Error(`Line ${i + 2} · ${error.message}`); }
    if (rows.length > maxRows) throw Error(`Use up to ${maxRows} rows.`);
  }
  if (!rows.length) throw Error("Add at least one transaction below the header.");
  return rows;
}

// Export only the statement amounts for a complete, reviewed year. This is an
// explicit replacement in the main calculator, never an additive import.
export function annualCSV(result, confirmedRepeats = false) {
  if (!result.ready || (result.duplicates && !confirmedRepeats)) throw Error("Check unresolved entries first.");
  const { contribution, withdrawal } = result.statement;
  if (Math.max(contribution, withdrawal) > 99999999999) throw Error("The annual total exceeds the calculator’s entry limit.");
  return annualHeader + "\r\n" + [result.year, dollars(contribution), dollars(withdrawal)].join(",");
}

export function readAnnual(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length !== 2 || lines[0] !== annualHeader) throw Error("Choose the one-year totals CSV from Compare records.");
  const fields = lines[1].split(",");
  if (fields.length !== 3 || !Object.hasOwn(limits, fields[0])) throw Error("Invalid TFSA totals year or columns.");
  return { year: Number(fields[0]), contributions: toCents(fields[1]), withdrawals: toCents(fields[2]) };
}
