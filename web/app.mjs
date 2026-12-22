import { calculateRoom, limits, toCents } from "./model.mjs";

const get = id => document.getElementById(id);
const form = get("calculator");
const ledger = get("ledger");
const yearSelect = get("year");
const values = new Map();
const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
const format = cents => money.format(cents / 100);
const columns = ["Year", "Carry-in CAD", "Annual limit CAD", "Withdrawal add-back CAD", "Contributions CAD", "Withdrawals CAD", "Estimated remaining CAD"];
let displayedYears = "";
let current;

for (const year of Object.keys(limits).reverse()) yearSelect.add(new Option(year, year));
yearSelect.value = String(Math.min(new Date().getFullYear(), Number(yearSelect.options[0].value)));

function makeField(year, field, type, defaultValue, label) {
  const input = document.createElement("input");
  input.type = type;
  input.setAttribute("aria-label", `${year} ${label}`);
  if (type === "checkbox") input.checked = defaultValue;
  else { input.inputMode = "decimal"; input.value = defaultValue; input.placeholder = "0.00"; }
  input.addEventListener("input", () => {
    const row = values.get(year) ?? {};
    row[field] = type === "checkbox" ? input.checked : input.value;
    values.set(year, row);
  });
  return input;
}

function showRows(years, openingMode) {
  const signature = `${openingMode}:${years.join(",")}`;
  if (signature === displayedYears) return;
  displayedYears = signature;
  ledger.replaceChildren();
  get("find").replaceChildren(new Option("Choose a year", ""));
  get("find").disabled = years.length < 2;
  for (const year of years) {
    get("find").add(new Option(year, year));
    const y = ledger.insertRow();
    const label = document.createElement("th");
    label.scope = "row";
    label.textContent = year;
    y.append(label);
    const row = values.get(year) ?? {};
    const resident = makeField(year, "resident", "checkbox", row.resident ?? true, "resident during year");
    resident.disabled = openingMode;
    y.insertCell().append(resident);
    y.insertCell().append(makeField(year, "contributions", "text", row.contributions ?? "", "contributions in Canadian dollars"));
    y.insertCell().append(makeField(year, "withdrawals", "text", row.withdrawals ?? "", "withdrawals in Canadian dollars"));
    y.insertCell().id = `room-${year}`;
    ["Resident", "Contributed", "Withdrew", "Room after contributions"].forEach((name, i) => {
      y.cells[i + 1].dataset.label = name;
    });
  }
}

get("find").addEventListener("change", event => {
  const cell = get("room-" + event.target.value);
  if (!cell) return;
  cell.parentElement.querySelector('input[type="text"]').focus({preventScroll:true});
  cell.parentElement.scrollIntoView({block:"center"});
  event.target.value = "";
});

function statement(entry) {
  if (!entry) return;
  get("statement").textContent = entry.year + " · Room calculation";
  const parts = entry.annual === null
    ? [["January 1 room", entry.carry]]
    : [["Carry-in", entry.carry], ["Annual limit applied", entry.annual],
       ["Withdrawal add-back", entry.addBack]];
  parts.push(["Contributions", -entry.contributions || 0]);
  for (const [title, amount] of parts) {
    const term = document.createElement("dt");
    const value = document.createElement("dd");
    term.textContent = title;
    value.textContent = format(amount);
    get("breakdown").append(term, value);
  }
}

function render() {
  const year = Number(yearSelect.value);
  const birthYear = get("birth").valueAsNumber;
  const firstResidentYear = get("residence").valueAsNumber;
  const openingMode = get("basis").value === "opening";
  get("opening-field").hidden = !openingMode;
  current = null;
  get("breakdown").replaceChildren();
  get("statement").textContent = "Current estimate";
  get("download").disabled = true;
  try {
    if (!get("birth").validity.valid || !get("residence").validity.valid) throw new Error("Enter both years between 1900 and 2027.");
    const start = Math.max(2009, birthYear + 18, firstResidentYear);
    const years = Array.from({ length: Math.max(0, year - (openingMode ? year : start) + 1) }, (_, i) => year - i);
    showRows(years, openingMode);
    const rows = new Map(years.map(y => {
      const row = values.get(y) ?? {};
      return [y, { resident: row.resident ?? true, contributions: toCents(row.contributions || "0"), withdrawals: toCents(row.withdrawals || "0") }];
    }));
    const planned = toCents(get("planned").value || "0");
    current = calculateRoom({ birthYear, year, firstResidentYear, rows, residentNow: get("resident-now").checked, planned,
      opening: openingMode ? toCents(get("opening").value || "0") : null });
    for (const row of current.ledger) get(`room-${row.year}`).textContent = format(row.room);
    if (current.eligible) statement(current.ledger.at(-1));
    const title = document.createElement("strong");
    title.textContent = current.eligible ? `${format(Math.max(0, current.room))} estimated available in ${year}` : `No eligible contribution under the entered age or residency details`;
    const note = document.createElement("p");
    note.textContent = current.excess
      ? "At least one year ends with excess contributions. Reconcile the transaction dates before relying on the estimate or next-year add-back."
      : `${format(current.nextAddBack)} in entered withdrawals would be added back on January 1, ${year + 1}, subject to CRA rules.`;
    get("summary").replaceChildren(title, note);
    if (planned && current.eligible) {
      const plan = document.createElement("p");
      plan.textContent = current.afterPlanned < 0
        ? `That deposit would put you ${format(-current.afterPlanned)} over the calculated room.`
        : `Estimated room after the planned deposit: ${format(current.afterPlanned)}.`;
      get("summary").append(plan);
    }
    get("download").disabled = !current.ledger.length;
    get("status").textContent = "";
  } catch (error) {
    for (const cell of ledger.querySelectorAll("td[id]")) cell.textContent = "";
    get("status").textContent = error.message;
    get("summary").textContent = "Correct the entries to calculate your estimate.";
  }
}

