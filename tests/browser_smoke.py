"""Exercise the built tool at its normal project subpath."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import shutil
import tempfile
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def main():
    screenshots = ROOT / "browser-checks"
    screenshots.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as temporary:
        shutil.copytree(ROOT / "dist", Path(temporary) / ROOT.name)
        handler = partial(SimpleHTTPRequestHandler, directory=temporary)
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(executable_path=os.environ.get("COOLCODE_TEST_CHROMIUM"), args=["--disable-gpu"])
                page = browser.new_page(viewport={"width": 390, "height": 844})
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(f"http://127.0.0.1:{server.server_port}/{ROOT.name}/")
                page.locator("#calculator").wait_for()
                exercise(page)
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                assert not errors, errors
                page.screenshot(path=str(screenshots / "mobile.png"), full_page=True)
                root = page.url
                for width in [1280, 390, 320]:
                    page.set_viewport_size({"width":width,"height":900})
                    page.goto(root + "reconcile/")
                    page.locator("#amend").wait_for()
                    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                    page.screenshot(path=str(screenshots / f"compare-{width}.png"))
                    if width != 320:
                        exercise_records(page, root)
                    else:
                        page.locator("#start").click()
                        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                assert not errors, errors
                browser.close()
        finally:
            server.shutdown()


def exercise(page):
    page.select_option("#year", "2026")
    page.get_by_label("2026 contributions in Canadian dollars").fill("1000")
    page.get_by_label("2026 withdrawals in Canadian dollars").fill("500")
    assert "$108,000.00" in page.locator("#summary").inner_text()
    assert "$500.00" in page.locator("#summary").inner_text()
    page.select_option("#find", "2022")
    assert page.get_by_label("2022 contributions in Canadian dollars").evaluate("(el)=>document.activeElement===el")
    assert "-$1,000.00" in page.inner_text("#breakdown")
    page.select_option("#basis", "opening")
    assert page.locator("#find").is_disabled()
    assert "Annual limit" not in page.inner_text("#breakdown")
    page.fill("#opening", "2100")
    page.fill("#planned", "1200")
    assert "$100.00 over" in page.locator("#summary").inner_text()
    with page.expect_download() as download:
        page.click("#download")
    assert download.value.suggested_filename == "tfsa-room.csv"
    page.click("#reset")
    assert page.input_value("#basis") == "history"
    assert page.input_value("#planned") == "0"


def exercise_records(page, root):
    assert "$500.00" in page.inner_text("#headline")
    assert "Grove" in page.inner_text("#reason")
    assert "2 matched pairs" in page.inner_text("#tally") and "1 unpaired row" in page.inner_text("#tally")
    page.click("#amend")
    assert "The entries match" in page.inner_text("#headline")
    assert "3 matched pairs" in page.inner_text("#tally")
    assert page.locator("#handoff").is_hidden()
    page.click("#amend")
    page.click("#start")
    assert page.locator("#rows .tx").count() == 0
    page.fill("#through", "2025-12-31")
    page.fill("#checked", "2025-06-15")
    assert "predates" in page.inner_text("#timing")
    page.fill("#checked", "2026-04-25")
    page.fill("#date", "2025-01-14")
    page.fill("#account", "Coast")
    page.fill("#amount", "500")
    page.click("#save")
    page.fill("#account", "Grove")
    page.fill("#amount", "500")
    page.click("#save")
    page.click("#bulk summary")
    page.fill("#paste", "side,date,account,type,amount\nstatement,2025-01-15,Union,withdrawal,10\ncra,2025-02-29,Union,withdrawal,10")
    page.click("#import")
    assert "Line 3" in page.inner_text("#import-error")
    assert page.locator("#rows .tx").count() == 2
    text = ("side,date,account,type,amount\ncra,2025-01-14,Coast,contribution,500\n"
            "statement,2025-06-15,Coast,withdrawal,20.15\ncra,2025-06-15,Coast,withdrawal,20.15\n"
            "statement,2025-10-22,Grove,transfer,3000\ncra,2025-01-15,Grove,contribution,500")
    page.locator("#file").set_input_files({"name":"records.csv","mimeType":"text/csv","buffer":text.encode()})
    page.wait_for_function('document.getElementById("paste").value.includes("3000")')
    page.click("#import")
    assert "Equal totals" in page.inner_text("#headline")
    page.select_option("#filter", "issues")
    assert page.locator(".tx").count() == 2
    page.select_option("#origin", "cra")
    assert page.locator(".tx").count() == 1
    assert "Grove" in page.inner_text("#rows")
    page.get_by_role("button",name="Edit row 7").click()
    page.fill("#date","2025-01-14")
    page.click("#save")
    assert "The entries match" in page.inner_text("#headline")
    assert page.locator("#annual-download").is_disabled()
    page.get_by_role("button",name="Delete row 3").click()
    assert "unpaired" in page.inner_text("#tally")
    assert page.locator("#review-year").is_hidden()
    page.click("#undo")
    assert "The entries match" in page.inner_text("#headline")
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    page.select_option("#choose", "grove")
    assert page.locator(".tx").count() == 3
    with page.expect_download() as batch:
        page.click("#export")
    assert batch.value.path().read_text().count("Grove") == 3
    page.evaluate("window.dispatchEvent(new Event('beforeprint'))")
    assert page.locator(".tx").count() == 7
    page.evaluate("window.dispatchEvent(new Event('afterprint'))")
    assert page.locator(".tx").count() == 3
    page.check("#complete")
    with page.expect_download() as totals:
        page.click("#annual-download")
    raw = totals.value.path().read_text()
    assert "Grove" not in raw and "2025,1000.00,20.15" in raw
    assert page.evaluate("!location.search && !location.hash && !localStorage.length && !sessionStorage.length")
    page.click("#clear")
    page.click('#discard button[value="cancel"]')
    assert page.locator(".tx").count() == 3
    page.click("#clear")
    page.click('#discard button[value="clear"]')
    page.locator("#entries").wait_for(state="hidden")
    assert "Grove" not in page.locator("#worksheet").text_content()
    page.goto(root+"#annual-import")
    page.select_option("#year","2026")
    field=page.get_by_label("2025 contributions in Canadian dollars")
    field.fill("650")
    other=page.get_by_label("2026 contributions in Canadian dollars")
    other.fill("75")
    page.locator("#totals-file").set_input_files(totals.value.path())
    page.locator("#apply").wait_for()
    assert field.input_value()=="650"
    assert "$650.00" in page.inner_text("#preview")
    page.click("#apply")
    assert field.input_value()=="1000.00"
    assert page.get_by_label("2025 withdrawals in Canadian dollars").input_value()=="20.15"
    assert "$20.15" in page.inner_text("#breakdown")
    assert other.input_value()=="75"
    page.locator("#totals-file").set_input_files(totals.value.path())
    page.locator("#apply").wait_for()
    field.fill("800")
    assert page.locator("#apply").is_hidden()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")


if __name__ == "__main__":
    main()
