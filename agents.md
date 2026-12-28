# Marxwell — Markdown Viewer v0.822

A single HTML file that renders Markdown completely offline. No install, no
network, no build step — just open the file.

## How to use

- Double-click `Marxwell.html` (any modern browser).
- Drop a `.md` file anywhere on the page, press `Ctrl+O` to browse, or paste
  a copied `.md` file or markdown text with `Ctrl+V`.
- Open the document outline by hovering the left edge of the page, with the
  outline button, or with `Ctrl+Q` (`Esc` closes it) — the button and
  hotkey are the only way in on touch screens and narrow windows, where the
  hover strip is disabled.
- On phones (below ~640px) the top bar stacks in two rows: the logo and
  the open file's name on top, the cached-file squares and the control
  buttons below them (cached left, controls right), so the two groups
  never collide however many files are cached.
- Top-right icon buttons: outline, open file (`Ctrl+O`), save file
  (`Ctrl+S`), edit source (`Ctrl+E`), print (`Ctrl+P`).
- **Edit Source is always available.** From the start screen it opens a
  fresh `new.md` straight into the editor, so you can compose a new file —
  the start screen's **Create File** button is the same thing with one
  press, and so is a click on the fox logo (it squeaks too). Double-click
  the document name (in the top bar or the status bar) to rename it, then
  save with `Ctrl+S`. An empty document is kept like any other; removing
  one is the snapshot dock's right-click job.

## Editing

Press **Edit Source** (or `Ctrl+E`): the preview slides to the left half and
a raw markdown editor slides in from the right, as an even 50/50 split. The
source is syntax-colored with the same highlighter and theme as the rendered
code blocks — and every construct the viewer supports gets its own color:
headings, emphasis, inline code, links and raw HTML, but also front matter
(as YAML), fenced code bodies (in the fence's own language), abbreviation
and footnote definitions, `:emoji:`, inline and display math, sub/superscript,
highlight/insert, task checkboxes, table separators, containers, definition
lists and Pandoc attribute blocks — so the structure reads at a glance while
you write. Every edit re-renders the left
preview instantly; long lines wrap. `Tab`
indents with two spaces and stays on the undo stack (`Ctrl+Z` removes it).
The preview follows the edit point: when you type somewhere that is scrolled out
of view, it jumps back so the result of that edit is on screen (blocks
already in view are left alone). On narrow windows (below ~820px) the
preview hides while editing and the editor takes the full width, so writing
keeps the space it needs. Save the current document as a `.md` file any time
with the save button or `Ctrl+S`; double-click the document name in the top
bar or status bar to rename it for saving and for the next session.

## Session Memory

Reload the page or restart your PC and the viewer picks up exactly where you
left off: the open document (including unsaved edits), the view mode, the
reading position and the editor caret are stored in your browser's local
storage one second after your last change, and restored on the next open -
nothing leaves your machine. The reading position is restored through the
document outline: the section whose outline entry was highlighted when you
left (the active header) is scrolled to the top of the page, exactly as if
you had clicked it in the outline, so you resume reading from the header you
were actually in rather than from an arbitrary pixel offset. A corrupted or
incompatible stored session is detected and ignored, and a document too
large for local storage simply skips saving.

## Features

- CommonMark + GFM: tables, task lists, strikethrough, autolinks
- Footnotes, definition lists, abbreviations, sub/sup, insert/highlight,
  Pandoc-style attribute blocks — `.accent` content ships styled (red text
  for inline spans, a red left bar for paragraphs), and every element that
  carries an id (footnote references, footnote items, `{#custom-id}`
  attribute blocks) scrolls to a clear seat below the top bar, so both the
  footnote hop and the back-arrow land visible instead of under it
- KaTeX math (inline and display)
- Syntax-highlighted code blocks (40+ languages) with copy button
- Live split-view editing with instant preview
- Obsidian-style `> [!note]` callouts and `::: container` blocks
- Emoji, sanitized raw HTML, front-matter panel, word/read-time stats
- Click any image to zoom it into a full-screen view (the page dims behind
  it); click again to zoom it back to its place — no zoom UI, just the
  image, the dim, and the glide
- Recent documents: the last three opened live as small square buttons
  dead-center in the top bar. The newest enters at the right edge and older
  ones step left (hover enlarge is the only animation), each keeping its
  color for life (dark violet, dark gold, dark emerald; the fourth born
  takes the color of the one it evicts). They are icon-only (the name
  appears on hover), open their cached snapshot on a press without
  reordering — pressing the snapshot of the document already on screen does
  nothing — and each snapshot remembers the reading position the same way
  the session does — restored through the identical jump-to-nearest-heading
  system the app start uses, so a swap returns you to the section you were
  reading. A right-click removes an entry, so the three slots are yours to
  manage — deleting the snapshot of the open document falls forward to the
  newest survivor, and deleting the last one returns to the start screen
  (the whole cache can be cleared by hand this way — it is also the only
  way to remove an empty composed document, closing the editor on one keeps
  it like any other file). Everything is stored in local storage and returns on the next
  start
- Dark interface, print-friendly light output, works from `file://`

Everything — parser, math, highlighter, fonts — is embedded in the one HTML
file (~1.1 MB). Source and build script live in `scripts/mdviewer/`:
`python3 scripts/mdviewer/build.py` rebuilds `download/Marxwell.html` from
`template.html` + `app.js` + `app.css` + `vendor/` (no network needed).
Node tests: `node scripts/mdviewer/test_render.mjs`,
`node scripts/mdviewer/test_editor_hl.mjs` (editor source coloring over
demo.md, edge cases and hostile inputs) and
`node scripts/mdviewer/stress.mjs`.
