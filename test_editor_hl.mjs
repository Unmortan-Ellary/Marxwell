// Node test: the editor's source coloring (Edit Source right panel mirror).
// highlightSource() in md-setup.js must color EVERY construct the viewer
// supports when demo.md is loaded: front matter as YAML, fenced code bodies
// in their own languages, and all plugin syntax (abbr/footnote defs, emoji,
// math, sub/sup, mark/ins, task checkboxes, containers, deflists, Pandoc
// attributes, autolinks, hr, hard breaks, escapes) — and must never eat or
// duplicate a single character of the source.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const V = path.join(ROOT, 'vendor');

globalThis.window = globalThis;
function loadScript(rel, exportGlobal) {
  const raw = fs.readFileSync(path.join(V, rel), 'utf8');
  const code = exportGlobal ? `${raw}\n;globalThis.${exportGlobal} = ${exportGlobal};` : raw;
  const fn = new Function('module', 'exports', 'define', 'require', code);
  fn(undefined, undefined, undefined, undefined);
}
const scripts = [
  'markdown-it/markdown-it.umd.min.js',
  'markdown-it-emoji/markdown-it-emoji.min.js',
  'markdown-it-footnote/markdown-it-footnote.min.js',
  'markdown-it-deflist/markdown-it-deflist.min.js',
  'markdown-it-abbr/markdown-it-abbr.min.js',
  'markdown-it-sub/markdown-it-sub.min.js',
  'markdown-it-sup/markdown-it-sup.min.js',
  'markdown-it-mark/markdown-it-mark.min.js',
  'markdown-it-ins/markdown-it-ins.min.js',
  'markdown-it-task-lists/markdown-it-task-lists.min.js',
  'markdown-it-container/markdown-it-container.min.js',
  'katex/katex.min.js',
  'markdown-it-katex/markdown-it-katex.iife.js',
  'markdown-it-attrs/markdown-it-attrs.iife.js',
  'highlight.js/highlight.min.js'
];
for (const s of scripts) loadScript(s, s === 'highlight.js/highlight.min.js' ? 'hljs' : null);
new Function('module', 'exports', 'define', 'require',
  fs.readFileSync(path.join(ROOT, 'md-setup.js'), 'utf8'))(undefined, undefined, undefined, undefined);

const HS = globalThis.MDPipeline.highlightSource;
let failures = 0;
function check(name, cond, extra) {
  const ok = Boolean(cond);
  if (!ok) failures++;
  console.log(`${ok ? '  ok ' : 'FAIL '} ${name}${!ok && extra !== undefined ? `  -> ${String(extra).slice(0, 180)}` : ''}`);
}

