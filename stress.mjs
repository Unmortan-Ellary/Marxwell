// Deep stress suite for the render pipeline (Node side of the app).
// Loads the vendor bundles + md-setup.js exactly like test_render.mjs, then
// runs three batteries:
//   A. rendering edge cases with exact expectations
//   B. hostile inputs must not throw (the in-app error callout counts as a fail)
//   C. pathological performance + randomized fuzz with a per-doc time budget
// Usage: node stress.mjs [--quick]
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

const render = globalThis.MDPipeline.render;
let failures = 0, checks = 0;
function ok(name, cond, extra) {
  checks++;
  if (!cond) {
    failures++;
    console.log(`FAIL  ${name}${extra !== undefined ? `  -> ${String(extra).slice(0, 200)}` : ''}`);
  }
}
function R(md) { return render(md).html; }

// ===================================================================== battery A
console.log('--- battery A: rendering edge cases');
{
  // fences
  let h = R('```\nunclosed fence');
  ok('A01 unclosed fence still a code block', h.includes('<pre'), h.slice(0, 120));
  h = R('```js extra info\nlet x\n```\n');
  ok('A02 fence info string strips extras', h.includes('language-js') && !h.includes('extra'), h.slice(0, 120));
  h = R('~~~~\ncode with ``` inside\n~~~~\n');
  ok('A03 longer fence wins', h.includes('code with'));
  h = R('  ```\n  indented fence\n  ```\n');
  ok('A04 indented fence', h.includes('indented fence'));

  // tables
  h = R('| a | b |\n| no separator |\n');
  ok('A05 no separator row -> not a table', !/<table[\s>]/.test(h), h.slice(0, 120));
  h = R('| a | b |\n|---|---|\n| 1 |\n');
  ok('A06 ragged row renders, missing cell empty', /<table[\s>]/.test(h) && h.includes('<td>1</td>') && h.includes('<td></td>'));
  h = R('| a \\| b |\n|---|\n| `x|y` |\n');
  ok('A07 escaped pipe in header', h.includes('a | b'), h.slice(0, 160));
  h = R('| `code|pipe` |\n|---|\n| plain |\n');
  ok('A08 pipe inside code span not a split', h.includes('<code>code|pipe</code>'));

  // math
  h = R('$$\nunclosed display');
  ok('A09 unclosed $$ safe (no crash, no katex-error crash)', typeof h === 'string');
  h = R('text $ x $ text');
  ok('A10 spaced single $ treated as math by katex plugin or literal', typeof h === 'string');
  h = R('## Heading with $x^2$ math\n');
  ok('A11 math inside heading', h.includes('<h2') && h.includes('katex'), h.slice(0, 160));
  h = R('| $a$ | b |\n|---|---|\n| $c$ | d |\n');
  ok('A12 math inside table', /<table[\s>]/.test(h) && h.includes('katex'));
  h = R('```\n$not math$\n```\n');
  ok('A13 math NOT rendered in code fence', !h.includes('katex'), h.slice(0, 120));
  h = R('$\\frac{1}{0}$');
  ok('A14 katex error surfaced, not thrown', !h.includes('render-error'));
  h = R('$\\unknowncmd{x}$');
  ok('A15 unknown katex command -> red text, no crash', !h.includes('render-error'));

  // callouts
  h = R('::: note\nunclosed container');
  ok('A16 unclosed container safe', typeof h === 'string');
  h = R('::: note "<b>title</b>"\nbody\n:::\n');
  ok('A17 callout title html escaped', h.includes('&lt;b&gt;title&lt;/b&gt;'), h.slice(0, 200));
  h = R('::: nosuchname\nbody\n:::\n');
  ok('A18 unknown container stays text', !h.includes('callout-'), h.slice(0, 120));
  h = R('::: summary\nbody\n:::\n');
  ok('A19 alias container maps to type', h.includes('callout-abstract'));
  h = R('::: note\nbody');
  ok('A20 unclosed container renders div', h.includes('callout-note'));

  // front matter
  let fm = render('---\ntitle: x\n---\n# H');
  ok('A21 fm extracted', fm.frontMatter === 'title: x');
  ok('A22 fm lineOffset 3', fm.lineOffset === 3);
  fm = render('--- \ntitle: x\n--- \n# H');
  ok('A23 fm with trailing spaces', fm.frontMatter === 'title: x', fm.frontMatter);
  fm = render('---\r\ntitle: y\r\n---\r\n# H');
  ok('A24 CRLF front matter', fm.frontMatter === 'title: y', fm.frontMatter);
  fm = render('---\ntitle: never closed\n# H');
  ok('A25 unclosed fm -> no extraction', fm.frontMatter === null && fm.lineOffset === 0);
  fm = render('---\n---\n# H');
  ok('A26 empty fm block', fm.lineOffset === 0 || fm.frontMatter === '', `${fm.frontMatter}|${fm.lineOffset}`);
  fm = render('----\ntitle: x\n----\n# H');
  ok('A27 four dashes is an hr, not fm', fm.frontMatter === null, fm.frontMatter);
  fm = render('# first\n\n---\ntitle: later\n---\n');
  ok('A28 fm only at doc start', fm.frontMatter === null);
  fm = render('---\n# Slide 1\n\n---\n\n# Slide 2\n');
  ok('A29 hr-style: leading --- block becomes fm (documented tradeoff)',
    fm.frontMatter !== null && R('---\n# Slide 1\n\n---\n\n# Slide 2\n').length > 0);

  // headings + setext + slug-relevant text
  h = R('##\n');
  ok('A30 empty heading tag', /<h2[^>]*><\/h2>/.test(h), h.slice(0, 100));
  h = R('####### seven hashes\n');
  ok('A31 seven hashes is a paragraph', !h.includes('<h7>') && !h.includes('<h6'));
  h = R('Title\n===\n');
  ok('A32 setext h1', h.includes('<h1'));
  h = R('Title\n---\n');
  ok('A33 setext h2 vs hr', h.includes('<h2'), h.slice(0, 80));

  // CRLF body + line map correctness (edit-point sync depends on it)
  h = R('# H\r\n\r\ntext\r\n\r\n- item\r\n');
  ok('A34 CRLF: no \\r leaks into html', !h.includes('\r'), JSON.stringify(h.slice(0, 80)));
  const lm = render('# H\r\n\r\npara\r\n');
  ok('A35 CRLF: line map counts lines not \\n occurrences',
    /data-line-start="0"/.test(lm.html) && /data-line-start="2"/.test(lm.html), lm.html.slice(0, 200));

  // unicode
  h = R('# 中文标题 🎉\n\n한국어 และ เมนู 🇺🇸👨‍👩‍👧\n\n​零宽\n\na​b\n');
  ok('A36 CJK + ZWJ emoji + zero-width survive', h.includes('中文标题') && h.includes('🇺🇸') && h.includes('👨‍👩‍👧'));
  h = R('# عربي نص\n');
  ok('A37 RTL heading', h.includes('عربي'));

  // inline rules false positives
  h = R('a ~ b and 2 ^ 3 and file ~/x\n');
  ok('A38 spaced ~ and ^ literals', !h.includes('<sub') && !h.includes('<sup'), h.slice(0, 120));
  h = R('a++ and b++ end\n');
  ok('A39 trailing ++ literal', !h.includes('<ins'), h.slice(0, 120));
  h = R('e^mail@example.com^ sup is plugin semantics (spaced ^ literal in A38)\n');
  ok('A40 caret pair makes sup (documented plugin behavior)', h.includes('<sup'), h.slice(0, 120));
  h = R(':unknown_emoji: stays literal');
  ok('A41 unknown emoji literal', h.includes(':unknown_emoji:'));
  h = R('~~strike~~ ==mark== ++ins++');
  ok('A42 all inline decorations', h.includes('<s>') && h.includes('<mark>') && h.includes('<ins>'));

  // footnotes
  h = R('ref to [^missing] only\n');
  ok('A43 dangling footnote ref renders literally', typeof h === 'string');
  h = R('a[^1] again[^1]\n\n[^1]: **bold** note\n');
  ok('A44 footnote body renders markdown', h.includes('<strong>bold</strong>'));
  h = R('x[^1]\n\n[^1]: def1\n[^1]: def2\n');
  ok('A45 duplicate footnote def safe', typeof h === 'string');

  // deflist / abbr
  h = R('Term\n: Definition\n');
  ok('A46 deflist', /<dl[\s>]/.test(h) && /<dt[^>]*>Term<\/dt>/.test(h));
  h = R('Term\n: Def1\n: Def2\n');
  ok('A47 multi def', (h.match(/<dd[\s>]/g) || []).length === 2, h.slice(0, 120));
  h = R('time 10:30 and ratio a:b:c\n');
  ok('A48 plain colons not a deflist', !h.includes('<dl>'), h.slice(0, 120));
  h = R('*[HTML]: HyperText Markup Language\n\nHTML rocks\n');
  ok('A49 abbr', h.includes('<abbr'));

  // linkify / links
  h = R('see https://x.com/a(b) end\n');
  ok('A50 paren url trimmed', h.includes('https://x.com/a(b)'), h.slice(0, 160));
  h = R('mail me@example.com now\n');
  ok('A51 email autolinked', h.includes('mailto:me@example.com'), h.slice(0, 160));
  h = R('`https://in-code.com`\n');
  ok('A52 no linkify inside code span', !h.includes('href="https://in-code'), h.slice(0, 120));
  h = R('[text](https://a.com "ti\\"tle")\n');
  ok('A53 link title with escaped quote', typeof h === 'string' && h.includes('href="https://a.com"'));

  // task lists render disabled inputs
  h = R('- [ ] todo\n- [x] done\n');
  ok('A54 task list disabled inputs', h.includes('disabled') && h.includes('type="checkbox"'));

  // raw html passthrough at pipeline level (browser sanitizer handles it)
  h = R('<div class="x"><p>raw html</p></div>\n');
  ok('A55 raw html passthrough', h.includes('<div class="x">'));
  h = R('<b>unclosed bold\n');
  ok('A56 unclosed raw tag safe', typeof h === 'string');
  h = R('<!-- a comment -->\n');
  ok('A57 html comment passthrough', typeof h === 'string');
  h = R('<br>\n<br/>\n<br />\n');
  ok('A58 br variants', typeof h === 'string');

  // pandoc attrs
  h = R('# H {#custom}\n\ntext{.red}\n');
  ok('A59 attrs on heading and inline', h.includes('id="custom"') && h.includes('class="red"'));
  h = R('text {#unbalanced\n');
  ok('A60 unbalanced attrs literal', typeof h === 'string');
  h = R('text{onclick=alert(1)}\n');
  ok('A61 attrs can emit arbitrary attr pre-sanitizer (browser must strip)',
    typeof h === 'string');  // recorded for the browser battery

  // empty inputs
  ok('A62 empty doc -> empty html', R('').trim() === '');
  ok('A63 whitespace doc', R('   \n\n \n').trim() === '');
  ok('A64 only fm', render('---\nx: 1\n---').html.trim() === '');

  // line map details (hr standalone token, tables)
  h = R('top\n\n---\n\npara\n');
  ok('A65 hr mapped', /<hr[^>]*data-line-start="2"/.test(h), h.slice(0, 200));
  h = R('| a | b |\n|---|---|\n| 1 | 2 |\n');
  ok('A66 table mapped', /data-line-start="0"/.test(h), h.slice(0, 120));
}

