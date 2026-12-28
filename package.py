#!/usr/bin/env python3
"""Package the Marxwell project into a versioned zip archive.

The archive mirrors the source layout so `python3 scripts/mdviewer/build.py`
rebuilds `download/Marxwell.html` byte-identically from any checkout:

    Marxwell-v0.80X/
    ├── .gitignore          (generated - keeps generated junk out of git)
    ├── README.md           (project readme, GitHub front page)
    ├── demo.md             (feature demo document)
    ├── download/
    │   └── Marxwell.html   (the built single-file app)
    └── scripts/
        └── mdviewer/       (sources, build script, tests, vendor libs)
"""
import pathlib
import re
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent          # scripts/mdviewer
PROJECT = ROOT.parent.parent                            # project root

VERSION = "v0.822"

# (path relative to the project root, path inside the archive)
FILES = [
    ("README.md", "README.md"),
    ("demo.md", "demo.md"),
    ("download/Marxwell.html", "download/Marxwell.html"),
    ("scripts/mdviewer/build.py", "scripts/mdviewer/build.py"),
    ("scripts/mdviewer/app.js", "scripts/mdviewer/app.js"),
    ("scripts/mdviewer/app.css", "scripts/mdviewer/app.css"),
    ("scripts/mdviewer/template.html", "scripts/mdviewer/template.html"),
    ("scripts/mdviewer/md-setup.js", "scripts/mdviewer/md-setup.js"),
    ("scripts/mdviewer/sample.md", "scripts/mdviewer/sample.md"),
    ("scripts/mdviewer/browser-battery.js", "scripts/mdviewer/browser-battery.js"),
    ("scripts/mdviewer/test_render.mjs", "scripts/mdviewer/test_render.mjs"),
    ("scripts/mdviewer/test_editor_hl.mjs", "scripts/mdviewer/test_editor_hl.mjs"),
    ("scripts/mdviewer/test_build_artifact.mjs", "scripts/mdviewer/test_build_artifact.mjs"),
    ("scripts/mdviewer/stress.mjs", "scripts/mdviewer/stress.mjs"),
    ("scripts/mdviewer/fetch_vendor.sh", "scripts/mdviewer/fetch_vendor.sh"),
    ("scripts/mdviewer/package.py", "scripts/mdviewer/package.py"),
]

# directories included whole: every file below them lands in the archive
DIRS = [
    "scripts/mdviewer/vendor",      # embedded libraries (needed to build)
]

GITIGNORE = """\
node_modules/
__pycache__/
*.pyc
scripts/mdviewer/build-check/
"""

EXCLUDED_NAMES = {"node_modules", "__pycache__", ".git", "build-check"}


def main():
    template = (ROOT / "template.html").read_text(encoding="utf-8")
    m = re.search(r"Markdown Viewer (%s)" % re.escape(VERSION), template)
    if not m:
        sys.exit("template.html does not carry version %s - bump VERSION first" % VERSION)

    arc_name = "Marxwell-%s" % VERSION
    out_path = PROJECT / "download" / ("%s.zip" % arc_name)

    entries = []  # (source path, archive path), all verified to exist first
    for rel, arc in FILES:
        src = PROJECT / rel
        if not src.is_file():
            sys.exit("missing file: %s" % src)
        entries.append((src, "%s/%s" % (arc_name, arc)))
    for rel in DIRS:
        base = PROJECT / rel
        if not base.is_dir():
            sys.exit("missing directory: %s" % base)
        for src in sorted(base.rglob("*")):
            if not src.is_file():
                continue
            if EXCLUDED_NAMES & set(src.relative_to(PROJECT).parts):
                continue
            entries.append((src, "%s/%s/%s" % (arc_name, rel, src.relative_to(base))))

    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        zf.writestr("%s/.gitignore" % arc_name, GITIGNORE)
        for src, arc in entries:
            zf.write(src, arc)

    size = out_path.stat().st_size
    print("wrote %s (%d files, %.2f MB)" % (out_path, len(entries) + 1, size / 1e6))
    for _, arc in entries:
        print("  %s" % arc)


if __name__ == "__main__":
    main()
