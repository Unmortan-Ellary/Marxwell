---
title: Markdown Feature Demo
author: Markdown Viewer
---

# Markdown Viewer — Feature Demo

Welcome! This document exercises **every syntax feature** the viewer supports.
Drop any `.md` file onto the window to replace it.

## Text formatting

**Bold**, *italic*, ***bold italic***, ~~strikethrough~~, ++inserted text++,
==highlighted text==, subscript H~2~O, superscript x^2^, `inline code`, and
[links](https://commonmark.org). Bare URLs are auto-linked too:
https://github.com — try clicking one.

*[HTML]: HyperText Markup Language

HTML is an abbreviation — hover it to see the tooltip. Emoji work as well:
:tada: :rocket: :+1: :sparkles: :heart:

Escaped characters stay literal: \*not italic\*, \$5 and \$10, \_\_foo\_\_.

## Lists

- Unordered item
- Another item
  - Nested item
    - Deeply nested item
- Back to level one

1. Ordered item
2. Another ordered item
   1. Nested ordered item

- [ ] Task: unchecked
- [x] Task: completed
- [ ] Task: disabled in view mode

## Tables (GFM)

| Feature          | Supported | Plugin                 |
| ---------------- | :-------: | ---------------------- |
| Tables           |  &#10003;  | built into markdown-it  |
| Task lists       |  &#10003;  | markdown-it-task-lists |
| Footnotes        |  &#10003;  | markdown-it-footnote   |
| Math             |  &#10003;  | markdown-it-katex      |
| Live editing     |  &#10003;  | built-in split editor  |

## Code with syntax highlighting

```javascript
// A tiny debounce helper
function debounce(fn, wait = 150) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export { debounce };
```

```python
from dataclasses import dataclass

@dataclass
class Point:
    x: float
    y: float

    def norm(self) -> float:
        return (self.x ** 2 + self.y ** 2) ** 0.5
```

```bash
# Bundle everything into one file
npm install --omit=dev
zip -r release.zip dist/
```

```json
{
  "name": "markdown-viewer",
  "offline": true,
  "dependencies": { "markdown-it": "^15.1.0" }
}
```

An inline example: `const md = markdownit({ html: true })` renders inside text.

## Math (KaTeX)

Inline math like $E = mc^2$ or $\sqrt{a^2 + b^2}$ flows with the text:

$$
\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}
$$

$$
\begin{pmatrix} a & b \\ c & d \end{pmatrix}
\begin{pmatrix} x \\ y \end{pmatrix}
=
\begin{pmatrix} ax + by \\ cx + dy \end{pmatrix}
$$

## Blockquotes and callouts

> Simple blockquote.
>
> > Nested blockquote with **bold** and `code`.

> [!NOTE] Obsidian-style callouts
> Lines starting with `[!NOTE]` inside a blockquote become callouts.

> [!WARNING]
> Callout types: note, info, tip, success, question, warning, danger, bug, example.

::: tip Pro tip
Pandoc-style containers (`::: name`) also render as callouts.
:::

::: danger Careful
This one is red. Give it a custom title by adding text after the name.
:::

## Footnotes

Here is a footnote reference,[^1] and here is a longer one.[^note]

[^1]: This is the first footnote.
[^note]: Footnotes with multiple words work too.
    Indented lines continue the footnote body.

## Definition lists

Markdown
: A lightweight markup language with plain-text formatting syntax

markdown-it
: The CommonMark parser rendering this document, with plugins

## Attributes (Pandoc style)

### A heading carrying an id {#custom-anchor}

Inline elements can carry classes too: *styled text*{.accent} (accent color),
and paragraphs support attribute blocks on the next line:

This paragraph gets a class
{.accent}

## Raw HTML

<details>
<summary>Click to expand (details/summary)</summary>
Raw HTML passes through — after sanitizing — so <b>tags</b>, <u>underline</u>
and <span style="color:#c85050">inline styles</span> survive.
</details>

Keyboard input: <kbd>Ctrl</kbd> + <kbd>O</kbd> opens a file, <kbd>Ctrl</kbd> + <kbd>P</kbd> prints.

Inline SVG via raw HTML:

<svg width="140" height="44" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Demo badge">
  <rect width="140" height="44" rx="10" fill="#191a1e" stroke="#35363e"/>
  <text x="70" y="28" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#c85050">100% offline</text>
</svg>

## Links and media

- [CommonMark spec](https://spec.commonmark.org/)
- [markdown-it on GitHub](https://github.com/markdown-it/markdown-it)
- Reference-style links: [KaTeX][katex]

[katex]: https://katex.org "The fastest math typesetting library"

Images: use `data:` URIs (they travel inside the markdown text) or absolute
`https://` URLs. Relative paths like `images/flag.png` have no folder context
in a dropped file, so they cannot be loaded — Marxwell opens single files and
pasted text only.

## Breaks and rules

Line one
Line two (same paragraph — CommonMark soft break)

A hard break after this line\
next line continues.

---

That's everything. Drop your own file to see it rendered.
