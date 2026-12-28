"""Rebuild the single-file BHSA report from the validated web application."""
import base64
import hashlib
import json
import re

from build import ROOT, WEB, validate


def read(name):
    return (WEB / name).read_text(encoding="utf-8")


def generate():
    validate()
    html = read("index.html").replace('href="./index.html"', 'href="#"')
    for name, mime in (("logo.svg", "image/svg+xml"), ("tje-black.png", "image/png")):
        logo = base64.b64encode((WEB / name).read_bytes()).decode()
        html = html.replace(name, f"data:{mime};base64," + logo)
    html = html.replace('<link rel="stylesheet" href="style.css" />',
                        "<style>" + read("style.css") + "</style>")
    html = re.sub(r'^ +<script defer src="[^"]+"></script>\n', '', html, flags=re.MULTILINE)
    core = read("engine.js") + "\n" + read("sources.js")
    worker = read("worker.js").replace('importScripts("engine.js", "sources.js");', core)
    inline_worker = ('new Worker(URL.createObjectURL(new Blob([' + json.dumps(worker)
                     + '],{type:"text/javascript"})))')
    app = read("app.js").replace('new Worker("worker.js")', inline_worker)
    script = core + "\n" + read("bhsa.js") + "\n" + app
    if "</script" in script.lower() or "<script defer" in html:
        raise ValueError("Check script embedding")
    digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
    html = html.replace("default-src 'self';",
                        f"default-src 'none'; script-src 'sha256-{digest}'; worker-src blob:; img-src data:;")
    return html.replace("</body>", "<script>" + script + "</script></body>")


if __name__ == "__main__":
    output = ROOT / "examples" / "BHSA-2017-2021.html"
    output.write_bytes(generate().encode("utf-8"))
    print(f"Regenerated {output}")
