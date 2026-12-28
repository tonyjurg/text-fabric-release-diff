"""Validate the static app used for both GitHub Pages and local comparisons."""
import argparse
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "docs"
PUBLIC = {
    ".nojekyll", "index.html", "app.js", "sources.js", "engine.js",
    "worker.js", "bhsa.js", "style.css", "logo.svg", "tje-black.png",
}


def validate():
    if {p.name for p in WEB.iterdir()} != PUBLIC:
        raise ValueError("Unexpected or missing Pages asset")
    for path in WEB.iterdir():
        if not path.is_file() or path.is_symlink():
            raise ValueError(path.name)
        if re.search(rb"api[ _-]?key|authorization|password|bearer |localstorage|sessionstorage",
                     path.read_bytes(), re.I):
            raise ValueError(f"Possible credential handling or storage in {path.name}")
    html = (WEB / "index.html").read_text(encoding="utf-8")
    if "connect-src https://api.github.com https://raw.githubusercontent.com;" not in html:
        raise ValueError("Unexpected network policy")
    print("Validated the static application in docs/")


if __name__ == "__main__":
    argparse.ArgumentParser(description=__doc__).parse_args()
    validate()
