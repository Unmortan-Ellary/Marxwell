// Node test: verify the BUILT single-file artifact is not corrupted by the
// script-escaping step (build.py js_safe). It extracts every embedded <script>
// from download/Marxwell.html exactly as the HTML parser sees them, evals them
// in sequence (browser-style), and asserts the libraries behave:
//   - highlight.js XML grammar compiles (regression: js_safe once rewrote
//     /<!--/ to /<\!--/, which is an invalid escape in the u-mode regexes
//     hljs 11 builds grammars from -> raw HTML vanished from the colored
//     editor and xml fences lost their colors),
//   - the markdown grammar keeps raw HTML text through its xml sublanguage,
//   - markdown-it HTML-block and comment rules still match,
//   - DOMPurify still sanitizes and still handles its "<!--" template literals.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const APP = path.join(ROOT, '..', '..', 'download', 'Marxwell.html');
const html = fs.readFileSync(APP, 'utf8');

let failures = 0;
function check(name, cond, extra) {
  const ok = Boolean(cond);
  if (!ok) failures++;
  console.log(`${ok ? '  ok ' : 'FAIL '} ${name}${!ok && extra !== undefined ? `  -> ${String(extra).slice(0, 200)}` : ''}`);
}

// ---- extract scripts the way the HTML parser does -----------------------------------
// Classic <script> content runs until the first "</script" (case-insensitive);
// js_safe guarantees the payloads never contain it. Comments are not special
// here because js_safe also neutralizes "<!--".
const scripts = [];
{
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) scripts.push(m[1]);
}
check('embedded scripts extracted', scripts.length > 0, scripts.length);

// ---- eval them in a shared browser-like sandbox --------------------------------------
// The vendor bundles (markdown-it, hljs, katex, DOMPurify, md-setup) need a
// DOM-ish environment (DOMPurify inspects it at factory time); app.js wires
// DOM listeners at load. Give both inert stubs - this test is about the
// payload integrity, not app behavior.
const vendorScripts = scripts.filter(s => !s.includes('Marxwell - Markdown Viewer'));
const appScripts = scripts.filter(s => s.includes('Marxwell - Markdown Viewer'));

const noop = () => {};
// highlight.js declares itself as a top-level `var hljs` - that attaches to the
// global in a classic <script> but stays local inside a Function wrapper, so
// export it the way test_render.mjs does for the standalone file.
const vendorPayload = vendorScripts.join('\n;\n') + '\n;globalThis.hljs = hljs;';
globalThis.window = globalThis;
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.matchMedia = () => ({ matches: false, addEventListener: noop, addListener: noop });
globalThis.requestAnimationFrame = () => {};
class StubElement {}
const element = () => ({
  addEventListener: noop, removeEventListener: noop, setAttribute: noop,
  appendChild: () => ({}), classList: { add: noop, remove: noop, toggle: noop },
  style: { setProperty: noop }, dataset: {}, hidden: false,
  textContent: '', innerHTML: '', title: '', nodeType: 1,
  children: [], onclick: null, firstChild: null
});
const doc = {
  nodeType: 9,                    // DOCUMENT_NODE: DOMPurify's factory gate
  getElementById: () => element(), createElement: () => element(),
  createTextNode: () => ({ nodeType: 3 }), createDocumentFragment: () => element(),
  createRange: () => ({ setStart: noop, setEnd: noop, selectNodeContents: noop }),
  addEventListener: noop, removeEventListener: noop,
  querySelector: () => element(), querySelectorAll: () => [],
  body: element(), documentElement: element(), title: '', currentScript: null,
  implementation: { createHTMLDocument: () => doc }
};
globalThis.document = doc;
// DOMPurify requires these on the window or it degrades to a no-op stub
globalThis.Element = StubElement;
globalThis.Node = StubElement;
globalThis.NodeFilter = { SHOW_ELEMENT: 1, SHOW_TEXT: 4, SHOW_COMMENT: 128 };
globalThis.HTMLTemplateElement = StubElement;
const sandboxEnv = [globalThis, globalThis, doc,
  { getItem: () => null, setItem: noop, removeItem: noop },
  { clipboard: {} }, { href: 'file:///x' }, {}, () => {}];

new Function('window', 'globalThis', 'document', 'localStorage', 'navigator',
  'location', 'history', 'requestAnimationFrame',
  vendorPayload)(...sandboxEnv);

if (appScripts.length) {
  new Function('window', 'globalThis', 'document', 'localStorage', 'navigator',
    'location', 'history', 'requestAnimationFrame',
    appScripts.join('\n;\n'))(...sandboxEnv);
}

// ---- assertions ----------------------------------------------------------------------
check('MDPipeline global present', !!globalThis.MDPipeline);
check('hljs global present', !!globalThis.hljs);
check('DOMPurify global present', !!globalThis.DOMPurify);

// 1) XML grammar compiles and colors a tag (this threw / returned nothing when
//    the grammar regex was corrupted by the escape)
let xmlOk = false, xmlErr = null;
try {
  const xml = globalThis.hljs.highlight('<div align="center">', { language: 'xml' }).value;
  xmlOk = xml.includes('hljs-tag') && xml.includes('div');
} catch (e) { xmlErr = e.message; }
check('hljs xml grammar colors tags (build not corrupted)', xmlOk, xmlErr);

// 2) markdown grammar keeps raw HTML text through its xml sublanguage
const SNIPPET = '<div align="center">\n\n<img src="https://example.test/logo.png" alt="Logo" width="760">\n\n<br><br>';
let mdOk = false, mdErr = null;
try {
  const out = globalThis.hljs.highlight(SNIPPET, { language: 'markdown', ignoreIllegals: true }).value;
  mdOk = out.includes('example.test') && out.includes('hljs-tag');
} catch (e) { mdErr = e.message; }
check('hljs markdown grammar keeps raw HTML visible', mdOk, mdErr);

// 3) markdown-it HTML block + comment rules survive the escaping
const mdit = globalThis.MDPipeline.md;
const divHtml = mdit.render('<div align="center">\n\n<img src="https://example.test/a.png" width="10">\n\n</div>');
check('markdown-it renders raw html blocks', /<div align="center"/.test(divHtml) && /example\.test/.test(divHtml));
const cmt = mdit.render('<!-- c -->\ntext');
check('markdown-it html comment rule matches', cmt.startsWith('<!-- c -->'));

// 4) DOMPurify: the escaping must not break its "<!--" template literals. A
//    stub DOM cannot run a real sanitize pass (it needs a parser), so here we
//    assert the factory came up fully armed - the deep sanitize behavior is
//    covered by the browser battery on the real page.
check('DOMPurify factory fully armed (isSupported, addHook, sanitize)',
  globalThis.DOMPurify.isSupported === true &&
  typeof globalThis.DOMPurify.addHook === 'function' &&
  typeof globalThis.DOMPurify.sanitize === 'function');

// 5) no raw "</script" or "<!--" left unescaped in the embedded payloads
const rawBad = scripts.filter(s => s.includes('<!--'));
check('no unescaped <!-- inside embedded scripts', rawBad.length === 0);

console.log(failures === 0 ? 'BUILD ARTIFACT OK' : `BUILD ARTIFACT: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