form.addEventListener("submit", event => event.preventDefault());
form.addEventListener("input", event => {
  if (event.target.id !== "find") render();
});
get("reset").addEventListener("click", () => {
  HTMLFormElement.prototype.reset.call(form);
  yearSelect.value = String(Math.min(new Date().getFullYear(), Number(yearSelect.options[0].value)));
  values.clear();
  displayedYears = "";
  render();
});
get("download").addEventListener("click", () => {
  if (!current) return;
  const dollars = cents => cents === null ? "" : (cents / 100).toFixed(2);
  const lines = current.ledger.map(row => [row.year, ...[row.carry, row.annual, row.addBack, row.contributions, row.withdrawals, row.room].map(dollars)].join(","));
  const url = URL.createObjectURL(new Blob([[columns.join(","), ...lines].join("\n")], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "tfsa-room.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
render();
if (document.body.dataset.workedExample) {
  yearSelect.value = "2026";
  get("basis").value = "opening";
  get("opening").value = "7000";
  values.set(2026, { contributions: "2000", withdrawals: "1000" });
  render();
}

// Import is opt-in. Never combine statement totals with matching CRA entries.
// Editing any annual field cancels a pending replacement to keep previews exact.
if (get("annual-import")) {
  const fileInput = get("totals-file");
  const preview = get("preview");
  let pending = null;
  let version = 0;
  function clearPreview(message = "") {
    version++;
    pending = null;
    fileInput.value = "";
    get("apply").hidden = get("discard-import").hidden = true;
    preview.textContent = message;
  }
  function reveal() {
    if (location.hash === "#annual-import") get("annual-import").open = true;
  }
  reveal();
  window.addEventListener("hashchange", reveal);
  form.addEventListener("input", event => {
    if (event.target !== fileInput) clearPreview();
  });
  get("reset").addEventListener("click", () => clearPreview());
  get("discard-import").onclick = () => clearPreview("No amounts changed.");
  fileInput.onchange = async () => {
    const file = fileInput.files[0];
    clearPreview();
    const ticket = version;
    if (!file) return;
    try {
      if (file.size > 512) throw Error("Choose the small one-year totals CSV, not a transaction list.");
      const { readAnnual } = await import("./records.mjs");
      const next = readAnnual(await file.text());
      if (ticket !== version) return;
      if (!get("room-" + next.year) || !current) {
        throw Error("Check the ledger inputs. Make " + next.year + " visible before selecting this file again.");
      }
      const old = current.ledger.find(row => row.year === next.year);
      preview.textContent = next.year + " · Contributions will change from " + format(old.contributions) +
        " to " + format(next.contributions) + " and withdrawals from " + format(old.withdrawals) +
        " to " + format(next.withdrawals) + ". Verify the source and year before replacing both amounts.";
      pending = next;
      get("apply").textContent = "Replace " + next.year + " amounts";
      get("apply").hidden = get("discard-import").hidden = false;
    } catch (e) {
      if (ticket === version) clearPreview(e.message);
    }
  };
  get("apply").onclick = () => {
    if (!pending) return;
    const { year, contributions, withdrawals } = pending;
    const row = values.get(year) ?? {};
    values.set(year, { ...row, contributions: (contributions / 100).toFixed(2), withdrawals: (withdrawals / 100).toFixed(2) });
    displayedYears = "";
    render();
    clearPreview("Updated " + year + " with the statement amounts. Other years are unchanged.");
    const cell = get("room-" + year);
    cell.parentElement.querySelector('input[type="text"]').focus({ preventScroll:true });
    cell.scrollIntoView({block:"center"});
  };
}
