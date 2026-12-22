import { entry, compare, recordsCSV, readRecords, annualCSV, checkDate,
  firstYear, lastYear, maxBytes, maxRows } from "./records.mjs";

const $ = id => document.getElementById(id);
const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
const cad = cents => money.format(cents / 100);
const signed = cents => (cents > 0 ? "+" : "") + cad(cents);
const source = { statement: "Statement", cra: "CRA" };
const types = { contribution: "Contribution", withdrawal: "Withdrawal", transfer: "Direct transfer" };
const plural = (n, item, many = item + "s") => n + " " + (n === 1 ? item : many);
function today() {
  const local = new Date();
  return [local.getFullYear(), local.getMonth() + 1, local.getDate()].map(n => String(n).padStart(2,"0")).join("-");
}
function selectPeriod(date) {
  // Follow the first list’s most recent year only if the user has not chosen a cutoff.
  if (periodSet || rows.length) return;
  const year = date.slice(0,4);
  $("through").value = year === today().slice(0,4) ? today() : year + "-12-31";
}
const fields = ["side", "date", "account", "type", "amount"];
const sample = [
  ["statement", "2025-01-14", "Coast", "contribution", "500"],
  ["statement", "2025-01-14", "Grove", "contribution", "500"],
  ["statement", "2025-05-09", "Coast", "withdrawal", "200"],
  ["statement", "2025-10-22", "Grove", "transfer", "3000"],
  ["cra", "2025-01-14", "Coast", "contribution", "500"],
  ["cra", "2025-05-09", "Coast", "withdrawal", "200"],
  ["cra", "2025-01-14", "Grove", "contribution", "500"]
].map(([side, date, account, type, amount]) => entry({side, date, account, type, amount}));
let demo, rows, result, corrected, editing, deleted;
let shown = 30, loading = 0, periodSet = false;

const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const name = row => row.account || "Unknown account";
function saveFile(text, filename) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}
function describe(r) {
  const { statement: s, cra: c, unmatched, pairs, duplicates, year } = r;
  const difference = s.contribution - c.contribution;
  const missing = r.items.find(item => item.status === "unmatched");
  if (!pairs && !unmatched) return ["No entries to compare", r.outside
    ? "Adjust the cutoff to include your transaction dates. Each comparison covers one calendar year."
    : "Add statement and CRA entries for the same year. Qualifying direct transfers are excluded."];
  if (!unmatched) return [duplicates ? "Review repeated entries" : "The entries match",
    duplicates ? "Both lists agree, including repeats. Check each one against your statements."
      : "Each contribution and withdrawal has a partner. Verify that both lists cover all your TFSAs before relying on either."];
  const headline = difference ? (difference > 0 ? "Statements show " : "CRA shows ") +
    cad(Math.abs(difference)) + " more in deposits"
    : s.withdrawal !== c.withdrawal ? "Withdrawal totals differ" : "Equal totals, different entries";
  if (unmatched === 1) return [headline, name(missing) + " · " + cad(missing.cents) + " " +
    types[missing.type].toLowerCase() + " on " + missing.date + (missing.side === "statement"
      ? " appears only on your statement." : " appears only on the CRA summary.")];
  return [headline, unmatched + " unpaired entries in " + year +
    ". Check nicknames, dates and amounts on both sides before changing a row."];
}

function renderTotals() {
  const { year, through, pairs, unmatched, transfers, outside, duplicates, statement, cra } = result;
  $("period").textContent = (demo ? "Example · " : "") + year + "-01-01 to " + through + " · CAD";
  const [headline, reason] = describe(result);
  $("headline").textContent = headline;
  $("reason").textContent = reason;
  $("verdict").classList.toggle("balanced", !!pairs && !duplicates && !unmatched);
  $("matrix").replaceChildren();
  const diffs = [
    ["", "Statement", "CRA", "Difference"],
    ...["contribution","withdrawal"].map(k => [types[k] + "s", cad(statement[k]), cad(cra[k]), signed(statement[k] - cra[k])])
  ];
  for (const [i, values] of diffs.entries()) {
    const group = el("div", "", "line");
    for (const [j, value] of values.entries()) {
      const cell = el(i && j ? "strong" : "span", value);
      if (i && j) {
        cell.dataset.label = diffs[0][j];
        cell.prepend(el("span", diffs[0][j] + " ", "audible"));
      }
      if (i && j === 3 && value !== cad(0)) cell.className = "different";
      group.append(cell);
    }
    $("matrix").append(group);
  }
  $("tally").textContent = [plural(pairs,"matched pair"), plural(unmatched,"unpaired row"),
    plural(transfers,"transfer") + " excluded", outside + " outside period"].join(" · ");
  const checked = $("checked").value;
  let timing = "CRA check date unknown. Recent activity can be absent from the summary.";
  if (checked) {
    timing = "CRA checked " + checked + ". " + (checked < through
      ? "The CRA check predates your cutoff. Review entries after this date separately."
      : checked <= year + "-12-31"
        ? "Current-year transactions usually appear the following spring."
        : "Check that the prior-year update has been processed for every issuer.");
  }
  $("timing").textContent = timing;
}

