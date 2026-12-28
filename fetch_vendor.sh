#!/usr/bin/env bash
# Fetch all vendor libraries for the single-file Markdown Viewer app.
# Each package goes into its own subdirectory under vendor/.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"   # scripts/mdviewer, wherever the checkout is
V="$ROOT/vendor"
J=https://cdn.jsdelivr.net/npm

fetch() { # fetch <url> <subdir> <filename>
  mkdir -p "$V/$2"
  curl -fsSL "$1" -o "$V/$2/$3"
  printf '  %-34s %8s bytes  %s\n' "$3" "$(stat -c%s "$V/$2/$3")" "$2"
}

echo "== npm packages (jsdelivr) =="
fetch "$J/markdown-it@15.1.0/dist/browser/markdown-it.umd.min.js" markdown-it markdown-it.umd.min.js
fetch "$J/markdown-it-emoji@3.1.0/dist/markdown-it-emoji.min.js" markdown-it-emoji markdown-it-emoji.min.js
fetch "$J/markdown-it-footnote@4.1.0/dist/markdown-it-footnote.min.js" markdown-it-footnote markdown-it-footnote.min.js
fetch "$J/markdown-it-deflist@4.0.0/dist/markdown-it-deflist.min.js" markdown-it-deflist markdown-it-deflist.min.js
fetch "$J/markdown-it-abbr@2.0.0/dist/markdown-it-abbr.min.js" markdown-it-abbr markdown-it-abbr.min.js
fetch "$J/markdown-it-sub@2.0.0/dist/markdown-it-sub.min.js" markdown-it-sub markdown-it-sub.min.js
fetch "$J/markdown-it-sup@2.0.0/dist/markdown-it-sup.min.js" markdown-it-sup markdown-it-sup.min.js
fetch "$J/markdown-it-mark@4.0.0/dist/markdown-it-mark.min.js" markdown-it-mark markdown-it-mark.min.js
fetch "$J/markdown-it-ins@4.0.0/dist/markdown-it-ins.min.js" markdown-it-ins markdown-it-ins.min.js
fetch "$J/markdown-it-task-lists@2.1.1/dist/markdown-it-task-lists.min.js" markdown-it-task-lists markdown-it-task-lists.min.js
fetch "$J/markdown-it-container@4.0.0/dist/markdown-it-container.min.js" markdown-it-container markdown-it-container.min.js
fetch "$J/dompurify@3.5.1/dist/purify.min.js" dompurify purify.min.js
fetch "$J/katex@0.19.1/dist/katex.min.js" katex katex.min.js
fetch "$J/katex@0.19.1/dist/katex.min.css" katex katex.min.css

echo "== KaTeX woff2 fonts =="
for f in KaTeX_AMS-Regular KaTeX_Caligraphic-Bold KaTeX_Caligraphic-Regular \
  KaTeX_Fraktur-Bold KaTeX_Fraktur-Regular KaTeX_Main-Bold KaTeX_Main-BoldItalic \
  KaTeX_Main-Italic KaTeX_Main-Regular KaTeX_Math-BoldItalic KaTeX_Math-Italic \
  KaTeX_SansSerif-Bold KaTeX_SansSerif-Italic KaTeX_SansSerif-Regular \
  KaTeX_Script-Regular KaTeX_Size1-Regular KaTeX_Size2-Regular KaTeX_Size3-Regular \
  KaTeX_Size4-Regular KaTeX_Typewriter-Regular; do
  fetch "$J/katex@0.19.1/dist/fonts/$f.woff2" katex-fonts "$f.woff2"
done

echo "== highlight.js (cdn-release gh build) =="
GH=https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.13.0
fetch "$GH/build/highlight.min.js" highlight.js highlight.min.js
fetch "$GH/build/styles/github-dark.min.css" highlight.js github-dark.min.css

echo "== markdown-it-attrs + math plugin (bundle ESM source with esbuild) =="
AB="$ROOT/attrs-build"
rm -rf "$AB"
mkdir -p "$AB"
cat > "$AB/entry.mjs" <<'EOF'
import attrs from 'markdown-it-attrs';
window.markdownItAttrs = attrs.default ?? attrs;
EOF
# attrs only requires markdown-it to read its default fence renderer for a
# comparison; stub it out so we do not bundle a second copy of markdown-it.
cat > "$AB/md-stub.cjs" <<'EOF'
module.exports = function () { return { renderer: { rules: { fence: function () {} } } }; };
EOF
# Math plugin: alias its `require('katex')` to the already-loaded global.
cat > "$AB/entry-katex.mjs" <<'EOF'
import mk from '@vscode/markdown-it-katex';
window.markdownItKatex = mk.default ?? mk;
EOF
cat > "$AB/katex-shim.cjs" <<'EOF'
module.exports = globalThis.katex;
EOF
(cd "$AB" && npm init -y >/dev/null 2>&1 && npm install --no-audit --no-fund --silent markdown-it-attrs@5.0.1 @vscode/markdown-it-katex@1.1.2 esbuild >/dev/null 2>&1)
mkdir -p "$V/markdown-it-attrs" "$V/markdown-it-katex"
(cd "$AB" && ./node_modules/.bin/esbuild entry.mjs --bundle --minify --format=iife --alias:markdown-it="$AB/md-stub.cjs" --outfile="$V/markdown-it-attrs/markdown-it-attrs.iife.js")
(cd "$AB" && ./node_modules/.bin/esbuild entry-katex.mjs --bundle --minify --format=iife --alias:katex="$AB/katex-shim.cjs" --outfile="$V/markdown-it-katex/markdown-it-katex.iife.js")
printf '  %-34s %8s bytes  %s\n' "markdown-it-attrs.iife.js" "$(stat -c%s "$V/markdown-it-attrs/markdown-it-attrs.iife.js")" "markdown-it-attrs (built)"
printf '  %-34s %8s bytes  %s\n' "markdown-it-katex.iife.js" "$(stat -c%s "$V/markdown-it-katex/markdown-it-katex.iife.js")" "markdown-it-katex (built)"

echo "== done =="
du -sh "$V"
