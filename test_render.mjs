// Node test: load the vendor UMD bundles the way a browser would (as classic
// scripts attaching globals), run the shared pipeline from md-setup.js, and
// assert that every supported markdown feature renders.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const V = path.join(ROOT, 'vendor');

// Simulate a classic-script browser environment.
globalThis.window = globalThis;

function loadScript(rel, exportGlobal) {
  const raw = fs.readFileSync(path.join(V, rel), 'utf8');
  // "var x = ..." top-level declarations attach to the global in a real
  // classic <script>, but stay local inside a Function wrapper - export them.
  const code = exportGlobal ? `${raw}\n;globalThis.${exportGlobal} = ${exportGlobal};` : raw;
  // Hide CommonJS/AMD so each UMD takes its browser-global branch.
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
  'katex/katex.min.js',                       // must load before the math plugin
  'markdown-it-katex/markdown-it-katex.iife.js',
  'markdown-it-attrs/markdown-it-attrs.iife.js',
  'highlight.js/highlight.min.js'   // loads hljs as a top-level var
];
for (const s of scripts) {
  loadScript(s, s === 'highlight.js/highlight.min.js' ? 'hljs' : null);
}

// Load the shared pipeline exactly as the app does.
new Function('module', 'exports', 'define', 'require',
  fs.readFileSync(path.join(ROOT, 'md-setup.js'), 'utf8'))(undefined, undefined, undefined, undefined);

const { render } = globalThis.MDPipeline;
const sample = fs.readFileSync(path.join(ROOT, 'sample.md'), 'utf8');

// ---------------------------------------------------------------- assertions
let failures = 0;
function check(name, cond, extra) {
  const ok = Boolean(cond);
  if (!ok) failures++;
  console.log(`${ok ? '  ok ' : 'FAIL '} ${name}${!ok && extra !== undefined ? `  -> ${String(extra).slice(0, 160)}` : ''}`);
}

const t0 = performance.now();
const { html, frontMatter } = render(sample);
const ms = (performance.now() - t0).toFixed(1);

console.log(`rendered sample.md: ${html.length} bytes of HTML in ${ms} ms\n`);

check('front matter extracted', frontMatter === 'title: Markdown Feature Demo\nauthor: Markdown Viewer', frontMatter);
check('front matter stripped from body', !html.includes('title: Markdown Feature Demo'));
check('GFM table', /<table data-line-start="\d+"/.test(html) && /<th[^>]*>/.test(html));
check('task list items', html.includes('class="task-list-item"') && (html.match(/<input/g) || []).length >= 3);
check('footnotes section', html.includes('class="footnotes"') && html.includes('fnref1'));
check('definition list', /<dl data-line-start="\d+"/.test(html) && /<dt[^>]*>/.test(html));
check('abbreviation', html.includes('<abbr title="HyperText Markup Language">'));
check('subscript', html.includes('H<sub>2</sub>O'));
check('superscript', html.includes('x<sup>2</sup>'));
check('highlight (mark)', html.includes('<mark>highlighted text</mark>'));
check('inserted (ins)', html.includes('<ins>inserted text</ins>'));
check('strikethrough (s)', html.includes('<s>strikethrough</s>'));
check('emoji', html.includes('🎉') && html.includes('🚀'));
check('linkify autolink', html.includes('href="https://github.com"'));
check('reference link', html.includes('href="https://katex.org"'));
check('hljs javascript', html.includes('language-javascript') && html.includes('hljs-keyword'));
check('hljs python', html.includes('language-python') && html.includes('hljs-keyword'));
check('hljs bash + json', html.includes('language-bash') && html.includes('language-json'));
check('inline math', html.includes('class="katex"') && !html.includes('katex-error'));
check('display math', html.includes('katex-display') || html.includes('katex-block'));
check('container tip callout', html.includes('callout-tip') && html.includes('Pro tip'));
check('container danger callout', html.includes('callout-danger') && html.includes('Careful'));
check('pandoc attrs on heading', html.includes('id="custom-anchor"'));
check('pandoc attrs inline class', html.includes('<em class="accent">styled text</em>'));
check('pandoc attrs paragraph class', /<p class="accent"[^>]*>/.test(html));
check('raw html details/kbd/svg', html.includes('<details>') && html.includes('<kbd>') && html.includes('<svg'));
check('hard break', html.includes('<br>'));
check('blockquote present', /<blockquote[^>]*>/.test(html));

// ---- style contracts the rendered panel depends on (app.css source)
const css = fs.readFileSync(path.join(ROOT, 'app.css'), 'utf8');
check('.accent rule exists (attrs styling is not dead class)',
  /\.markdown-body \.accent\s*\{[^}]*color/.test(css));
check('accent paragraph bar rule exists', /p\.accent\s*\{[^}]*border-left/.test(css));
check('all id-bearing elements get the topbar scroll seat',
  /\.markdown-body \[id\]\s*\{[^}]*scroll-margin-top/.test(css));
check('print accent color exists', /@media print[\s\S]*\.accent \{ color: #8f2525/.test(css));

// ---------------------------------------------------------------- edge cases
const edge = render([
  'Dollar amounts: $5 and $10 are not math.',   // no inline math
  '',
  'Escaped \\$sign stays literal.',              // escaped dollar
  '',
  'C++ is not ++inserted++ alone here:',        // C++ literal
  '',
  '== spaced == is not marked text.',           // needs no inner spaces
  '',
  'Currency: I owe you $ 20 and nothing else.'  // spaced $ never opens math here
].join('\n')).html;

check('edge: no false math for $5/$10', !edge.includes('class="katex"'), edge);
check('edge: escaped dollar literal', edge.includes('$sign'));
check('edge: C++ literal', edge.includes('C++'));
check('edge: spaced == not marked', !edge.includes('<mark>'));
check('edge: lone spaced $ not math', !edge.includes('katex'));

// ------------------------------------------------- source line map (edit-point sync)
console.log('\nline map:');
const lm = globalThis.MDPipeline.render(
  '# Title\n\nParagraph text.\n\n```js\nlet x = 1;\n```\n\n- one\n- two\n').html;
check('heading carries data-line-start="0"', /<h1[^>]*data-line-start="0"/.test(lm), lm.slice(0, 160));
check('paragraph mapped to line 2', /data-line-start="2"/.test(lm), lm);
check('fenced code block mapped to line 4', /data-line-start="4"/.test(lm), lm);
check('list items mapped', /<li[^>]*data-line-start="8"/.test(lm), lm);

check('front matter line offset',
  globalThis.MDPipeline.render('---\ntitle: T\nauthor: A\n---\n# H\n').lineOffset === 4);
check('no front matter -> offset 0',
  globalThis.MDPipeline.render('# No FM\n').lineOffset === 0);

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