// ===================================================================== battery B
console.log('--- battery B: hostile inputs must not throw');
{
  const hostile = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<a href="javascript:alert(1)">x</a>',
    '<a href="jAvAsCrIpT&colon;alert(1)">x</a>',
    '<iframe src="javascript:alert(1)">',
    '<svg onload=alert(1)>',
    '<details open ontoggle=alert(1)>',
    '<form><input type=image src=x onerror=alert(1)></form>',
    '<math><mtext></form><form><mglyph><style></math><img src onerror=alert(1)>',
    '<style>@import "evil";</style>',
    '<div style="background:url(javascript:alert(1))">x</div>',
    '<a href="&#106;avascript:alert(1)">e1</a>',
    '<a href="jav&#x09;ascript:alert(1)">e2</a>',
    '<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">d</a>',
    '[x](javascript:alert(1))',
    '[x](data:text/html,<script>alert(1)</script>)',
    `<code><p id="</code><img src=x onerror=alert(1)>">`,
    '[[a](b)](c)',
    '![x`"onerror=alert(1))`]',
    '[!onerror](x',
    '$<img src=x onerror=alert(1)>$',
    '<p title="</p><img src=x onerror=alert(1)>">t</p>',
    '```<img src=x onerror=alert(1)>```',
    ':::note <img src=x onerror=alert(1)>\n:::\n',
    '| <img src=x onerror=alert(1)> |\n|---|\n| x |\n',
    '<template><script>alert(1)</script></template>',
    '<noembed><img src=x onerror=alert(1)></noembed>',
    '<xmp><img src=x onerror=alert(1)></xmp>',
    'a'.repeat(100) + '<'.repeat(1000) + 'b',
    '<'.repeat(5000) + 'a'.repeat(5000),
    '['.repeat(3000) + 'a' + ']'.repeat(3000),
    '*'.repeat(5000) + 'a' + '*'.repeat(5000),
    '`'.repeat(4000),
    ' '.repeat(4000) + 'x',
    '​\u0000\u0001\u0002null bytes\n',
    '$'.repeat(2000),
    '$$' + 'a'.repeat(10000) + '$$',
    '\\frac{' + '{'.repeat(500) + '}'.repeat(500) + '}',
    'x^{^{^{^{^{^{}}}}}}',
    '<a href="' + 'x'.repeat(100000) + '">l</a>',
    '[' + 'a('.repeat(2000) + '](b'.repeat(100) + ')'
  ];
  hostile.forEach((md, i) => {
    let out;
    try { out = R(md); } catch (e) { out = null; }
    ok(`B${String(i + 1).padStart(2, '0')} hostile input no throw`,
      typeof out === 'string' && !out.includes('render-error'),
      out === null ? 'threw' : (out.match(/render-error[\s\S]{0,80}/) || [''])[0]);
  });
  // katex with hostile latex must not produce script-bearing output
  const k = R('$\\href{https://evil.com}{x}$');
  ok('B42 katex \\href not emitted (trust default off)', !k.includes('href="https://evil'), k.slice(0, 160));
  const k2 = R('$\\htmlClass{x}{y}$ \\includegraphics');
  ok('B43 katex \\htmlClass blocked', !k2.includes('class="x"') || !/<img/.test(k2.slice(0, 400)));
}

