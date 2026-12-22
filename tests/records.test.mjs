import test from "node:test";
import assert from "node:assert/strict";
import {entry, compare, annualCSV, readAnnual, recordsCSV, readRecords, checkDate, maxRows} from "../web/records.mjs";

const cutoff = "2025-12-31";
const tx = (side, account, fields = {}) => entry({
  side, account, date:"2025-01-14", amount:"500", type:"contribution", ...fields
});
const statements = [tx("statement","Coast"), tx("statement","Grove")];
const reported = [tx("cra","Coast"), tx("cra","Grove")];

test("one report cannot satisfy two accounts with the same date and amount", () => {
  const partial = compare([...statements,reported[0]],cutoff);
  assert.equal(partial.pairs,1);
  assert.equal(partial.unmatched,1);
  assert.equal(partial.items[1].status,"unmatched");
  assert.equal(partial.items[0].pair,2);
  assert.equal(partial.items[2].pair,0);
  assert.equal(partial.statement.contribution-partial.cra.contribution,50000);
  assert.equal(partial.groups[0].unpaired,0);
  assert.equal(partial.groups[1].unpaired,1);
  assert.throws(()=>annualCSV(partial));
  const fixed = compare([...statements,...reported.slice().reverse()],cutoff);
  assert.equal(fixed.pairs,2);
  assert.equal(fixed.unmatched,0);
});

test("a missing nickname is never guessed, even for a unique candidate", () => {
  for (const row of [tx("statement",""),statements[0]]) {
    const result = compare([row,tx("cra","")],cutoff);
    assert.equal(result.pairs,0);
    assert.equal(result.unmatched,2);
    assert.equal(result.ready,false);
  }
});

test("names ignore case, normalized accents and extra spaces, but keep distinct nicknames", () => {
  const group = compare([tx("statement","  Épargne   Ouest "),tx("cra","e\u0301pargne ouest")],cutoff);
  assert.equal(group.pairs,1);
  assert.equal(group.groups.length,1);
  assert.equal(compare([tx("statement","Épargne"),tx("cra","Epargne")],cutoff).pairs,0);
});

test("repeated entries require review and count once per line", () => {
  const missing = compare([statements[0],statements[0],reported[0]],cutoff);
  assert.equal(missing.pairs,1);
  assert.equal(missing.duplicates,1);
  assert.equal(missing.unmatched,1);
  assert.equal(missing.statement.contribution,100000);
  assert.equal(missing.cra.contribution,50000);
  assert.throws(()=>annualCSV(missing,true));
  const both = compare([...statements,...statements,...reported,...reported],cutoff);
  assert.equal(both.duplicates,2);
  assert.equal(both.pairs,4);
  assert.equal(new Set(both.items.map(item=>item.pair)).size,8);
  assert.throws(()=>annualCSV(both));
  assert.equal(readAnnual(annualCSV(both,true)).contributions,200000);
});

test("equal totals, wrong dates and wrong transaction type stay visible", () => {
  const same = compare([...statements,tx("cra","Coast",{date:"2025-01-15"}),reported[1]],cutoff);
  assert.deepEqual(same.statement,same.cra);
  assert.equal(same.unmatched,2);
  assert.equal(same.ready,false);
  for (const fields of [{type:"withdrawal"},{amount:"500.01"}])
    assert.equal(compare([statements[0],tx("cra","Coast",fields)],cutoff).unmatched,2);
});

test("exclude direct transfers, include withdrawals separately and keep cents exact in annual export", () => {
  const rows = [...statements,...reported,tx("statement","Coast",{amount:"3000",type:"transfer"})];
  for (const side of ["statement","cra"]) {
    rows.push(tx(side,"Coast",{type:"withdrawal", amount:"211.93"}),tx(side,"Coast",{amount:"0.29"}));
  }
  const result = compare(rows,cutoff);
  assert.equal(result.transfers,1);
  assert.equal(result.pairs,4);
  assert.deepEqual(result.statement,result.cra);
  const text = annualCSV(result);
  assert.doesNotMatch(text,/Coast|Grove|3000/);
  assert.deepEqual(readAnnual(text),{year:2025,contributions:100029,withdrawals:21193});
});

test("civil dates keep leap days and reject spillover and partial years", () => {
  assert.equal(checkDate("2024-02-29"),"2024-02-29");
  for (const d of ["2025-02-29","2025-06-31","2024-1-01","01/14/25","2008-12-31","2025-01-14T00:00:00Z"])
    assert.throws(()=>checkDate(d));
  const rows = [...statements, ...reported, tx("statement","Coast",{date:"2024-12-31"})];
  assert.equal(compare(rows,cutoff).outside,1);
  assert.equal(compare(rows,cutoff).ready,true);
  const partial = compare(rows,"2025-01-14");
  assert.equal(partial.pairs,2);
  assert.equal(partial.ready,false);
  assert.equal(compare(rows,"2025-01-13").outside,5);
  assert.equal(compare([],cutoff).ready,false);
});

test("CSV round trip, explicit one-sided import, decoded UTF-8, spreadsheet quoting, beyond presets", () => {
  const rows = [...statements,...reported,tx("cra","Caisse d’Épargne (2)",{amount:"0.01"})];
  assert.deepEqual(readRecords(recordsCSV(rows)),rows);
  assert.deepEqual(readRecords('\ufeff"Date","Account",type,amount\n2025-01-14,"Coast",Contribution,"500.00"\n',"cra"),[reported[0]]);
  assert.throws(()=>readRecords("date,account,type,amount\n2025-01-14,Coast,Contribution,500.00"));
  assert.equal(compare(Array.from({length:maxRows},()=>statements[0]),cutoff).unmatched,maxRows);
  assert.throws(()=>compare(Array(maxRows+1).fill(statements[0]),cutoff));
});

test("reject malformed files, formula-like nicknames, unsafe markup and invalid amounts without partial import", () => {
  for (const nickname of ["@test","=1+2","-Coast","+Coast","Coast\nGrove","Grove 123456","<b>Bank","One,two"])
    assert.throws(()=>tx("cra",nickname));
  for (const amount of ["1,000","123.456","0.00","-1","$500","1e2","+5","0","1.00000001"])
    assert.throws(()=>tx("statement","Cash",{amount}));
  assert.throws(()=>readRecords(recordsCSV(statements)+"\nstatement,2025-03-04,Name,unknown,4"),/Line 4/);
  assert.throws(()=>readRecords("side,date,account,type,amount\nstatement,2025-03-04,Name,contribution,1,234"));
  assert.throws(()=>readRecords(recordsCSV([])));
  assert.throws(()=>readRecords("extra,field\n1,2"));
  const totals=annualCSV(compare([...statements,...reported],cutoff));
  for (const input of [recordsCSV(statements),totals+"\n2026,500,4",totals.replace("2025","2008"),totals.replace("1000.00","=123")])
    assert.throws(()=>readAnnual(input));
});
