# TFSA Room

Estimate your Canadian TFSA contribution room with a browser-only ledger. Enter totals across all accounts or start with a verified January 1 balance. Review the annual calculation, model a planned deposit, and export a CSV for your records.

<!-- coolcode:guide -->
Choose 2026 and enter $2,000 of contributions and $1,000 of withdrawals in that year. The deposit reduces the 2026 room immediately. The eligible withdrawal appears as a January 2027 add-back. Use the opening-room option if your older transactions are already reconciled.
<!-- /coolcode:guide -->

The year-by-year calculation uses CRA’s [annual limits and eligibility rules](https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/tax-free-savings-account/contributing/before.html), [contribution room instructions](https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/tax-free-savings-account/contributing/calculate-room.html), and the [2027 indexation table](https://www.canada.ca/en/revenue-agency/services/tax/individuals/frequently-asked-questions-individuals/adjustment-personal-income-tax-benefit-amounts.html). Known January 1 room already includes that year’s annual limit and eligible prior withdrawals. Leave qualifying direct transfers out. Annual totals cannot reconstruct the timing of excess and non-resident contributions or special distributions. Compare with your financial institution records before contributing.

Inputs are held in memory and cleared on reload. The shared CoolCode visit counter reports the tool ID only.

## Expand or customize

Review the CRA links and update the official annual limits in `web/model.mjs` when a new year is published. The year selector is generated from that list. Run `node --test tests/*.test.mjs`, `python3 -m unittest discover -s tests -v` and `python3 scripts/build.py`. Serve `dist/` with `python3 -m http.server 8000 --directory dist`. GitHub Pages publishes builds from `main` with GitHub Actions as its source.

The offline build publishes the worked example at `/tfsaroom/tfsa-withdrawal-next-year/`, with the calculation visible in the initial HTML and editable in the browser.

The estimate shows the selected year's calculation beside the inputs. Use **Go to year** to focus an earlier contribution without changing the calculation year. On phones each year has labelled amounts and a balance. The January 1 mode uses just one row and omits the annual limit and add-back lines already included in the starting balance. The worked example and blank calculator share these controls.