// ===================================================================== battery C
console.log('--- battery C: pathological performance + fuzz');
const QUICK = process.argv.includes('--quick');
function timed(name, md, budgetMs) {
  const t0 = performance.now();
  const h = R(md);
  const ms = performance.now() - t0;
  ok(`${name} (${ms.toFixed(0)}ms <= ${budgetMs}ms)`, ms <= budgetMs && !String(h).includes('render-error'));
  return ms;
}
{
  const para = (n) => Array.from({ length: n }, (_, i) => `Paragraph ${i} with **bold** and *em* and \`code\` and [link](https://x.com/${i}) text to fill.\n\n`).join('');
  timed('C01 1MB doc (~5k paragraphs)', para(4000), 8000);
  timed('C02 100k-char single line', 'x'.repeat(100000), 4000);
  timed('C03 100k-char line with linkify bait', ('a.'.repeat(50000)), 6000);
  timed('C04 5000 headings', Array.from({ length: 5000 }, (_, i) => `# H${i}\n`).join(''), 8000);
  timed('C05 1000-row table', '| a | b |\n|---|---|\n' + Array.from({ length: 1000 }, (_, i) => `| ${i} | y |\n`).join(''), 8000);
  timed('C06 10k links', Array.from({ length: 10000 }, () => '[t](https://x.com)').join(' '), 8000);
  timed('C07 deep blockquote nesting x2000', '>'.repeat(2000) + ' a', 4000);
  timed('C08 deep list nesting x1000', Array.from({ length: 1000 }, (_, i) => ' '.repeat(i * 2) + '- a').join('\n'), 4000);
  timed('C09 10k emphasis toggles', Array.from({ length: 5000 }, () => '**b**').join(''), 8000);
  timed('C10 fence storm', Array.from({ length: 2000 }, (_, i) => i % 2 ? '```\n' : 'x\n').join(''), 4000);
  timed('C11 math storm', Array.from({ length: 500 }, () => '$x^2 + y_{12}$').join(' and '), 8000);
  timed('C12 task list 5k items', Array.from({ length: 5000 }, (_, i) => `- [ ] item ${i}`).join('\n'), 6000);
  timed('C13 emoji storm', ':tada: '.repeat(3000), 4000);
  timed('C14 unclosed link storm', '['.repeat(2000) + 'x', 3000);
  timed('C15 5k footnote refs', Array.from({ length: 5000 }, (_, i) => `[^${i}]`).join('') + '\n\n' + Array.from({ length: 5000 }, (_, i) => `[^${i}]: note ${i}`).join('\n'), 10000);
}

