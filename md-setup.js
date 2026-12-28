/* Markdown render pipeline for the single-file Markdown Viewer.
 * Shared between the browser app and the Node test harness: it expects the
 * UMD globals (markdownit, plugin factories, hljs, katex) to be loaded first
 * and exposes window.MDPipeline.render(raw) -> { html, frontMatter }.
 *
 * Bundled libraries (all embedded in the final single-file app):
 *   markdown-it 15.1.0 (MIT) + official plugins (MIT), markdown-it-emoji,
 *   markdown-it-task-lists (ISC), @vscode/markdown-it-katex (MIT),
 *   markdown-it-attrs (MIT), highlight.js (BSD-3), KaTeX (MIT).
 */
(function () {
  'use strict';

  var g = typeof window !== 'undefined' ? window : globalThis;

  // ---------------------------------------------------------------- helpers

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // Split a leading YAML front matter block ("---\n...\n---") off the body.
  // lineOffset = how many source lines the front matter occupied; block line
  // numbers (token maps) are relative to the body, the editor counts from
  // the full source, so the app adds this back.
  function splitFrontMatter(src) {
    var m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(src);
    if (!m) return { frontMatter: null, body: src, lineOffset: 0 };
    return {
      frontMatter: m[1],
      body: src.slice(m[0].length),
      lineOffset: (m[0].match(/\n/g) || []).length
    };
  }

  // ---------------------------------------------------------------- options

  // Admonition-style containers: `::: name Optional title ... :::`.
  // Keys are the names accepted after ":::", values the visual callout type.
  var CALLOUT_TYPES = {
    note: 'note', abstract: 'abstract', summary: 'abstract', tldr: 'abstract',
    info: 'info', todo: 'info',
    tip: 'tip', hint: 'tip',
    important: 'important',
    success: 'success', check: 'success', done: 'success',
    question: 'question', help: 'question', faq: 'question',
    warning: 'warning', caution: 'warning', attention: 'warning',
    failure: 'failure', fail: 'failure', missing: 'failure',
    danger: 'danger', error: 'danger',
    bug: 'bug',
    example: 'example',
    quote: 'quote', cite: 'quote'
  };
  var CALLOUT_ICONS = {
    note: '📝', abstract: '📄', info: 'ℹ️', tip: '💡', important: '❗',
    success: '✅', question: '❓', warning: '⚠️', failure: '❌', danger: '🔥',
    bug: '🐛', example: '📋', quote: '💬'
  };

  function calloutRender(name) {
    var type = CALLOUT_TYPES[name] || 'note';
    var icon = CALLOUT_ICONS[type] || '🔖';
    return function (tokens, idx) {
      var t = tokens[idx];
      if (t.nesting === 1) {
        var title = String(t.info || '').trim().slice(name.length).trim();
        var quoted = /^"([^"]*)"$/.exec(title);
        if (quoted) title = quoted[1];
        if (!title) title = name.charAt(0).toUpperCase() + name.slice(1);
        return '<div class="callout callout-' + type + '">\n' +
          '<p class="callout-title">' + icon + ' ' + escapeHtml(title) + '</p>\n';
      }
      return '</div>\n';
    };
  }

  // highlight.js hook used by markdown-it for fenced code blocks.
  function highlightCode(code, lang) {
    if (lang && g.hljs) {
      var name = lang.trim().toLowerCase();
      try {
        if (g.hljs.getLanguage(name)) {
          return g.hljs.highlight(code, { language: name, ignoreIllegals: true }).value;
        }
      } catch (e) { /* fall through to default escaping */ }
    }
    return ''; // empty string -> markdown-it escapes + wraps itself
  }

  // ---------------------------------------------------------------- pipeline

  var md = g.markdownit({
    html: true,        // render raw HTML (DOMPurify sanitizes afterwards)
    xhtmlOut: false,
    breaks: false,
    linkify: true,     // bare URLs become links (GFM)
    typographer: false,
    highlight: highlightCode
  });

  md.use(g.markdownitEmoji);                    // :tada: -> 🎉
  md.use(g.markdownitFootnote);                 // [^1] footnotes
  md.use(g.markdownitDeflist);                  // term : definition
  md.use(g.markdownitAbbr);                     // *[HTML]: ...
  md.use(g.markdownitSub);                      // H~2~O
  md.use(g.markdownitSup);                      // x^2^
  md.use(g.markdownitMark);                     // ==highlight==
  md.use(g.markdownitIns);                      // ++inserted++
  md.use(g.markdownitTaskLists, { enabled: false, label: false });
  md.use(g.markdownItKatex, {                   // $...$ and $$...$$
    katex: g.katex,
    throwOnError: false
  });
  md.use(g.markdownItAttrs);                     // {#id .class key=val}

  Object.keys(CALLOUT_TYPES).forEach(function (name) {
    md.use(g.markdownitContainer, name, { render: calloutRender(name) });
  });

  // Expose each block token's source line range as data-line-start/end
  // attributes, so the app can scroll the preview to the block under the
  // editor caret (edit-point sync). Open/standalone tags render their attrs;
  // sanitizer keeps data-* attributes.
  md.core.ruler.push('line_map', function (state) {
    for (var i = 0; i < state.tokens.length; i++) {
      var t = state.tokens[i];
      if (t.map) {
        t.attrSet('data-line-start', String(t.map[0]));
        t.attrSet('data-line-end', String(t.map[1]));
      }
    }
  });

  function renderMarkdown(raw) {
    var parts = splitFrontMatter(String(raw));
    var html;
    try {
      html = md.render(parts.body);
    } catch (err) {
      html = '<div class="render-error callout callout-danger">' +
        '<p class="callout-title">❌ Rendering error</p>' +
        '<p>' + escapeHtml(String(err && err.message || err)) + '</p></div>';
    }
    return { html: html, frontMatter: parts.frontMatter, lineOffset: parts.lineOffset };
  }

  // ---------------------------------------------------------------- editor source coloring
  /* Colors the raw markdown source the way the rendered view colors content:
   * YAML front matter gets the yaml grammar, fenced code bodies the fence's
   * own language, and the remaining markdown runs through a grammar extended
   * with rules for this app's plugin syntax (abbr/footnote defs, emoji,
   * math, sub/sup, mark/ins, task checkboxes, containers, deflists, Pandoc
   * attributes) so no construct sits as flat default-colored text. */
  var HLM = null;
  function editorGrammar() {
    if (HLM) return HLM;
    var base = g.hljs.getLanguage('markdown');
    var extra = [
      { match: /^\*\[[^\]\n]+\]:.*$/, scope: 'symbol' },                 // *[ABBR]: def
      { match: /^\[\^[^\]\n]+\]:.*$/, scope: 'symbol' },                  // [^1]: footnote def
      { match: /^ {0,3}([-*_])(?: *\1){2,} *$/, scope: 'meta' },           // --- hr
      { match: /^ {0,3}:{3,}.*$/, scope: 'meta' },                         // ::: container
      { match: /^:(?=\s)/, scope: 'meta' },                                // : deflist marker
      { match: /^(?=[-|: ]*-{3})(?=[-|: ]*\|)[-|: ]+$/, scope: 'meta' },  // |---|---|
      { match: /(?<!\w):[a-z0-9_+-]+:(?!\w)/i, scope: 'built_in' },        // :emoji:
      { match: /\$\$[\s\S]+?\$\$/, scope: 'string' },                      // $$ display math $$
      { match: /\$[^\s$](?:[^$\n]*[^\s$])?\$/, scope: 'string' },          // $ inline math $
      { match: /\\$/, scope: 'operator' },                                 // trailing \ hard break
      { match: /\\[\\`*_{}\[\]()#+\-.!>~^|$]/, scope: 'operator' },        // \x escapes
      { match: /==\S(?:[^=\n]*\S)?==/, scope: 'title.function_' },         // ==mark==
      { match: /\+\+\S(?:[^+\n]*\S)?\+\+/, scope: 'addition' },           // ++inserted++
      { match: /\^[^\s^](?:[^^\n]*[^\s^])?\^/, scope: 'built_in' },        // ^super^
      { match: /~[^\s~](?:[^~\n]*[^\s~])?~/, scope: 'built_in' },         // ~sub~
      { match: /\[\^[^\]\n]+\](?![ \t]*:)/, scope: 'symbol' },             // [^1] footnote ref
      { match: /\{[#.][^}\n]*\}/, scope: 'attribute' },                    // {#id} {.class}
      { match: /https?:\/\/[^\s<>()\[\]]+/, scope: 'link' },              // bare URL
      { match: /(?<=^>?\s*(?:[-*+]|\d+\.)\s+)\[[xX]\]/, scope: 'addition' },  // checked task
      { match: /(?<=^>?\s*(?:[-*+]|\d+\.)\s+)\[[ xX]\]/, scope: 'literal' }   // task checkbox
    ];
    var lang = {
      name: 'markdown', aliases: [],
      case_insensitive: base.case_insensitive,
      contains: extra.concat(base.contains), illegal: base.illegal
    };
    // replace the stock grammar with the extended one; code fences in the
    // rendered view are unaffected (they call hljs.highlight directly)
    g.hljs.registerLanguage('markdown', function () { return lang; });
    HLM = { lang: lang, extra: extra };
    return HLM;
  }

  /* Chunked source highlighter: split the source into front matter, fence
   * bodies and the markdown in between on exact source ranges (so gluing the
   * colored chunks back together reproduces the source byte for byte), and
   * run each chunk with its matching grammar: YAML for front matter, the
   * fence's own language for code bodies, the extended markdown grammar
   * for the rest. Plain-text chunks (unlabeled fences) get escapeHtml. */
  function highlightSource(src) {
    editorGrammar();

    function chunkHl(text, lang) {
      if (lang) {
        try {
          return g.hljs.highlight(text, { language: lang, ignoreIllegals: true }).value;
        } catch (e) { /* fall through to plain */ }
      } else if (lang !== null) {
        // unlabeled fence body: plain text, exactly like the rendered view's
        // plain code blocks - never markdown-colored
        return escapeHtml(text);
      }
      if (text.trim() === '') return escapeHtml(text);
      try {
        return g.hljs.highlight(text, { language: 'markdown', ignoreIllegals: true }).value;
      } catch (e) { return escapeHtml(text); }
    }

    var out = [];
    var pos = 0;

    // leading YAML front matter -> yaml grammar
    var fm = /^---[ \t]*\n[\s\S]*?\n---[ \t]*(?=\n|$)/.exec(src);
    if (fm) {
      out.push(chunkHl(fm[0], 'yaml'));
      pos = fm[0].length;
    }

    // the body: markdown runs + fenced code blocks, split on exact ranges
    var FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})[ \t]*([\w#+.-]*)/;
    var mdStart = pos;
    var fence = null;   // { re: closer, lang: sub-language, bodyStart, end }
    var n = src.length;
    while (pos < n) {
      var eol = src.indexOf('\n', pos);
      if (eol === -1) eol = n;
      var line = src.slice(pos, eol);
      if (fence) {
        if (fence.re.test(line)) {
          out.push(chunkHl(src.slice(fence.bodyStart, pos), fence.lang));
          out.push(chunkHl(src.slice(pos, eol === n ? n : eol + 1), null));
          pos = eol === n ? n : eol + 1;
          fence = null;
          mdStart = pos;
          continue;
        }
        pos = eol === n ? n : eol + 1;
        continue;
      }
      var m = FENCE_OPEN.exec(line);
      if (m) {
        if (pos > mdStart) out.push(chunkHl(src.slice(mdStart, pos), null));
        out.push(chunkHl(src.slice(pos, eol === n ? n : eol + 1), null));
        var fenceChar = m[1].charAt(0);
        var closer = new RegExp('^ {0,3}' + fenceChar + '{' + m[1].length + ',}[ \t]*$');
        var sub = m[2].toLowerCase();
        fence = {
          re: closer,
          lang: (sub && g.hljs.getLanguage(sub)) ? sub : '',
          bodyStart: eol === n ? n : eol + 1
        };        pos = fence.bodyStart;
        continue;
      }
      pos = eol === n ? n : eol + 1;
    }
    if (fence) out.push(chunkHl(src.slice(fence.bodyStart, n), fence.lang));
    else if (pos > mdStart) out.push(chunkHl(src.slice(mdStart, pos), null));
    return out.join('');
  }

  g.MDPipeline = {
    render: renderMarkdown,
    highlightSource: highlightSource,
    md: md,
    CALLOUT_TYPES: CALLOUT_TYPES,
    CALLOUT_ICONS: CALLOUT_ICONS
  };
})();
