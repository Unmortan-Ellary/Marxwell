#!/usr/bin/env python3
"""Assemble the single-file Marxwell - Markdown Viewer HTML app.

Reads template.html + app sources + vendor libraries, embeds the KaTeX fonts as
base64 data URIs, and writes everything into one self-contained HTML file.
"""
import base64
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent
V = ROOT / "vendor"
# <project root> = the parent of scripts/ - works from any checkout location
OUT = ROOT.parent.parent / "download" / "Marxwell.html"
CHECK_DIR = ROOT / "build-check"

# (path relative to this script, label shown in the build report)
VENDOR_JS = [
    ("vendor/markdown-it/markdown-it.umd.min.js", "markdown-it 15.1.0 (MIT)"),
    ("vendor/markdown-it-emoji/markdown-it-emoji.min.js", "markdown-it-emoji 3.1.0 (MIT)"),
    ("vendor/markdown-it-footnote/markdown-it-footnote.min.js", "markdown-it-footnote 4.1.0 (MIT)"),
    ("vendor/markdown-it-deflist/markdown-it-deflist.min.js", "markdown-it-deflist 4.0.0 (MIT)"),
    ("vendor/markdown-it-abbr/markdown-it-abbr.min.js", "markdown-it-abbr 2.0.0 (MIT)"),
    ("vendor/markdown-it-sub/markdown-it-sub.min.js", "markdown-it-sub 2.0.0 (MIT)"),
    ("vendor/markdown-it-sup/markdown-it-sup.min.js", "markdown-it-sup 2.0.0 (MIT)"),
    ("vendor/markdown-it-mark/markdown-it-mark.min.js", "markdown-it-mark 4.0.0 (MIT)"),
    ("vendor/markdown-it-ins/markdown-it-ins.min.js", "markdown-it-ins 4.0.0 (MIT)"),
    ("vendor/markdown-it-task-lists/markdown-it-task-lists.min.js", "markdown-it-task-lists 2.1.0 (ISC)"),
    ("vendor/markdown-it-container/markdown-it-container.min.js", "markdown-it-container 4.0.0 (MIT)"),
    ("vendor/katex/katex.min.js", "KaTeX 0.19.1 (MIT)"),
    ("vendor/markdown-it-katex/markdown-it-katex.iife.js", "@vscode/markdown-it-katex 1.1.2 (MIT)"),
    ("vendor/markdown-it-attrs/markdown-it-attrs.iife.js", "markdown-it-attrs 5.0.1 (MIT)"),
    ("vendor/highlight.js/highlight.min.js", "highlight.js 11.13.0 (BSD-3)"),
    ("vendor/dompurify/purify.min.js", "DOMPurify 3.5.1 (Apache-2.0/MPL-2.0)"),
]

APP_JS = [
    ("md-setup.js", "render pipeline"),
    ("app.js", "app logic"),
]


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def js_safe(code):
    """Escape sequences that would end a classic <script> block or trip the
    HTML parser (script-data escaped states). Both escapes must stay valid
    wherever the sequence appears in JS source: "</script" and "<!--" occur
    inside string AND regex literals in the vendor bundles. "\\/" and
    "\\x21" (= "!") are identity escapes in every literal type, including
    the /u-mode regexes highlight.js 11 compiles its grammars from (a bare
    "\\!" is invalid there and would silently kill the grammar - seen as
    raw HTML vanishing from the syntax-colored editor)."""
    return code.replace("</script", "<\\/script").replace("<!--", "<\\x21--")


def embed_katex_fonts(css):
    """Rewrite each @font-face src to a base64 woff2 data URI (woff/ttf dropped)."""
    fonts_dir = V / "katex-fonts"

    def face_repl(match):
        face = match.group(0)
        woff = re.search(r"url\(fonts/([^)]+?\.woff2)\)", face)
        if not woff:
            return face
        data = base64.b64encode((fonts_dir / woff.group(1)).read_bytes()).decode("ascii")
        return re.sub(
            r"src:[^;}]*",
            'src:url(data:font/woff2;base64,%s) format("woff2")' % data,
            face,
            count=1,
        )

    return re.sub(r"@font-face\{[^}]*\}", face_repl, css)


def main():
    template = read("template.html")

    # ---------------------------------------------------------------- styles
    katex_css = embed_katex_fonts(read("vendor/katex/katex.min.css"))
    hljs_css = read("vendor/highlight.js/github-dark.min.css")
    app_css = read("app.css")

    # ---------------------------------------------------------------- scripts
    vendor_parts = []
    report = []
    for rel, label in VENDOR_JS:
        code = read(rel)
        vendor_parts.append("/* ===== %s ===== */\n%s" % (label, js_safe(code)))
        report.append((label, len(code)))

    app_parts = []
    for rel, label in APP_JS:
        code = read(rel)
        app_parts.append("/* ===== %s ===== */\n%s" % (label, js_safe(code)))
        report.append((label, len(code)))

    sample = read("sample.md")
    sample_js = json.dumps(sample, ensure_ascii=False)

    html = template
    for marker, value in [
        ("@@KATEX_CSS@@", katex_css),
        ("@@HLJS_CSS@@", hljs_css),
        ("@@APP_CSS@@", app_css),
        ("@@VENDOR_JS@@", "\n\n".join(vendor_parts)),
        ("@@APP_JS@@", "\n\n".join(app_parts)),
        ("@@SAMPLE@@", sample_js),
    ]:
        assert marker in html, "marker missing from template: %s" % marker
        html = html.replace(marker, value, 1)

    for marker in ["@@KATEX_CSS@@", "@@HLJS_CSS@@", "@@APP_CSS@@",
                   "@@VENDOR_JS@@", "@@APP_JS@@", "@@SAMPLE@@"]:
        assert marker not in html, "unreplaced marker left in output: %s" % marker
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")

    # ---------------------------------------------------------------- report
    total = OUT.stat().st_size
    print("built %s" % OUT)
    print("  total size: %s (%.2f MB)" % (f"{total:,}", total / 1e6))
    print("  sections:")
    print("    katex css + fonts : %8s bytes" % f"{len(katex_css):,}")
    print("    hljs theme css    : %8s bytes" % f"{len(hljs_css):,}")
    print("    app css           : %8s bytes" % f"{len(app_css):,}")
    print("    sample.md (embedded): %6s bytes" % f"{len(sample):,}")
    for label, size in report:
        print("    %-42s %8s bytes" % (label, f"{size:,}"))

    # ------------------------------------------------- syntax check of app js
    CHECK_DIR.mkdir(exist_ok=True)
    combined = "\n;\n".join(vendor_parts + app_parts)
    check_file = CHECK_DIR / "combined.js"
    check_file.write_text(combined, encoding="utf-8")
    try:
        r = subprocess.run(
            ["node", "--check", str(check_file)], capture_output=True, text=True
        )
    except FileNotFoundError:
        print("  node not found - skipped syntax check")
    else:
        if r.returncode != 0:
            print("SYNTAX CHECK FAILED:\n" + r.stderr)
            sys.exit(1)
        print("  node --check on combined scripts: OK")


if __name__ == "__main__":
    main()