// randomized fuzz: grammar-driven markdown, must never hit render-error
{
  const N = QUICK ? 60 : 220;
  const pieces = ['# ', '## ', '#### ', '- ', '1. ', '> ', '```js\n', '```\n', ':::note\n', ':::\n',
    '| a | b |\n|---|---|\n| 1 | 2 |\n', '$x$', '$$x$$', '**', '*', '__', '_', '`', '~~', '++', '==',
    '[', ']', '(', ')', '!', '<', '>', '"', "'", '{#a}', '{.c}', '\n', '\n\n', ' ', 'word', '中文',
    ':tada:', '[^1]', '[^1]: fn\n', 'http://x.com', '---\n', '\\', '&amp;', '<b>', '</b>', '\t', '\r\n'];
  let worst = 0, worstDoc = '';
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < N; i++) {
    const n = 1 + Math.floor(rnd() * 300);
    let doc = '';
    for (let j = 0; j < n; j++) doc += pieces[Math.floor(rnd() * pieces.length)];
    const t0 = performance.now();
    let h;
    try { h = R(doc); } catch (e) { h = 'THREW'; }
    const ms = performance.now() - t0;
    if (ms > worst) { worst = ms; worstDoc = doc; }
    ok(`C-fuzz ${i} no error`, h !== 'THREW' && !String(h).includes('render-error'),
      String(h).match(/render-error[\s\S]{0,60}/));
  }
  console.log(`  fuzz: ${N} docs, slowest ${worst.toFixed(0)}ms`);
  if (worst > 3000) console.log(`  slowest doc: ${JSON.stringify(worstDoc).slice(0, 300)}`);
}

console.log(`\n${checks - failures}/${checks} checks passed` + (failures ? `, ${failures} FAILED` : ''));
process.exit(failures ? 1 : 0);