// strip tags AND decode the entities hljs legitimately escapes (& < > " ')
const strip = html => html
  .replace(/<[^>]+>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');

// ================================================== demo.md: full sweep
const demo = fs.readFileSync(path.join(ROOT, '..', '..', 'demo.md'), 'utf8');
const colored = HS(demo);

check('D00 round-trip: colored output is the whole demo text',
  strip(colored) === demo, JSON.stringify([strip(colored).slice(0, 80), demo.slice(0, 80)]));

// per-construct coloring on the real demo.md
const has = (re, name) => check(name, re.test(colored), colored.slice(0, 200));
has(/<span class="hljs-attr">title:<\/span> <span class="hljs-string">Markdown<\/span>/,
  'D01 front matter colored as YAML (attr + string)');
has(/<span class="hljs-section">[^<]*# Markdown Viewer — Feature Demo<\/span>/,
  'D02 H1 heading as hljs-section');
has(/<span class="hljs-section">[^<]*## Text formatting<\/span>/,
  'D03 H2 heading as hljs-section');
has(/<span class="hljs-strong">\*\*Bold\*\*<\/span>/, 'D04 bold as hljs-strong');
has(/<span class="hljs-emphasis">\*italic\*<\/span>/, 'D05 italic as hljs-emphasis');
has(/<span class="hljs-code">`inline code`<\/span>/, 'D06 inline code as hljs-code');
has(/<span class="hljs-symbol">\*\[HTML\]: HyperText Markup Language<\/span>/,
  'D07 abbr definition as hljs-symbol (was: whole-line italic)');
has(/:tada:.*?hljs-built_in|hljs-built_in[^>]*>:tada:/, 'D08 :emoji: as hljs-built_in');
has(/<span class="hljs-operator">\\\*<\/span>not italic/, 'D09 escaped \* as hljs-operator');
has(/<span class="hljs-bullet">-<\/span> <span class="hljs-literal">\[ \]<\/span> Task: unchecked/,
  'D10 unchecked task checkbox as hljs-literal');
has(/<span class="hljs-bullet">-<\/span> <span class="hljs-addition">\[x\]<\/span> Task: completed/,
  'D11 checked task checkbox as hljs-addition');
has(/<span class="hljs-bullet">1\.<\/span> Ordered item/,
  'D12 ordered list bullet as hljs-bullet');
has(/<span class="hljs-meta">\| ---+ \| :-------: \| ---+ \|<\/span>|<span class="hljs-meta">[^<]*\| -+ \| :----+: \| -+ \|[^<]*<\/span>/,
  'D13 table separator row as hljs-meta');
has(/<span class="hljs-code">```javascript\n<\/span>/, 'D14 fence opening line as hljs-code');
has(/<span class="hljs-keyword">function<\/span> <span class="hljs-title function_">debounce<\/span>/,
  'D15 js fence body colored as javascript (keyword + title)');
has(/<span class="hljs-keyword">def<\/span>/, 'D16 python fence body colored as python');
has(/<span class="hljs-comment"># Bundle everything into one file<\/span>/,
  'D17 bash fence body colored as bash (comment)');
has(/<span class="hljs-attr">&quot;name&quot;<\/span><span class="hljs-punctuation">:<\/span> <span class="hljs-string">&quot;markdown-viewer&quot;<\/span>/,
  'D18 json fence body colored as json');
has(/<span class="hljs-string">\$E = mc\^2\$<\/span>/, 'D19 inline math $...$ as hljs-string');
has(/<span class="hljs-string">\$\$[\s\S]*?e\^\{-x\^2\}\\,dx[\s\S]*?\$\$<\/span>/,
  'D20 display math $$...$$ as hljs-string');
has(/<span class="hljs-quote">&gt; Simple blockquote\.<\/span>/, 'D21 blockquote as hljs-quote');
has(/<span class="hljs-meta">::: tip Pro tip<\/span>/, 'D22 ::: container line as hljs-meta');
has(/<span class="hljs-meta">:::<\/span>/, 'D23 ::: closer as hljs-meta');
has(/<span class="hljs-symbol">\[\^1\]: This is the first footnote\.<\/span>/,
  'D24 footnote definition as hljs-symbol (was: link-colored)');
has(/Here is a footnote reference,<span class="hljs-symbol">\[\^1\]<\/span>/,
  'D25 footnote reference [^1] as hljs-symbol');
has(/<span class="hljs-meta">:<\/span> A lightweight markup language/,
  'D26 deflist : marker as hljs-meta');
has(/<span class="hljs-section">### A heading carrying an id \{#custom-anchor\}<\/span>/,
  'D27 heading with {#id} colored as section (id included)');
has(/<span class="hljs-attribute">\{\.accent\}<\/span>/, 'D28 {.class} as hljs-attribute');
has(/<span class="hljs-tag">&lt;<span class="hljs-name">details<\/span>&gt;<\/span>/,
  'D29 raw HTML as xml (hljs-tag + hljs-name)');
has(/<span class="hljs-name">kbd<\/span>/, 'D30 <kbd> colored via xml subgrammar');
has(/<span class="hljs-string">\[katex\]: https:\/\/katex\.org[^<]*<\/span>|<span class="hljs-link">https:\/\/katex\.org[^<]*<\/span>/,
  'D31 reference link definition colored');
has(/<span class="hljs-link">https:\/\/github\.com<\/span>/,
  'D32 bare URL autolink as hljs-link');
has(/line<span class="hljs-operator">\\<\/span>\nnext line/,
  'D33 hard-break backslash as hljs-operator');
has(/<span class="hljs-meta">---<\/span>/, 'D34 --- hr as hljs-meta');
has(/<span class="hljs-built_in">~2~<\/span>|<span class="hljs-built_in">H~2~O[^<]*|subscript H<span class="hljs-built_in">~2~<\/span>O/,
  'D35 subscript H~2~O as hljs-built_in');
has(/<span class="hljs-built_in">\^2\^<\/span>/, 'D36 superscript x^2^ as hljs-built_in');
has(/<span class="hljs-title function__">==highlighted text==<\/span>/,
  'D37 ==mark== as hljs-title.function_');
has(/<span class="hljs-addition">\+\+inserted text\+\+<\/span>/, 'D38 ++ins++ as hljs-addition');

// ============================================ targeted edge cases
console.log('\n--- edge cases');
function T(name, src, re) {
  let out;
  try { out = HS(src); } catch (e) { out = 'ERR ' + e.message; }
  const ok = typeof re === 'function' ? re(out) : re.test(out);
  check(name, ok, out.slice(0, 200));
}

T('E01 CRLF source survives', '# H\r\n\r\ntext\r\n', /^\s*<span class="hljs-section"># H<\/span>/);
T('E02 CRLF round-trip', 'a\r\nb\r\n', out => strip(out) === 'a\r\nb\r\n');
T('E03 empty source', '', out => strip(out) === '');
T('E04 front matter only', '---\nx: 1\n---\n', /hljs-attr/);
T('E05 unclosed front matter is markdown, not yaml', '---\ntitle: never closed\n# H',
  out => !/hljs-attr/.test(out));
T('E06 unclosed fence body still colored', '```js\nlet x = 1;\n',
  /hljs-keyword[^>]*>let/);
T('E07 unknown fence language falls back sanely', '```notalang\nsome words\n```\n',
  out => strip(out) === '```notalang\nsome words\n```\n');
T('E08 ~~~ fences handled', '~~~\nplain code\n~~~\n', /hljs-code/);
T('E09 ~~~ fence content not markdown-colored', '~~~\nplain **code**\n~~~\n',
  out => !/hljs-strong/.test(out));
T('E10 indented fence', '  ```\n  indented code\n  ```\n', /hljs-code/);
T('E11 fence with extra info string', '```js extra info\nlet x\n```\n', /hljs-keyword/);
T('E12 fence survives inner ``` (round-trip + fence lines code-colored)',
  '```\ncode with ``` inside\n```\n',
  out => strip(out) === '```\ncode with ``` inside\n```\n' &&
         (out.match(/hljs-code/g) || []).length >= 2);
T('E13 inline code with pipe inside table', '| `x|y` |\n|---|\n| plain |\n',
  /hljs-code/);
T('E14 C++ not insertion', 'C++ is great\n', out => !/hljs-addition/.test(out));
T('E15 money dollars not math', 'Dollar amounts: $5 and $10 are not math.\n',
  out => !/hljs-string/.test(out));
T('E16 spaced $ not math', 'I owe you $ 20.\n', out => !/hljs-string/.test(out));
T('E17 == with inner spaces not mark', '== spaced == is not marked\n',
  out => !/hljs-title/.test(out));
T('E18 spaced ^ and ~ stay plain', 'a ~ b and 2 ^ 3\n',
  out => !/hljs-built_in/.test(out));
T('E19 time 10:30 not emoji', 'time 10:30 and ratio a:b:c\n',
  out => !/hljs-built_in/.test(out));
T('E20 plain [ ] mid-text not checkbox', 'plain [ ] not task\n',
  out => !/hljs-literal/.test(out));
T('E21 bold-italic *** x *** still works', '***bold italic***\n', /hljs-strong/);
T('E22 setext H1 still section', 'Title\n===\n', /hljs-section/);
T('E23 setext H2 still section (hr rule not eaten)', 'Title\n---\n',
  /hljs-section/);
T('E24 bare --- hr still meta after setext', 'para\n\n---\n\nnext', /hljs-meta">---<\/span>/);
T('E25 reference-style link text still colored', '[text][katex]\n', /hljs-string/);
T('E26 [^ref] vs [^1]: ordering guard', 'a[^1] b\n\n[^1]: def\n', out => {
  const a = out.indexOf('[^1]'); const b = out.indexOf('[^1]:');
  return a !== -1 && b !== -1 && a < b;
});
T('E27 chinese heading colors', '# 中文标题 🎉\n', /hljs-section/);
T('E28 unicode round-trip', '# 中文 🇺🇸 a​b\n', out => strip(out) === '# 中文 🇺🇸 a​b\n');
T('E29 idempotent (second call identical)', demo, out => out === colored);
T('E30 emoji :+1: with plus', ':+1:\n', /hljs-built_in[^>]*>:\+1:/);

// ============================================ hostile inputs must not throw
console.log('\n--- hostile');
const hostile = [
  '', '\n', '```\n', '~~~\n', '```\n```\n', '```js\n', '---\n', '---\n---\n',
  '---\nunclosed fm\n# H\n', '$$$$\n', '$$\n$$\n', '$x$\n', '``` ` ```\n',
  '======', '++++++', '\\', '\n\n\n', '   \t   \n', 'a'.repeat(100) + '\n'.repeat(50),
  '<'.repeat(2000) + 'a'.repeat(2000), '*'.repeat(5000), '$'.repeat(2000),
  '|'.repeat(500), '{'.repeat(500), ':'.repeat(500), ':\n'.repeat(300),
  '::: note\nunclosed', '*[unclosed\n', '[^]:\n', '\\$\\$\\$\n', '---\r\nt: 1\r\n---\r\n# H\r\n'
];
hostile.forEach((md, i) => {
  let out, ok = true;
  try { out = HS(md); ok = strip(out) === md; } catch (e) { out = 'THREW: ' + e.message; ok = false; }
  check(`H${String(i + 1).padStart(2, '0')} hostile no throw + round-trip`, ok,
    `${String(out).slice(0, 60)} vs ${JSON.stringify(md.slice(0, 40))}`);
});

// performance sanity: demo.md repaint should stay well under a frame burst
const t0 = performance.now();
for (let i = 0; i < 20; i++) HS(demo);
const ms = (performance.now() - t0) / 20;
check(`P01 demo.md highlight ~${ms.toFixed(1)}ms (budget 30ms)`, ms < 30, ms);

console.log(failures === 0 ? '\nALL EDITOR-HL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