function renderAccounts() {
  const list = $("issuers");
  list.replaceChildren();
  for (const group of result.groups) {
    const card = el("div", "", "account");
    card.append(el("b", group.name || "Unknown account"), el("span", group.unpaired + " unpaired"));
    for (const type of ["contribution", "withdrawal"]) {
      const delta = group.statement[type] - group.cra[type];
      card.append(el("span", types[type] + "s " + signed(delta), delta ? "different" : ""));
    }
    list.append(card);
  }
  $("accounts").hidden = !result.groups.length;
  $("by-account").hidden = $("accounts").hidden;
}

function status(item) {
  if (item.status === "outside") return "Outside period";
  if (item.status === "transfer") return "Excluded";
  if (!item.account) return "Add nickname";
  if (item.status === "matched") return "Paired with #" + (item.pair + 1);
  return item.side === "statement" ? "Statement only" : "CRA only";
}

function rowAction(label, item, action) {
  const button = el("button", label, "outline");
  button.type = "button";
  button.setAttribute("aria-label", label + " row " + (item.index + 1));
  button.onclick = () => action(item);
  return button;
}
function renderRows(print = false) {
  if (!result) return;
  const filter = $("filter").value, account = $("choose").value, origin = $("origin").value;
  const issue = item => item.duplicate || item.status === "unmatched";
  const sorted = result.items.filter(item => print ? item.status !== "outside" :
    (!origin || origin === item.side) && (!account || (item.account.toLowerCase() || "-") === account) &&
    (filter === "all" || (filter === "issues" ? issue(item) : item.status === filter)))
    .sort((a,b) => Number(issue(b)) - Number(issue(a)) || a.date.localeCompare(b.date) || a.index - b.index);
  const display = print ? sorted : sorted.slice(0, shown);
  $("visible-count").textContent = print ? plural(display.length, "row") + " in this comparison" :
    display.length + " of " + sorted.length + " rows shown · Review items first. Filters leave totals unchanged.";
  const notes = [];
  if (result.duplicates) notes.push(plural(result.duplicates, "repeated group") + ". Both totals include repeat entries. Check before removing any.");
  if (result.unmatched && result.items.some(item => !item.account && item.status === "unmatched"))
    notes.push("Blank nicknames never match. Verify the issuer before editing.");
  $("review-note").textContent = notes.join(" ");
  $("more").hidden = display.length >= sorted.length;
  const list = $("rows");
  list.replaceChildren();
  for (const row of display) {
    const item = el("div", "", "tx " + (issue(row) ? "check" : row.status));
    const badge = el("div", status(row), "flag");
    if (row.duplicate) badge.append(el("small", "Check repeats"));
    const src = el("div", "#" + (row.index + 1) + " · " + source[row.side]);
    src.append(el("small", row.date));
    const details = el("div", name(row), "nickname");
    details.append(el("small", types[row.type]));
    item.append(badge, src, details, el("strong", cad(row.cents)));
    if (!demo && !print) {
      const buttons = el("div", "", "tools");
      buttons.append(rowAction("Edit", row, edit), rowAction("Delete", row, remove));
      item.append(buttons);
    }
    list.append(item);
  }
  if (!display.length) list.append(el("p", print ? "No records in this period." : "No entries for these filters."));
}

