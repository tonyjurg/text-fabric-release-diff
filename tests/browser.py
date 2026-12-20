"""Optional end-to-end checks. Run with Python and Playwright installed."""
import json
import os
import tempfile
import threading
import subprocess
import sys
import zipfile
from functools import partial
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
subprocess.run([sys.executable, root / "scripts/build.py"], check=True)
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=root))
threading.Thread(target=server.serve_forever, daemon=True).start()
with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
    archive = Path(temp) / "builds.zip"
    # Exercise file readers with temporary, non-corpus inputs.
    folder = Path(temp) / "baseline"
    folder.mkdir()
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as z:
        for i, directory in enumerate(["baseline", "target"]):
            fields = {
                "value.tf": f"@node\n@valueType=int\n\n{i}\n",
                "otext.tf": "@config\n@sectionTypes=part\n@sectionFeatures=part\n\n",
                "otype.tf": "@node\n\n1\tpart\n",
                "part.tf": f"@node\n\nP{i}\n",
            }
            if i:
                fields["extra.tf"] = "@node\n\nx\n"
            for name, content in fields.items():
                z.writestr(directory + "/" + name, content)
                if i == 0:
                    (folder / name).write_bytes(content.encode())
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or None)
    page = browser.new_page()
    page.set_default_timeout(7000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    base = f"http://127.0.0.1:{server.server_port}/"
    external = []

    def observe(request):
        if request.url.startswith(("http://", "https://")) and not request.url.startswith(base):
            external.append((request.url, request.method, "authorization" in request.headers))

    page.on("request", observe)
    page.goto(base + "docs/")
    assert page.locator("input[type=password]").count() == 0
    assert not external
    assert page.locator(".stat strong").all_text_contents() == ["114","2","1","0"]
    assert page.locator(".tokens tbody tr").count() == 5
    assert "Genesis 24:10" in page.inner_text("#rows")
    assert "23,213" in page.inner_text("#note")
    page.route("https://api.github.com/**",lambda r:r.fulfill(status=403,body="Rate limited"))
    page.click("#rerun")
    page.wait_for_selector("#progress:has-text('failed')")
    assert page.locator("input[type=password]").count()==0
    page.unroute("https://api.github.com/**")
    external.clear()
    page.click("#bhsa")
    assert page.locator(".tokens tbody tr").count() == 5
    page.click("[data-tab=features]")
    page.fill("#query", "g_cons_utf8")
    page.locator(".file").first.click()
    assert "426,584" in page.inner_text(".detail")
    page.click("[data-tab=passages]")
    assert "No references added or removed" in page.inner_text("#rows")
    page.click("#reset")
    for i in range(2):
        if i:
            page.click("#right")
        page.set_input_files("#file", archive)
        page.wait_for_selector("#version")
        page.select_option("#version", ["baseline/", "target/"][i])
        page.click("#use")
    page.wait_for_selector("#picker", state="hidden")
    page.wait_for_selector(".file")
    assert page.locator(".stat strong").all_text_contents() == ["2", "1", "0", "2"]
    page.click("[data-tab=passages]")
    page.select_option("#filter", "removed")
    assert page.locator("tbody tr").count() == 1
    assert "P0" in page.inner_text("#rows")
    page.click("#swap")
    page.wait_for_selector(".file")
    assert page.locator(".stat strong").all_text_contents() == ["2", "0", "1", "2"]
    page.click("#swap")
    page.wait_for_selector(".file")
    page.fill("#query", "value")
    assert page.locator(".file").count() == 1
    for fmt in ["md", "json", "csv", "refs"]:
        page.click("#export")
        with page.expect_download() as save:
            page.click(f"[data-format={fmt}]")
        data = save.value.path().read_text()
        assert ("P0" if fmt == "refs" else "extra") in data
        if fmt == "json":
            assert len(json.loads(data)["features"]) == 5
    page.set_viewport_size({"width": 375, "height": 820})
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    page.click("#right")
    page.set_input_files("#folder", folder)
    page.click("#use")
    page.wait_for_selector("#picker", state="hidden")
    page.wait_for_selector(".file")
    assert page.locator(".stat strong").all_text_contents() == ["0"]*4
    assert not external, external
    page.click("#left")
    page.click("[data-input=github]")
    page.fill("#repo","owner/test")
    page.fill("#path","tf/1")
    page.route("https://api.github.com/**/commits/*",lambda r:r.fulfill(json={"sha":"a"*40}))
    page.route("https://api.github.com/**/contents/**",lambda r:r.fulfill(json=[
        {"type":"file","name":f.name,"path":"tf/1/"+f.name,"size":f.stat().st_size}
        for f in (folder).glob("*.tf")]))
    page.route("https://raw.githubusercontent.com/**",lambda r:r.fulfill(
        body=(folder/r.request.url.split("/")[-1]).read_bytes()))
    page.click("#use")
    page.wait_for_selector("#picker", state="hidden")
    page.wait_for_selector(".file")
    assert page.locator(".stat strong").all_text_contents() == ["0"]*4
    assert "owner/test" in page.inner_text("#left")
    assert any(url.startswith("https://raw.githubusercontent.com/") for url, _, _ in external)
    for url, method, authenticated in external:
        assert url.startswith(("https://api.github.com/", "https://raw.githubusercontent.com/"))
        assert method == "GET" and not authenticated
    external.clear()
    page.context.set_offline(True)
    page.goto((root/"examples"/"BHSA-2017-2021.html").as_uri())
    assert page.locator(".tokens tbody tr").count() == 5
    assert page.locator("input[type=password]").count() == 0
    assert not external, external
    assert not errors, errors
    browser.close()
server.shutdown()
print("Browser checks passed")
