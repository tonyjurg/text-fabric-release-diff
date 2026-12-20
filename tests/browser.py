"""Optional end-to-end checks. Run with Python and Playwright installed."""
import json
import os
import tempfile
import threading
import zipfile
from functools import partial
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=root))
threading.Thread(target=server.serve_forever, daemon=True).start()
with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
    archive = Path(temp) / "builds.zip"
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as z:
        for path in sorted((root / "examples").rglob("*.tf")):
            z.write(path, path.relative_to(root))
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or None)
    page = browser.new_page()
    page.set_default_timeout(7000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"http://127.0.0.1:{server.server_port}/")
    page.wait_for_selector(".file")
    assert page.locator(".stat strong").all_text_contents() == ["4", "2", "1", "4"]
    page.locator(".file").first.click()
    assert "λόγος" in page.inner_text(".detail")
    page.click("[data-tab=passages]")
    assert "John 1:3" in page.inner_text("#rows")
    page.select_option("#filter", "removed")
    assert page.locator("tbody tr").count() == 2
    page.click("#swap")
    page.wait_for_selector(".file")
    assert page.locator(".stat strong").all_text_contents() == ["4", "1", "2", "4"]
    page.click("#reset")
    for i in range(2):
        if i:
            page.click("#right")
        page.set_input_files("#file", archive)
        page.wait_for_selector("#version")
        page.select_option("#version", f"examples/v1.{i}/")
        page.click("#use")
    page.wait_for_selector(".file")
    assert page.locator(".stat strong").all_text_contents() == ["4", "2", "1", "4"]
    page.fill("#query", "lemma")
    assert page.locator(".file").count() == 1
    sent = []
    def fake_ai(route):
        sent.append(route.request.post_data_json)
        route.fulfill(json={"choices": [{"message": {"content": "Sample interpretation"}}]})
    page.route("https://openrouter.ai/**", fake_ai)
    page.click("#ai")
    page.fill("#key", "dummy-test-key")
    page.click("#analyze")
    page.wait_for_selector("text=Sample interpretation")
    assert "λόγος" not in str(sent) and "dummy-test-key" not in str(sent)
    assert not page.input_value("#key")
    page.click("#analysis .close")
    for fmt in ["md", "json", "csv", "refs"]:
        page.click("#export")
        with page.expect_download() as save:
            page.click(f"[data-format={fmt}]")
        data = save.value.path().read_text()
        assert "dummy-test-key" not in data
        assert ("John 1:3" if fmt == "refs" else "dependency") in data
        if fmt == "json":
            assert len(json.loads(data)["features"]) == 16
    page.set_viewport_size({"width": 375, "height": 820})
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    page.click("#right")
    page.set_input_files("#folder", root / "examples/v1.0")
    page.click("#use")
    page.wait_for_selector(".file")
    assert page.locator(".stat strong").all_text_contents() == ["0"]*4
    page.click("#left")
    page.click("[data-input=github]")
    page.fill("#repo","owner/test")
    page.fill("#path","tf/1")
    page.route("https://api.github.com/**/commits/*",lambda r:r.fulfill(json={"sha":"a"*40}))
    page.route("https://api.github.com/**/contents/**",lambda r:r.fulfill(json=[
        {"type":"file","name":f.name,"path":"tf/1/"+f.name,"size":f.stat().st_size}
        for f in (root/"examples/v1.0").glob("*.tf")]))
    page.route("https://raw.githubusercontent.com/**",lambda r:r.fulfill(
        body=(root/"examples/v1.0"/r.request.url.split("/")[-1]).read_bytes()))
    page.click("#use")
    page.wait_for_selector(".file")
    assert page.locator(".stat strong").all_text_contents() == ["0"]*4
    assert not errors, errors
    browser.close()
server.shutdown()
print("Browser checks passed")