function updateHandoff() {
  const eligible = result?.ready && result.through <= today() && !demo;
  $("handoff").hidden = demo || !result || !rows.length;
  $("complete").checked = false;
  $("annual-download").disabled = true;
  $("review-year").hidden = !eligible;
  $("annual-error").textContent = "";
  $("eligible").textContent = eligible ?
    result.year + " · " + cad(result.statement.contribution) + " contributed and " + cad(result.statement.withdrawal) +
      " withdrawn. Confirm every account and keep the two amounts separate." :
    "This export needs a completed year through December 31, with at least one pair and no unresolved entries. " +
    "While waiting for CRA updates, use your own complete statement totals in the annual calculator.";
}

function update(resetFilters = false) {
  $("worksheet").hidden = false;
  result = null;
  try {
    if ($("checked").value) {
      checkDate($("checked").value, false);
      if ($("checked").value > today()) throw Error("Enter a CRA check date no later than today.");
    }
    result = compare(rows, $("through").value);
    renderTotals();
    renderAccounts();
  } catch (error) {
    $("feedback").textContent = error.message;
  }
  $("findings").hidden = !result;
  $("entries").hidden = !result || !rows.length;
  $("inspect").hidden = $("entries").hidden;
  $("accounts").hidden = !result || !result.groups.length;
  if (result) {
    const previous = $("choose").value;
    $("choose").replaceChildren(new Option("All accounts", ""));
    const names = new Map(rows.map(row => [row.account.toLowerCase() || "-", name(row)]));
    for (const [key, label] of names) $("choose").add(new Option(label, key));
    if (resetFilters) {
      $("filter").value = "all";
      $("origin").value = "";
    } else if (names.has(previous)) $("choose").value = previous;
    shown = 30;
    renderRows();
  }
  updateHandoff();
}

function resetEditor() {
  editing = null;
  $("amount").value = "";
  $("editor-label").textContent = "Add an entry";
  $("save").textContent = "Add entry";
  $("cancel").hidden = true;
  $("edit-error").textContent = "";
  $("import").disabled = false;
}
function edit(item) {
  $("bulk").open = false;
  editing = item.index;
  for (const id of fields) $(id).value = id === "amount" ? (item.cents / 100).toFixed(2) : item[id];
  $("editor-label").textContent = "Editing row #" + (editing + 1);
  $("save").textContent = "Save changes";
  $("cancel").hidden = false;
  $("import").disabled = true;
  $("edit-error").textContent = "";
  $("editor-label").scrollIntoView({block:"center"});
  $("side").focus({preventScroll:true});
}
function remove(item) {
  deleted = { index:item.index, data:rows.splice(item.index,1)[0] };
  resetEditor();
  $("undo").hidden = false;
  $("feedback").textContent = "Removed row #" + (deleted.index + 1) + ".";
  update();
  $("entries").hidden = false;
  $("undo").focus({preventScroll:true});
}
$("undo").onclick = () => {
  rows.splice(deleted.index, 0, deleted.data);
  deleted = null;
  $("undo").hidden = true;
  resetEditor();
  $("feedback").textContent = "Deleted entry restored.";
  update(true);
};
function changed(note) {
  deleted = null;
  $("undo").hidden = true;
  resetEditor();
  $("feedback").textContent = note;
  update(true);
}
$("editor").onsubmit = event => {
  event.preventDefault();
  try {
    if (editing === null && rows.length >= maxRows) throw Error("The worksheet is full. Save your rows before starting another year.");
    const row = entry(Object.fromEntries(fields.map(k => [k, $(k).value])));
    const index = editing ?? rows.length;
    selectPeriod(row.date);
    rows[index] = row;
    const outside = row.date.slice(0,4) !== $("through").value.slice(0,4) || row.date > $("through").value;
    changed("Saved row #" + (index + 1) + (outside ? " outside this period. Adjust the cutoff to include it." : "."));
    $("amount").focus();
  } catch (error) { $("edit-error").textContent = error.message; }
};
$("cancel").onclick = () => { $("editor").reset(); resetEditor(); $("side").focus(); };

