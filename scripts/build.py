"""Validate the static site or create the explicit local-only variant. No dependencies."""
import argparse
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "docs"
PUBLIC = {".nojekyll", "index.html", "app.js", "sources.js", "engine.js", "worker.js",
          "bhsa.js", "style.css", "logo.svg"}


def validate():
    if {p.name for p in WEB.iterdir()} != PUBLIC:
        raise ValueError("Unexpected or missing Pages asset")
    for path in WEB.iterdir():
        if not path.is_file() or path.is_symlink():
            raise ValueError(path.name)
        if re.search(r'openrouter|api[ _-]?key|authorization|password|sk-or-|bearer |extension\.js|localstorage|sessionstorage',
                     path.read_text(encoding="utf-8"), re.I):
            raise ValueError(f"Possible credential or local-only code in {path.name}")
    html = (WEB / "index.html").read_text(encoding="utf-8")
    if "connect-src https://api.github.com https://raw.githubusercontent.com;" not in html:
        raise ValueError("Unexpected network policy")
    print("Validated the key-free Pages directory")


def local():
    dest = ROOT / "build" / "local"
    if dest.is_symlink() or dest.parent.is_symlink():
        raise ValueError("Use a regular build directory")
    dest.mkdir(exist_ok=True, parents=True)
    for name in PUBLIC:
        shutil.copyfile(WEB / name, dest / name)
    index = dest / "index.html"
    html = index.read_text(encoding="utf-8").replace(
        "https://raw.githubusercontent.com;", "https://raw.githubusercontent.com https://openrouter.ai;")
    html = html.replace("</head>", '  <script defer src="extension.js"></script>\n  </head>')
    html = html.replace("No sign-in or credentials required.",
                        "Local build · Optional AI analysis uses your own OpenRouter key.")
    index.write_text(html, encoding="utf-8")
    shutil.copyfile(ROOT / "local" / "extension.js", dest / "extension.js")
    print(f"Local build at {dest}. Serve on 127.0.0.1 only.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--local", action="store_true", help="Build optional local integration")
    args = parser.parse_args()
    validate()
    if args.local:
        local()
