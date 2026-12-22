# TFSA Room

Estimate your Canadian TFSA contribution room with a [browser-only ledger](https://coolcode.ca/tfsaroom/). [Compare your statements with a CRA transaction summary](https://coolcode.ca/tfsaroom/reconcile/) to check the amounts first. Enter totals across all accounts or start with a verified January 1 balance. Review the annual calculation, model a planned deposit, and export a CSV for your records.

<!-- coolcode:guide -->
Try Compare records. On January 14, 2025, the example statements show two $500 deposits at different institutions. Only Coast appears in the CRA summary. Select Show corrected CRA entry to see the missing Grove deposit bring the contribution totals into agreement. The $3,000 qualifying direct transfer stays out of both totals. In the annual calculator, choose 2026 and enter $2,000 of contributions and $1,000 of withdrawals in that year. The deposit reduces the 2026 room immediately. The eligible withdrawal appears as a January 2027 add-back. Use the opening-room option if your older transactions are already reconciled.
<!-- /coolcode:guide -->

The year-by-year calculation uses CRA’s [annual limits and eligibility rules](https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/tax-free-savings-account/contributing/before.html), [contribution room instructions](https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/tax-free-savings-account/contributing/calculate-room.html), and the [2027 indexation table](https://www.canada.ca/en/revenue-agency/services/tax/individuals/frequently-asked-questions-individuals/adjustment-personal-income-tax-benefit-amounts.html). Known January 1 room already includes that year’s annual limit and eligible prior withdrawals. Leave qualifying direct transfers out. Annual totals cannot reconstruct the timing of excess and non-resident contributions or special distributions. Compare with your financial institution records before contributing.

## Reconcile a calendar year

1. In [Compare records](https://coolcode.ca/tfsaroom/reconcile/) choose **Use my records**. Enter the final transaction date to include and, if known, the date you checked the CRA summary. Each comparison starts on January 1 of the selected transaction year. Transactions outside that period stay in memory, available through the filter. The CRA check date provides context only.
2. Enter contributions and withdrawals separately from each financial statement and the CRA transaction summary. Enter positive Canadian dollar amounts with up to two decimal places. Identify each account with the same nickname on both lists. Avoid account numbers, identifying information, passwords and SINs. Leave an unknown nickname blank to flag the row for review.
3. Alternatively, prepare a UTF-8 CSV with the template header below. Open the file in the page or paste the rows, review the preview and choose **Append rows**. To import one list at a time, omit the first column and select the source for that file. Only simple cells are supported, without commas or line breaks inside a field. Spreadsheet quotes around simple cells are accepted. The types are `contribution`, `withdrawal` and `transfer`. The last type is for qualifying direct transfers arranged through the financial institutions. Record a withdrawal and subsequent deposit you made yourself as separate transactions.

```csv
side,date,account,type,amount
statement,2025-01-14,Coast,contribution,500.00
cra,2025-01-14,Coast,contribution,500.00
```

4. Match each row at most once by calendar date, nickname, type and amount in cents. The page ignores nickname case and extra spaces. Unknown accounts remain unpaired. A repeated row can be legitimate and still counts until you correct or delete it. Each difference uses statement totals minus CRA totals. Check the two sources for dates, nicknames and amounts before editing. Matching does not establish that a record is complete or a contribution is safe.
5. Save the full transaction list as CSV to resume later. A printout is scoped to the comparison period. Both include nicknames and amounts. For a completed year through December 31 with matching records, review all accounts and any repeats, then download the one-year totals file. It includes only year and the two statement totals. In the [annual ledger](https://coolcode.ca/tfsaroom/#annual-import), make that year visible, choose the file and verify both figures before replacing that year's amounts. Existing rows for other years are untouched. You can always enter your own verified statement totals manually while CRA records catch up.

As checked December 22, 2026, [CRA reporting guidance](https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/tax-free-savings-account/contributing/calculate-room.html) explains the following spring’s update and issuer corrections. Review [direct transfer rules](https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/tax-free-savings-account/transfer.html) and the [RC343 worksheet](https://www.canada.ca/en/revenue-agency/services/forms-publications/forms/rc343.html) when needed. This tool cannot file or amend anything with CRA.

Inputs stay in tab memory and are cleared on reload. The shared visit counter receives the tool ID. No transactions, dates, nicknames or amounts are sent to a server or stored in a share link. Keep any files you choose to download private.

## Expand or customize

Change the fictional exercise in `web/reconcile.mjs` and the matching worked text in `common-pages/reconcile.html` together. The 1 MB file and 2,500-row limits are defined in `web/records.mjs`. The worksheet accepts arbitrary qualifying dates and account nicknames within those limits. There is no live feed, account connection or collector. Review the CRA links and update the official annual limits in `web/model.mjs` when a new year is published. The year selector is generated from that list. Run `node --test tests/*.test.mjs`, `python3 -m unittest discover -s tests -v` and `python3 scripts/build.py`. Run `python3 tests/browser_smoke.py` with Playwright and Chromium installed. Serve `dist/` with `python3 -m http.server 8000 --directory dist`. GitHub Pages publishes builds from `main` with GitHub Actions as its source.

The offline build publishes the worked example at `/tfsaroom/tfsa-withdrawal-next-year/`, with the calculation visible in the initial HTML and editable in the browser.

The estimate shows the selected year's calculation beside the inputs. Use **Go to year** to focus an earlier contribution without changing the calculation year. On phones each year has labelled amounts and a balance. The January 1 mode uses just one row and omits the annual limit and add-back lines already included in the starting balance. The worked example and blank calculator share these controls.