function reset(example) {
  loading++;
  periodSet = false;
  demo = example;
  corrected = false;
  rows = example ? sample.slice(0,-1) : [];
  $("worksheet").classList.toggle("demo", demo);
  $("mode-text").textContent = demo ? "Fictional example · 2025" : "Your records · Local only";
  $("mode-help").textContent = demo ? "Two institutions, two identical deposits. Find the one missing from the CRA summary." :
    "No CRA or bank connection. Download your entries before closing the page if you need to keep them.";
  $("start").hidden = $("amend").hidden = !demo;
  $("clear").hidden = $("example").hidden = $("controls").hidden = demo;
  $("amend").textContent = "Show corrected CRA entry";
  $("editor").reset();
  $("checked").value = demo ? "2026-04-24" : "";
  $("through").value = demo ? "2025-12-31" : today().slice(0,4) > String(lastYear) ? lastYear + "-12-31" : today();
  $("default").value = "statement";
  $("paste").value = $("file").value = $("edit-error").textContent = $("import-error").textContent = "";
  $("bulk").open = false;
  changed("");
}
function askReset(example) {
  if (!rows.length && !$("paste").value && !$("account").value && !$("amount").value) return reset(example);
  $("discard").returnValue = "";
  $("discard").onclose = () => { if ($("discard").returnValue === "clear") reset(example); };
  $("discard").showModal();
}
$("example").onclick = () => askReset(true);
$("clear").onclick = () => askReset(false);
$("start").onclick = () => { reset(false); $("through").focus(); };
$("amend").onclick = () => {
  corrected = !corrected;
  rows = corrected ? [...sample] : sample.slice(0,-1);
  $("amend").textContent = corrected ? "Undo example correction" : "Show corrected CRA entry";
  $("mode-help").textContent = corrected ? "The issuer added Grove’s missing January 14 contribution. Each statement entry now has one CRA partner." :
    "Two institutions, two identical deposits. Find the one missing from the CRA summary.";
  update(true);
};
for (const id of ["filter","choose","origin"]) $(id).onchange = () => { shown = 30; renderRows(); };
for (const id of ["through","checked"]) $(id).oninput = () => {
  if (id === "through") periodSet = true;
  $("feedback").textContent = "";
  update();
};
for (const id of ["date","through","checked"]) {
  $(id).min = firstYear + "-01-01";
  $(id).max = id === "checked" ? today() : lastYear + "-12-31";
}
$("capacity").textContent = "Up to " + maxRows.toLocaleString("en-CA") + " rows total, 1 MB per file. Appending keeps existing rows and flags repeats.";
$("template").onclick = () => saveFile(recordsCSV([]) + "\r\n", "tfsa-template.csv");
$("file").onchange = async () => {
  const file = $("file").files[0];
  if (!file) return;
  const token = ++loading;
  $("paste").value = "";
  $("import-error").textContent = "";
  try {
    if (file.size > maxBytes) throw Error("Use a file no larger than 1 MB.");
    const text = new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
    if (token === loading) $("paste").value = text;
  } catch (error) {
    if (token === loading) $("import-error").textContent = file.size > maxBytes ? error.message : "Cannot read this file. Choose a UTF-8 CSV.";
  }
  if (token === loading) $("file").value = "";
};
$("import").onclick = () => {
  $("import-error").textContent = "";
  try {
    const items = readRecords($("paste").value, $("default").value);
    if (items.length + rows.length > maxRows) throw Error("Too many rows. Save your entries before starting a new worksheet.");
    selectPeriod(items.map(item => item.date).sort().at(-1));
    rows.push(...items);
    $("paste").value = "";
    $("bulk").open = false;
    changed("Added " + plural(items.length, "entry", "entries") + ". Check the cutoff and the count outside this period.");
    $("findings").scrollIntoView({block:"start"});
  } catch (error) { $("import-error").textContent = error.message; }
};
$("more").onclick = () => { shown += 30; renderRows(); };
$("export").onclick = () => saveFile(recordsCSV(rows), demo ? "tfsa-example.csv" : "tfsa-records.csv");
$("print").onclick = () => window.print();
window.addEventListener("beforeprint", () => renderRows(true));
window.addEventListener("afterprint", () => renderRows());
$("complete").onchange = () => { $("annual-download").disabled = !$("complete").checked; };
$("annual-download").onclick = () => {
  if (demo || !$("complete").checked || !result || result.through > today()) return;
  try { saveFile(annualCSV(result, true), "tfsa-" + result.year + "-totals.csv"); }
  catch (e) { $("annual-error").textContent = e.message; }
};
reset(true);
