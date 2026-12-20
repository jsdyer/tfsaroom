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
                browser = p.chromium.launch(executable_path=os.environ.get("COOLCODE_TEST_CHROMIUM"))
                page = browser.new_page(viewport={"width": 390, "height": 844})
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(f"http://127.0.0.1:{server.server_port}/{ROOT.name}/")
                page.locator("#calculator").wait_for()
                exercise(page)
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                assert not errors, errors
                page.screenshot(path=str(screenshots / "mobile.png"), full_page=True)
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


if __name__ == "__main__":
    main()
