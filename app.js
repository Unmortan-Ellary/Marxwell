/* Marxwell - Markdown Viewer — app logic (runs after vendor libs + md-setup.js) */
(function () {
  'use strict';

  var BASE_TITLE = 'Marxwell - Markdown Viewer v0.822';
  var MD_EXT = /\.(md|markdown|mkd|mdown|mdx)$/i;

  /* ------------------------------------------------------------- helpers */
  var $ = function (id) { return document.getElementById(id); };

  var els = {
    empty: $('empty'),
    content: $('content'),
    rendered: $('rendered'),
    fileInput: $('fileInput'),
    topbar: document.querySelector('.topbar'),
    docName: $('docName'),
    btnOpen: $('btnOpen'),
    btnOutline: $('btnOutline'),
    btnEdit: $('btnEdit'),
    btnSave: $('btnSave'),
    btnPrint: $('btnPrint'),
    editPanel: $('editPanel'),
    editor: $('editor'),
    editorHl: $('editorHl'),
    outline: $('outline'),
    outlineList: $('outlineList'),
    hotzone: $('outlineHotzone'),
    statusLeft: $('statusLeft'),
    frontmatterBox: $('frontmatterBox'),
    frontmatterPre: $('frontmatterPre'),
    recentDock: $('recentDock')
  };

  var ICONS = {
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>'
  };

  var state = {
    raw: '',
    fileName: '',
    hasDoc: false,
    headings: [],           // { level, text, id }
    activeId: null,
    lineOffset: 0,          // source lines occupied by the front matter
    view: 'preview'        // 'preview' | 'edit'
  };

  /* ------------------------------------------------------------- clipboard */
  function copyText(text, done) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:-999px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) { /* noop */ }
      document.body.removeChild(ta);
      done();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  /* ------------------------------------------------------------- sanitizing */
  if (window.DOMPurify) {
    DOMPurify.addHook('afterSanitizeAttributes', function (node) {
      if (node.tagName === 'A' && node.getAttribute('href')) {
        var href = node.getAttribute('href') || '';
        if (/^(https?:)?\/\//i.test(href)) {
          node.setAttribute('target', '_blank');
          node.setAttribute('rel', 'noopener noreferrer');
        }
      }
    });
    // The only <input> we ever keep is the task-list marker the plugin
    // renders (a disabled checkbox); every other input element goes away.
    DOMPurify.addHook('uponSanitizeElement', function (node) {
      if (node.tagName !== 'INPUT') return;
      var type = (node.getAttribute('type') || '').toLowerCase();
      if (type === 'checkbox' && node.hasAttribute('disabled')) return;
      node.remove();
    });
  }

  var SANITIZE_CONFIG = {
    ADD_ATTR: ['target', 'rel', 'style'],
    FORBID_TAGS: ['style', 'form', 'button', 'select', 'textarea', 'meta', 'base', 'object', 'embed'],
    KEEP_CONTENT: true
  };

  /* ------------------------------------------------------------- post-processing */
  function slugify(text) {
    var slug = text.toLowerCase().trim()
      .replace(/[^\w\- ]+/g, '')
      .replace(/\s+/g, '-');
    return slug || 'section';
  }

  function processHeadings(root) {
    var used = {};
    var headings = [];
    var nodes = root.querySelectorAll('h1, h2, h3, h4, h5, h6');
    Array.prototype.forEach.call(nodes, function (h) {
      var id = h.id || slugify(h.textContent);
      if (used[id]) { id = id + '-' + used[id]++; } else { used[id] = 1; }
      h.id = id;
      var level = parseInt(h.tagName.slice(1), 10);
      if (level <= 6) {
        headings.push({ level: level, text: h.textContent, id: id });
      }
      if (!h.querySelector('.anchor')) {
        var a = document.createElement('a');
        a.className = 'anchor';
        a.href = '#' + id;
        a.setAttribute('aria-hidden', 'true');
        a.textContent = '#';
        h.appendChild(a);
      }
    });
    return headings;
  }

  function wrapTables(root) {
    Array.prototype.forEach.call(root.querySelectorAll('table'), function (table) {
      if (table.parentElement && table.parentElement.classList.contains('table-wrap')) return;
      var wrap = document.createElement('div');
      wrap.className = 'table-wrap';
      table.parentNode.insertBefore(wrap, table);
      wrap.appendChild(table);
    });
  }

  function decorateCodeBlocks(root) {
    Array.prototype.forEach.call(root.querySelectorAll('pre > code'), function (code) {
      var pre = code.parentElement;
      if (pre.closest && pre.closest('.code-block')) return;
      var m = /(?:^|\s)language-([\w#+.-]+)/.exec(code.className || '');
      var lang = m ? m[1].toLowerCase() : '';
      var wrap = document.createElement('div');
      wrap.className = 'code-block';

      var head = document.createElement('div');
      head.className = 'code-head';
      var label = document.createElement('span');
      label.textContent = lang || 'text';
      head.appendChild(label);

      var btn = document.createElement('button');
      btn.className = 'copy-btn';
      btn.type = 'button';
      btn.innerHTML = ICONS.copy + '<span>Copy</span>';
      btn.addEventListener('click', function () {
        copyText(code.textContent, function () {
          btn.classList.add('ok');
          btn.innerHTML = ICONS.check + '<span>Copied</span>';
          setTimeout(function () {
            btn.classList.remove('ok');
            btn.innerHTML = ICONS.copy + '<span>Copy</span>';
          }, 1600);
        });
      });
      head.appendChild(btn);

      pre.parentNode.insertBefore(wrap, pre);
      wrap.appendChild(head);
      wrap.appendChild(pre);
    });
  }

  var ABSOLUTE_URL = /^(https?:|data:|blob:|\/\/|#)/i;
  /* srcset holds a comma-separated list of "url width" candidates - every
   * candidate must be absolute, a relative one would resolve against this
   * viewer's own location */
  function hasRelativeUrlList(value) {
    return value.split(',').some(function (cand) {
      var url = cand.trim().split(/\s+/)[0];
      return url !== '' && !ABSOLUTE_URL.test(url);
    });
  }

  function guardImages(root) {
    Array.prototype.forEach.call(root.querySelectorAll('img'), function (img) {
      img.loading = 'lazy';
      img.decoding = 'async';
      var src = img.getAttribute('src') || '';
      var srcset = img.getAttribute('srcset') || '';
      if (src && !ABSOLUTE_URL.test(src)) {
        // relative paths have no folder context in a single dropped file -
        // neutralize instead of resolving them against this viewer's location
        img.classList.add('img-broken');
        img.alt = img.alt || src;
        img.title = 'Relative Paths Cannot Be Loaded Here';
        img.removeAttribute('src');
        img.removeAttribute('srcset');
        return;
      }
      if (srcset && hasRelativeUrlList(srcset)) img.removeAttribute('srcset');
      img.addEventListener('error', function () {
        img.classList.add('img-broken');
        if (!img.alt) img.alt = 'Image not available';
      });
    });
    /* <picture><source> and <video poster> resolve relative URLs the same
     * way - strip any url-carrying attribute that is not absolute */
    Array.prototype.forEach.call(root.querySelectorAll('source, video'), function (el) {
      ['src', 'srcset', 'poster'].forEach(function (attr) {
        var v = el.getAttribute(attr);
        if (v && hasRelativeUrlList(v)) el.removeAttribute(attr);
      });
    });
  }

  /* Obsidian-style callouts: "> [!type] Title" inside blockquotes */
  function transformCallouts(root) {
    var types = window.MDPipeline ? window.MDPipeline.CALLOUT_TYPES : {};
    var icons = window.MDPipeline ? window.MDPipeline.CALLOUT_ICONS : {};
    Array.prototype.slice.call(root.querySelectorAll('blockquote')).forEach(function (bq) {
      var p = bq.firstElementChild;
      if (!p || p.tagName !== 'P') return;
      var first = p.firstChild;
      if (!first || first.nodeType !== 3) return;
      var m = /^\[!([A-Za-z][\w-]*)\]([+-]?)[ \t]*(.*)/.exec(first.nodeValue);
      if (!m) return;

      var name = m[1].toLowerCase();
      var type = types[name] || 'note';
      var icon = icons[type] || '🔖';
      var title = m[3];
      if (title.indexOf('\n') >= 0) title = title.slice(0, title.indexOf('\n'));
      title = title.trim();
      if (!title) title = name.charAt(0).toUpperCase() + name.slice(1);

      var div = document.createElement('div');
      div.className = 'callout callout-' + type;
      var head = document.createElement('p');
      head.className = 'callout-title';
      head.textContent = icon + ' ' + title;
      div.appendChild(head);

      var rest = first.nodeValue.slice(m[0].length).replace(/^[ \t]*\n/, '');
      if (rest) p.insertBefore(document.createTextNode(rest), first);
      p.removeChild(first);
      while (p.firstChild) div.appendChild(p.firstChild);
      if (p.parentNode) p.parentNode.removeChild(p);
      while (bq.firstChild) div.appendChild(bq.firstChild);
      bq.parentNode.replaceChild(div, bq);
    });
  }

  /* ------------------------------------------------------------- rendering */
  function renderDocument(raw) {
    var out = window.MDPipeline.render(raw);
    var html = window.DOMPurify ? DOMPurify.sanitize(out.html, SANITIZE_CONFIG) : out.html;

    var frag = document.createElement('div');
    frag.innerHTML = html;

    transformCallouts(frag);
    var headings = processHeadings(frag);
    wrapTables(frag);
    decorateCodeBlocks(frag);
    guardImages(frag);

    return { frag: frag, frontMatter: out.frontMatter, headings: headings, lineOffset: out.lineOffset };
  }

  function applyRender(out) {
    els.rendered.textContent = '';
    els.rendered.appendChild(out.frag);
    if (out.frontMatter != null) {
      els.frontmatterPre.textContent = out.frontMatter;
      els.frontmatterBox.hidden = false;
    } else {
      els.frontmatterBox.hidden = true;
    }
    state.headings = out.headings;
    state.lineOffset = out.lineOffset || 0;
    buildOutline(out.headings);
    setActiveHeading(out.headings.length ? out.headings[0].id : null);
  }

  /* ------------------------------------------------------------- outline */
  function buildOutline(headings) {
    els.outlineList.textContent = '';
    if (!headings.length) {
      var li = document.createElement('li');
      li.className = 'outline-empty';
      li.textContent = 'No Headings In This Document';
      els.outlineList.appendChild(li);
      return;
    }
    headings.forEach(function (h) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = '#' + h.id;
      a.textContent = h.text;
      a.className = 'lvl-' + h.level;
      a.dataset.target = h.id;
      a.addEventListener('click', function (e) {
        e.preventDefault();
        closeOutline();
        var target = document.getElementById(h.id);
        /* instant jump, not a smooth glide: on a long document the glide
           can stall midway through dozens of screens of body text - the
           outline is a navigation tool, it should land right away */
        if (target) target.scrollIntoView({ block: 'start' });
        setActiveHeading(h.id);
      });
      li.appendChild(a);
      els.outlineList.appendChild(li);
    });
  }

  function setActiveHeading(id) {
    if (state.activeId === id) return;
    state.activeId = id;
    Array.prototype.forEach.call(els.outlineList.querySelectorAll('a'), function (a) {
      a.classList.toggle('active', a.dataset.target === id);
    });
  }

  var scrollTick = false;
  function onScroll() {
    /* runs in preview mode AND in edit mode: the left preview stays visible
     * while editing (only the narrow-window layout hides it), and the active
     * heading must follow the preview's scroll there too - the session saves
     * activeId, and a stale one would restore the wrong section. The hidden
     * narrow layout has no meaningful rects, so it is skipped via content
     * visibility instead of the view mode. */
    if (scrollTick || !state.hasDoc || !els.content.offsetParent) return;
    scrollTick = true;
    requestAnimationFrame(function () {
      scrollTick = false;
      /* Headings are in document order, so their viewport tops are
       * monotonic: binary search for the split point, then keep whichever
       * neighbor is closest to the band. "Last heading above the line"
       * over-advanced by one whenever consecutive headings sat closer
       * together than the band height. Measured live: the phone topbar is
       * two rows tall (CSS owns the number), and scroll-margin-top of the
       * headings matches it by design. */
      var BAND = els.topbar.offsetHeight + 18;
      var lo = 0, hi = state.headings.length - 1, idx = -1;
      while (lo <= hi) {
        var mid = (lo + hi) >> 1;
        var el = document.getElementById(state.headings[mid].id);
        if (!el) return;
        if (el.getBoundingClientRect().top <= BAND) { idx = mid; lo = mid + 1; }
        else hi = mid - 1;
      }
      var current = idx >= 0 ? state.headings[idx].id : null;
      var next = idx + 1 < state.headings.length ? state.headings[idx + 1] : null;
      if (current && next) {
        var curEl = document.getElementById(current);
        var nextEl = document.getElementById(next.id);
        if (curEl && nextEl &&
            Math.abs(nextEl.getBoundingClientRect().top - BAND) <
            Math.abs(curEl.getBoundingClientRect().top - BAND)) {
          current = next.id;
        }
      }
      if (current) setActiveHeading(current);
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  function setOutlineOpen(open) {
    els.outline.classList.toggle('open', open);
    els.btnOutline.classList.toggle('active', open);
    els.btnOutline.setAttribute('aria-pressed', String(open));
    if (open) onScroll();
  }
  function openOutline() { setOutlineOpen(true); }
  function closeOutline() { setOutlineOpen(false); }

  /* The outline slides out when the cursor touches the left edge and slides
   * back when the cursor leaves it (mouse pointers only, see the CSS). */
  var outlineCloseTimer = null;
  function scheduleOutlineClose() {
    clearTimeout(outlineCloseTimer);
    outlineCloseTimer = setTimeout(closeOutline, 260);
  }
  function cancelOutlineClose() {
    clearTimeout(outlineCloseTimer);
  }
  if (window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    els.hotzone.addEventListener('mouseenter', function () {
      if (!state.hasDoc) return;
      cancelOutlineClose();
      openOutline();
    });
    els.hotzone.addEventListener('mouseleave', scheduleOutlineClose);
    els.outline.addEventListener('mouseenter', cancelOutlineClose);
    els.outline.addEventListener('mouseleave', scheduleOutlineClose);
  }

  /* ------------------------------------------------------------- loading */
  function isSupported(file) {
    return MD_EXT.test(file.name) || /\.txt$/i.test(file.name) ||
      (file.type && file.type.indexOf('text/') === 0);
  }

  function readTextSmart(file) {
    return file.arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf);
      var offset = 0;
      if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
        offset = 3; // strip UTF-8 BOM
      }
      var body = bytes.subarray(offset);
      try {
        return new TextDecoder('utf-8', { fatal: true }).decode(body);
      } catch (e) {
        try {
          return new TextDecoder('gbk', { fatal: true }).decode(body);
        } catch (e2) {
          return new TextDecoder('utf-8').decode(body); // lenient fallback
        }
      }
    });
  }

  function processFile(file) {
    if (!file) return;
    if (!isSupported(file)) return;   // not markdown/plain: ignore silently
    readTextSmart(file).then(function (text) {
      loadText(text, file.name);
    }, function () { /* unreadable: keep the current document instead */ });
  }

  function loadText(text, fileName) {
    state.raw = text;
    state.fileName = fileName;
    state.hasDoc = true;

    setEditMode(false);
    applyRender(renderDocument(text));

    els.empty.hidden = true;
    els.content.hidden = false;
    enableDocButtons(true);
    els.docName.textContent = fileName;
    els.docName.hidden = false;
    document.title = fileName + ' - ' + BASE_TITLE;

    updateStatus();
    window.scrollTo(0, 0);
    queueSaveSession();
    syncRecent(fileName, text, null, true);
  }

  /* ------------------------------------------------------------- status bar */
  function countWords(text) {
    var latin = (text.match(/[A-Za-z0-9'’\-]+/g) || []).length;
    var cjk = (text.match(/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
    return latin + cjk;
  }

  function updateStatus() {
    if (!state.hasDoc) {
      els.statusLeft.textContent = 'No File Loaded';
      return;
    }
    var bytes = new Blob([state.raw]).size;
    var words = countWords(state.raw);
    var minutes = Math.max(1, Math.round(words / 200));
    els.statusLeft.textContent = '';
    var strong = document.createElement('strong');
    strong.textContent = state.fileName;
    els.statusLeft.appendChild(strong);
    [bytes < 1024 ? bytes + ' B' : (bytes / 1024).toFixed(1) + ' KB',
     words.toLocaleString() + ' Words', '~' + minutes + ' Min Read'
    ].forEach(function (txt) {
      var s = document.createElement('span');
      s.className = 'sep';
      s.textContent = '·';
      els.statusLeft.appendChild(s);
      els.statusLeft.appendChild(document.createTextNode(txt));
    });
  }

  /* --------------------------------------------------------- session state */
  /* Keep the session alive across reloads and restarts: the open document
     (including unsaved edits), the view mode, the reading position and the
     editor caret are written to localStorage one second after the last
     change - one write per burst of activity, not one per keystroke - and
     re-applied on the next open. */
  var SESSION_KEY = 'marxwell.session.v1';
  var sessionTimer = null;
  /* the editor is emptied when edit mode closes (releasing the editing
     tree), so the caret/scroll the user left at is cached there and reused
     by collectSession instead of being read back as zero */
  var editorPosCache = { scroll: 0, selStart: 0, selEnd: 0 };

  function collectSession() {
    var editing = state.view === 'edit';
    return {
      v: 1,
      raw: state.raw,
      fileName: state.fileName,
      view: state.view,
      scrollY: Math.round(window.scrollY),
      activeId: state.activeId,          // outline entry highlighted right now
      editorScroll: editing ? els.editor.scrollTop : editorPosCache.scroll,
      selStart: editing ? els.editor.selectionStart : editorPosCache.selStart,
      selEnd: editing ? els.editor.selectionEnd : editorPosCache.selEnd
    };
  }

  function saveSessionNow() {
    if (!state.hasDoc) return;
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(collectSession()));
    } catch (err) { /* unavailable or over quota: keep working without it */ }
    /* the current document's recents snapshot rides the same write burst:
       text plus the same position pair the session holds (this fires on
       every scroll too, so the spot is always current) */
    syncRecent(state.fileName, state.raw, collectPosition(), false);
  }

  function queueSaveSession() {
    if (!state.hasDoc) return;
    clearTimeout(sessionTimer);
    sessionTimer = setTimeout(function () {
      sessionTimer = null;   // fired - pagehide must not treat it as pending
      saveSessionNow();
    }, 1000);
  }

  /* a reload right after a keystroke must not lose it: flush the pending
     write synchronously before the page goes away */
  window.addEventListener('pagehide', function () {
    if (sessionTimer) {
      clearTimeout(sessionTimer);
      sessionTimer = null;
      saveSessionNow();
    }
  });

  window.addEventListener('scroll', queueSaveSession, { passive: true });
  els.editor.addEventListener('scroll', queueSaveSession, { passive: true });

  /* The reading position is a pair: the outline entry that was highlighted
     (activeId) plus the raw pixel offset as fallback. One collector for
     both, so a snapshot button restores exactly what app start restores. */
  function collectPosition() {
    return { scrollY: Math.round(window.scrollY), activeId: state.activeId };
  }

  /* Seat the page where the reader left off - the exact system the app
     start uses: jump to the highlighted heading so it lands in its top
     seat (scroll-margin-top) and lights up, exactly like an outline click.
     Double rAF waits for the fresh render; 350ms later the seat is
     re-applied because lazy images can shift the layout after the jump.
     Documents without headings (or ids that no longer resolve, e.g. after
     edits) fall back to the stored pixel offset. */
  function restorePosition(pos) {
    var activeId = pos && typeof pos.activeId === 'string' ? pos.activeId : null;
    var snapToHeading = activeId && document.getElementById(activeId);
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      if (snapToHeading) snapToHeading.scrollIntoView({ block: 'start' });
      else window.scrollTo(0, Math.max(0, (pos && pos.scrollY) | 0));
      setTimeout(function () {
        /* lazy images and the edit-panel slide-in can shift the layout
           after the jump: re-apply whichever position applies */
        if (snapToHeading) snapToHeading.scrollIntoView({ block: 'start' });
        else if (pos && Math.abs(window.scrollY - (pos.scrollY | 0)) > 2) {
          window.scrollTo(0, Math.max(0, pos.scrollY | 0));
        }
      }, 350);
    }); });
    if (snapToHeading) setActiveHeading(activeId);
  }

  function restoreSession() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }
    catch (err) { saved = null; }
    if (!saved || saved.v !== 1 || typeof saved.raw !== 'string' ||
        typeof saved.fileName !== 'string' || !saved.fileName) return false;

    loadText(saved.raw, saved.fileName);   // renders; re-arms a save too
    restorePosition(saved);                // same seat a snapshot button gets

    var editing = saved.view === 'edit';
    if (editing) setEditMode(true);
    if (editing) setTimeout(function () {
      // the textarea only reaches its final layout after the slide-in,
      // so the source position goes on top of the finished layout
      els.editor.setSelectionRange(saved.selStart | 0, saved.selEnd | 0);
      els.editor.scrollTop = saved.editorScroll | 0;
      els.editorHl.scrollTop = saved.editorScroll | 0;   // mirror follows
    }, 350);

    return true;
  }

  /* ---------------------------------------------------- syntax coloring */
  /* The editor's mirror <pre> shows the source colored by highlight.js -
   * the same engine and github-dark theme as the rendered code blocks -
   * while the textarea itself keeps the caret, selection and scrolling
   * (its own glyphs are transparent, see app.css). The mirror must stay in
   * lock-step with the text, the scroll position and the wrap width. */
  var HL_SOFT_LIMIT = 300000;   // ~300 KB: beyond this, coloring pauses
  var hlTimer = null;
  var hlActive = false;

  function paintEditorHl(text) {
    if (!hlActive) return;
    if (text.length > HL_SOFT_LIMIT) {
      // a huge document would re-highlight on every keystroke: fall back to
      // the plain single color instead of janking the typing
      els.editorHl.firstChild.textContent = text + '\n';
      els.editorHl.firstChild.className = '';
      return;
    }
    try {
      els.editorHl.firstChild.innerHTML =
        (window.MDPipeline.highlightSource
          ? window.MDPipeline.highlightSource(text)
          : hljs.highlight(text, { language: 'markdown', ignoreIllegals: true }).value) + '\n';
    } catch (e) {
      els.editorHl.firstChild.textContent = text + '\n';   // never block typing
    }
  }

  function queueEditorHl() {
    if (!hlActive) return;
    clearTimeout(hlTimer);
    hlTimer = setTimeout(function () { paintEditorHl(els.editor.value); }, 90);
  }

  /* the mirror scrolls with the textarea: paint right after the scroll so
   * the text never visibly lags behind */
  els.editor.addEventListener('scroll', function () {
    if (hlActive) els.editorHl.scrollTop = els.editor.scrollTop;
  }, { passive: true });

  /* When the textarea's content overflows it grows a scrollbar and its
   * wrap column narrows; the mirror (overflow: hidden) has no bar, so its
   * wrapping would drift. Match its right padding to the textarea's
   * scrollbar gutter every time editing starts or the pane resizes. */
  function syncHlGutter() {
    if (!hlActive) return;
    var gutter = els.editor.offsetWidth - els.editor.clientWidth;
    els.editorHl.style.paddingRight =
      gutter > 0 ? 'calc(26px + ' + gutter + 'px)' : '';
  }
  window.addEventListener('resize', function () {
    if (hlActive) { syncHlGutter(); queueEditorHl(); }
  }, { passive: true });

  /* IME composition (CJK etc.): the precomposed string is not in the
   * textarea yet, so show its own glyphs while composing */
  els.editor.addEventListener('compositionstart', function () {
    clearTimeout(hlTimer);
    els.editor.classList.add('composing');
  });
  els.editor.addEventListener('compositionend', function () {
    els.editor.classList.remove('composing');
    queueEditorHl();
  });

  /* ------------------------------------------------------------- edit mode */
  /* Edit Source slides the editor in from the right and keeps a 50/50 split:
     formatted preview on the left, raw markdown on the right. On the empty
     screen it doubles as "compose": it starts a brand-new new.md straight
     into the editor. */
  function setEditMode(on) {
    if (on === (state.view === 'edit')) return;
    if (on && !state.hasDoc) startNewDocument();
    state.view = on ? 'edit' : 'preview';
    document.body.classList.toggle('editing', on);
    els.editPanel.setAttribute('aria-hidden', String(!on));
    els.btnEdit.classList.toggle('active', on);
    els.btnEdit.setAttribute('aria-pressed', String(on));
    if (on) {
      if (els.editor.value !== state.raw) els.editor.value = state.raw;
      els.editor.setSelectionRange(0, 0);
      /* entering edit mode: activate the mirror, paint the text once it
         has its final width, and keep its scroll at the textarea's top */
      hlActive = true;
      syncHlGutter();
      paintEditorHl(state.raw);
      els.editorHl.scrollTop = els.editor.scrollTop;
      setTimeout(function () {
        syncHlGutter();
        paintEditorHl(els.editor.value);
        els.editorHl.scrollTop = els.editor.scrollTop;
      }, 450);                   // re-measure after the slide-in settles
      setTimeout(function () { els.editor.focus(); }, 60); // let the slide start
    } else {
      hlActive = false;
      clearTimeout(hlTimer);
      els.editor.classList.remove('composing');
      /* release the editing tree: the mirror's colored nodes plus the
         textarea's internal layout for a large document are hundreds of
         thousands of nodes that would otherwise stay parked in the hidden
         panel for the rest of the session. The value is refilled from
         state.raw on the next entry, so nothing is lost. */
      editorPosCache.scroll = els.editor.scrollTop;
      editorPosCache.selStart = els.editor.selectionStart;
      editorPosCache.selEnd = els.editor.selectionEnd;
      els.editor.blur();
      els.editor.value = '';
      els.editorHl.firstChild.textContent = '';
      els.editorHl.scrollTop = 0;
      onScroll();
    }
    queueSaveSession();
  }

  /* Edit Source is always active: from the start screen it opens a fresh
     new.md for composing (renamable with a double-click on the name). */
  function startNewDocument() {
    state.raw = '';
    state.fileName = 'new.md';
    state.hasDoc = true;
    applyRender(renderDocument(''));
    els.empty.hidden = true;
    els.content.hidden = false;
    enableDocButtons(true);
    els.docName.textContent = state.fileName;
    els.docName.hidden = false;
    document.title = state.fileName + ' - ' + BASE_TITLE;
    updateStatus();
    window.scrollTo(0, 0);
    queueSaveSession();
    syncRecent(state.fileName, state.raw, collectPosition(), true);
  }

  /* Compose a fresh new.md in the editor from anywhere - the Create File
     button and the fox logo both come here. The outgoing document's
     snapshot is flushed first so it keeps its text and reading spot in the
     dock; a new.md draft that already holds text is moved aside instead of
     being wiped (new-1.md, new-2.md, ...), and startNewDocument then
     gives the fresh file its slot. */
  function createFile() {
    if (state.hasDoc) {
      if (state.fileName === 'new.md' && state.raw.trim()) {
        var used = {};
        loadRecents().forEach(function (e) { used[e.name] = true; });
        var to = 'new.md', n = 0;
        do { n++; to = 'new-' + n + '.md'; } while (used[to]);
        noteRenamed('new.md', to);
        state.fileName = to;
      }
      syncRecent(state.fileName, state.raw, collectPosition(), false);
    }
    startNewDocument();
    if (state.view === 'edit') {        // editor already open: swap in place
      els.editor.value = '';
      els.editor.setSelectionRange(0, 0);
      els.editor.scrollTop = 0;
      paintEditorHl('');
      els.editorHl.scrollTop = 0;
      els.editor.focus();
    } else {
      setEditMode(true);
    }
  }

  /* An empty document has nothing to show: deleting the last snapshot in the
   * dock (right-click) drops it and brings back the start screen, and the
   * stored session goes too. */
  function discardToEmpty() {
    state.hasDoc = false;
    state.raw = '';
    state.fileName = '';
    state.view = 'preview';
    document.body.classList.remove('editing');
    els.editPanel.setAttribute('aria-hidden', 'true');
    els.btnEdit.classList.remove('active');
    els.btnEdit.setAttribute('aria-pressed', 'false');
    els.editor.value = '';
    els.editorHl.firstChild.textContent = '';
    els.editorHl.scrollTop = 0;
    els.rendered.textContent = '';
    els.frontmatterBox.hidden = true;
    els.empty.hidden = false;
    els.content.hidden = true;
    els.docName.hidden = true;
    document.title = BASE_TITLE;
    els.statusLeft.textContent = 'No File Loaded';
    buildOutline([]);
    enableDocButtons(false);
    closeOutline();
    window.scrollTo(0, 0);
    clearTimeout(sessionTimer);
    sessionTimer = null;
    try { localStorage.removeItem(SESSION_KEY); } catch (err) { /* storage gone: nothing to clear */ }
  }

  /* Live preview: every edit re-renders the left pane (debounced a tick). */
  var editTimer = null;
  /* big documents rebuild a huge DOM tree per render; a fast re-render
     cadence outpaces the garbage collector and ratchets memory upward while
     typing, so large sources get a longer settle window (small ones stay
     instant) */
  function queueLiveRender() {
    clearTimeout(editTimer);
    editTimer = setTimeout(liveRender, state.raw.length > 60000 ? 700 : 160);
  }
  function liveRender() {
    if (state.view !== 'edit') return;
    applyRender(renderDocument(state.raw));
    updateStatus();
    syncPreviewToCaret();
  }

  /* Follow-the-edit-point: map the caret's source line to the rendered
     block that owns it (markdown-it records each block's line range as
     data-line-start/end) and scroll the left pane to it - the spot inside
     tall blocks is interpolated from the line ratio. Only scrolls when the
     edit point is off screen, so typing in a visible paragraph never yanks
     the preview around. */
  function syncPreviewToCaret() {
    if (!els.content.offsetParent) return;   // narrow edit mode: preview hidden
    var line = state.raw.slice(0, els.editor.selectionStart).split('\n').length - 1;
    line -= state.lineOffset;

    // deepest/latest block starting at or before the caret line; compare by
    // line number, not DOM order - the footnotes section re-renders blocks
    // whose source lines lie much earlier in the document
    var nodes = els.rendered.querySelectorAll('[data-line-start]');
    var best = null, bestStart = -1;
    for (var i = 0; i < nodes.length; i++) {
      var s = +nodes[i].getAttribute('data-line-start');
      if (s <= line && s >= bestStart) { best = nodes[i]; bestStart = s; }
    }
    if (!best) {                    // caret above every block (front matter):
      if (window.scrollY > 0) window.scrollTo(0, 0);   // the top is the result
      return;
    }

    var end = +best.getAttribute('data-line-end');
    var rel = end > bestStart ? (line - bestStart) / (end - bestStart) : 0;
    rel = Math.max(0, Math.min(1, rel));
    var rect = best.getBoundingClientRect();
    var point = rect.top + rect.height * rel;      // viewport-relative edit point

    // already comfortably on screen (below the topbar, above the statusbar)?
    if (point >= els.topbar.offsetHeight + 12 &&
        point <= window.innerHeight - 60) return;
    window.scrollTo(0, Math.max(0, window.scrollY + point - window.innerHeight / 3));
  }

  els.editor.addEventListener('input', function () {
    state.raw = els.editor.value;
    queueEditorHl();
    queueLiveRender();
    queueSaveSession();
  });

  /* Tab inserts two spaces (markdown-friendly) instead of leaving the editor.
   * execCommand runs the insert through the editor itself, so it lands on
   * the textarea's native undo stack (Ctrl+Z removes it); setRangeText, the
   * fallback for browsers without it, is invisible to undo. */
  els.editor.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    if (!document.execCommand('insertText', false, '  ')) {
      els.editor.setRangeText('  ', els.editor.selectionStart, els.editor.selectionEnd, 'end');
    }
    state.raw = els.editor.value;   // the fallback fires no input event
    queueEditorHl();
    queueLiveRender();
    queueSaveSession();
  });

  /* ------------------------------------------------------------- save */
  function saveFile() {
    if (!state.hasDoc) return;
    var name = (state.fileName.replace(/\.[^.]+$/, '') || 'Untitled') + '.md';
    var url = URL.createObjectURL(new Blob([state.raw], { type: 'text/markdown;charset=utf-8' }));
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
  }

  function enableDocButtons(enabled) {
    /* Edit Source stays clickable even with no document: on the start
       screen it begins a new file instead of needing one to exist. */
    [els.btnPrint, els.btnSave, els.btnOutline].forEach(function (b) { b.disabled = !enabled; });
  }

  /* ------------------------------------------------------------- drag & drop */
  var dragDepth = 0;

  function dragHasFiles(e) {
    var types = e.dataTransfer && e.dataTransfer.types;
    if (!types) return false;
    for (var i = 0; i < types.length; i++) if (types[i] === 'Files') return true;
    return false;
  }

  window.addEventListener('dragenter', function (e) {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    document.body.classList.add('dragging');
  });
  window.addEventListener('dragover', function (e) {
    if (!dragHasFiles(e)) return;
    e.preventDefault(); // required to allow dropping
  });
  window.addEventListener('dragleave', function (e) {
    if (dragDepth <= 0) return;
    dragDepth--;
    if (dragDepth === 0) document.body.classList.remove('dragging');
  });
  window.addEventListener('drop', function (e) {
    e.preventDefault();
    dragDepth = 0;
    document.body.classList.remove('dragging');
    var files = e.dataTransfer ? e.dataTransfer.files : null;
    if (!files || !files.length) return;
    var file = null;
    for (var i = 0; i < files.length; i++) {
      if (isSupported(files[i])) { file = files[i]; break; }
    }
    processFile(file || files[0]);
  });
  window.addEventListener('dragend', function () {
    dragDepth = 0;
    document.body.classList.remove('dragging');
  });

  /* ------------------------------------------------------------- paste (Ctrl+V) */
  // Opens a markdown file copied in the file manager, or any pasted markdown
  // text. A file payload opens even while editing (the same rule as a drop:
  // loading a file is not editing). Text is left alone only when the paste
  // is aimed at a real text control (the editor textarea, the rename input)
  // - a paste anywhere else, including the caret parked on the blank half
  // of an empty document, opens a new Pasted.md, exactly like it does on
  // the start screen. e.target can also be the editor's syntax-color mirror
  // (Chrome routes the caret there when an empty document leaves no text
  // to click), which must not count as "into the editor".
  window.addEventListener('paste', function (e) {
    var cd = e.clipboardData;
    if (!cd) return;
    var files = cd.files;
    if (files && files.length) {
      for (var i = 0; i < files.length; i++) {
        if (isSupported(files[i])) {
          e.preventDefault();
          processFile(files[i]);
          return;
        }
      }
      return; // non-text payload (e.g. a copied image) - ignore
    }
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName))) return;
    var text = cd.getData ? cd.getData('text/plain') : '';
    if (text && text.trim()) {
      e.preventDefault();
      loadText(text, 'Pasted.md');
    }
  });

  /* ------------------------------------------------------------- events */
  els.btnOpen.addEventListener('click', function () { els.fileInput.click(); });

  $('emptyCard').addEventListener('click', function (e) {
    if (e.target.closest('button')) return;
    els.fileInput.click();
  });
  $('emptyCard').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      els.fileInput.click();
    }
  });
  $('btnBrowse').addEventListener('click', function () { els.fileInput.click(); });
  /* Create File (and the fox logo): compose a fresh new.md in the editor,
     whatever is on screen right now */
  $('btnCreate').addEventListener('click', createFile);
  $('btnSample').addEventListener('click', function () {
    loadText(window.__SAMPLE_MD__, 'demo.md');
  });

  els.fileInput.addEventListener('change', function () {
    if (els.fileInput.files && els.fileInput.files.length) {
      processFile(els.fileInput.files[0]);
    }
    els.fileInput.value = ''; // allow re-opening the same file
  });

  els.btnEdit.addEventListener('click', function () { setEditMode(state.view !== 'edit'); });
  els.btnSave.addEventListener('click', saveFile);

  /* The outline button is the always-available way in: the hover strip needs
   * a mouse, so without this touch and keyboard users could never open it. */
  els.btnOutline.addEventListener('click', function () {
    setOutlineOpen(!els.outline.classList.contains('open'));
  });

  /* Escape closes the outline drawer wherever it was opened from */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && els.outline.classList.contains('open')) closeOutline();
  });

  /* Renaming: double-click the document name - in the top bar or in the
     status bar - type a new one, Enter or clicking away applies it, Escape
     cancels. The next save and the stored session use the new name. */
  var renaming = false;
  function startRename() {
    if (!state.hasDoc || renaming) return;
    renaming = true;
    var done = false;
    var input = document.createElement('input');
    input.className = 'doc-name-input';
    input.type = 'text';
    input.maxLength = 120;
    input.value = state.fileName;
    input.setAttribute('aria-label', 'Document File Name');
    function commitRename(value) {
      var name = String(value).replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 120);
      if (!name || name === state.fileName) return;
      var old = state.fileName;
      state.fileName = name;
      els.docName.textContent = name;
      document.title = name + ' - ' + BASE_TITLE;
      updateStatus();
      queueSaveSession();
      noteRenamed(old, name);
    }
    function stop(applied) {
      if (done) return;
      done = true;                 // removing the focused input re-fires blur
      if (applied) commitRename(input.value);
      input.remove();
      els.docName.hidden = false;
      renaming = false;
    }
    input.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); stop(true); }
      else if (e.key === 'Escape') { e.preventDefault(); stop(false); }
    });
    input.addEventListener('blur', function () { stop(true); });
    els.docName.parentNode.insertBefore(input, els.docName);
    els.docName.hidden = true;
    var dot = input.value.lastIndexOf('.');   // preselect the base name
    if (dot > 0) input.setSelectionRange(0, dot);
    else input.select();
    input.focus();
  }
  els.docName.addEventListener('dblclick', startRename);
  els.statusLeft.addEventListener('dblclick', startRename);

  els.btnPrint.addEventListener('click', function () {
    if (state.hasDoc) window.print();
  });

  /* content links: instant anchors (the same fix as the outline - gliding
     through dozens of screens of a long document is worse than landing);
     relative links have no context here */
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a') : null;
    if (!a || !els.content.contains(a)) return;
    var href = a.getAttribute('href') || '';
    if (href.charAt(0) === '#') {
      var target = document.getElementById(href.slice(1));
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ block: 'start' });
      }
      return; // unknown anchors: keep default (no-op)
    }
    if (/^(https?:|mailto:|data:)/i.test(href)) return; // external etc.
    e.preventDefault();   // relative links have no context here: swallow
  });

  /* --------------------------------------------- image zoom (click to view)
   * Click a rendered image: it glides to a centered full-screen view over a
   * dimmed page (the original hides in place, so the layout never moves);
   * click anywhere to glide it back. Two nodes and one transform - no frame,
   * no extra interface, nothing left behind when it ends.
   * The zoomed <img> is sized to FIT the screen: the largest box with the
   * image's own ratio inside 94vw x 94vh - small images stretch up to it,
   * large ones shrink down. The glide is one transform whose start and end
   * are computed from that same box, so both ends land pixel-exact on the
   * page image: no jump on the way in, no shrink-then-snap on the way out. */
  var zoom = { veil: null, img: null, src: null };

  /* the largest box with the image's own ratio inside 94vw x 94vh */
  function fitBox(img) {
    var r = img.getBoundingClientRect();
    var iw = img.naturalWidth || r.width || 1;
    var ih = img.naturalHeight || r.height || 1;
    var s = Math.min(0.94 * innerWidth / iw, 0.94 * innerHeight / ih);
    if (!isFinite(s) || s <= 0) s = 1;
    return { w: iw * s, h: ih * s };
  }

  /* transform that lays a box-sized image exactly over rect r (the page
     image may be displayed with a squashed ratio: separate x/y factors
     match it exactly, and the glide gently restores the true ratio) */
  function zoomTransform(box, r) {
    var kx = Math.max(r.width / (box.w || 1), 0.02);
    var ky = Math.max(r.height / (box.h || 1), 0.02);
    return 'translate(' + (r.left + r.width / 2 - innerWidth / 2) + 'px,' +
      (r.top + r.height / 2 - innerHeight / 2) + 'px) scale(' + kx + ',' + ky + ')';
  }

  function closeImageZoom() {
    var veil = zoom.veil, img = zoom.img, src = zoom.src;
    if (!veil) return;
    zoom.veil = zoom.img = zoom.src = null;
    var box = fitBox(src);                         // the same box it opened with
    img.style.transform = zoomTransform(box, src.getBoundingClientRect());
    veil.classList.remove('on');                   // dim layer fades out -
    setTimeout(function () {                       // the image never does
      veil.remove();
      src.style.visibility = '';
      img.src = '';                                // drop the decode reference
    }, 290);
  }

  document.addEventListener('click', function (e) {
    var img = e.target;
    if (img && img.tagName === 'IMG' && els.rendered.contains(img)) {
      if (zoom.img) closeImageZoom();
      return;                    // an open zoom swallows this click
    }
    if (!zoom.img) return;       // not zooming: ordinary clicks pass through
    if (img === zoom.img || img === zoom.veil) closeImageZoom();
  }, true);

  els.rendered.addEventListener('click', function (e) {
    var img = e.target;
    if (img.tagName !== 'IMG' || img.classList.contains('img-broken')) return;
    if (zoom.img) { closeImageZoom(); return; }    // second click = zoom out
    var veil = document.createElement('div');
    veil.className = 'zoom-veil';
    var full = document.createElement('img');
    full.src = img.currentSrc || img.src;
    full.alt = img.alt;
    var r = img.getBoundingClientRect();
    var box = fitBox(img);                        // where it will end up
    full.style.width = box.w + 'px';              // stretch/shrink to fit -
    full.style.height = box.h + 'px';              // full box before the decode,
    full.style.transform = zoomTransform(box, r); // so frame 1 is already right
    veil.appendChild(full);
    document.body.appendChild(veil);
    zoom.veil = veil; zoom.img = full; zoom.src = img;
    /* hide the page original only once the flying copy actually shows its
       pixels: until the decode completes the copy renders blank, and an
       immediate hide would blink the picture off the page. Layout never
       moves either way - visibility does not take part in layout. */
    if (full.complete && full.naturalWidth) img.style.visibility = 'hidden';
    else full.addEventListener('load', function () {
      if (zoom.src === img) img.style.visibility = 'hidden';
    });
    requestAnimationFrame(function () {
      veil.classList.add('on');                    // dim the page behind it
      full.style.transform = 'none';              // ...and the zoom opens
    });
  });

  /* Escape closes a zoomed image like it closes the outline drawer */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && zoom.img) closeImageZoom();
  });

  /* ------------------------------------------- fox logo easter egg (squeak!) */
  /* Click the fox: a tiny synthesized "ee-ee!" squeak (WebAudio, no audio
   * file needed) plus a happy little wiggle - and it doubles as Create
   * File: the press composes a fresh new.md straight into the editor. */
  var squeakCtx = null;
  document.querySelector('.brand-logo').addEventListener('click', function () {
    var logo = this;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        squeakCtx = squeakCtx || new AC();
        if (squeakCtx.state === 'suspended') squeakCtx.resume();
        var t = squeakCtx.currentTime;
        [0, 0.14].forEach(function (d, i) {      // two quick chirps: ee-ee!
          var osc = squeakCtx.createOscillator(), g = squeakCtx.createGain();
          var f = i ? 1.15 : 1;                  // second chirp a bit higher
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(900 * f, t + d);
          osc.frequency.exponentialRampToValueAtTime(1750 * f, t + d + 0.05);
          osc.frequency.exponentialRampToValueAtTime(1200 * f, t + d + 0.1);
          g.gain.setValueAtTime(0.0001, t + d);
          g.gain.exponentialRampToValueAtTime(0.25, t + d + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.11);
          osc.connect(g).connect(squeakCtx.destination);
          osc.start(t + d);
          osc.stop(t + d + 0.13);
        });
      }
    } catch (e) { /* audio unavailable - the wiggle still plays */ }
    logo.classList.remove('squeak');
    void logo.offsetWidth;                       // restart the wiggle animation
    logo.classList.add('squeak');
    createFile();                                 // squeak me a new file!
  });

  /* keyboard shortcuts */
  window.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    var k = e.key.toLowerCase();
    if (k === 'q') {
      e.preventDefault();
      setOutlineOpen(!els.outline.classList.contains('open'));
    } else if (k === 'o') {
      e.preventDefault();
      els.fileInput.click();
    } else if (k === 'e') {
      e.preventDefault();
      setEditMode(state.view !== 'edit');
    } else if (k === 's') {
      e.preventDefault();
      if (state.hasDoc) saveFile();
    } else if (k === 'p') {
      e.preventDefault();
      if (state.hasDoc) window.print();
    }
  });

  /* ------------------------------------------------------- recent documents */
  /* Up to three small square buttons in the topbar center, one per recently
   * opened document. Opening a document (from file, drop, paste, the sample
   * or composing) puts it in front; the older ones step left, no movement
   * animation. Every document keeps its color for life (dark violet, dark
   * gold, dark emerald). Pressing a button opens its cached snapshot -
   * pressing is not opening, so it never reorders - and each snapshot holds
   * the same position pair the session holds, restored through the same
   * seat-at-heading system the app start uses, so a swap returns the reader
   * to the section they left. A right-click on a button deletes its entry:
   * the slots are the user's to manage. The list lives in localStorage
   * (raw + position per entry, kept fresh on the same one-second session
   * debounce), so the dock and the reading spots survive restarts. */
  var RECENTS_KEY = 'marxwell.recents.v1';
  var RECENT_COLORS = [    // slot colors: dark violet, dark gold, dark emerald
    { c: '#a58fd4', bg: '#211d2c', border: 'rgba(165, 143, 212, 0.4)', soft: 'rgba(165, 143, 212, 0.22)' },
    { c: '#d9a860', bg: '#2a2318', border: 'rgba(217, 168, 96, 0.4)', soft: 'rgba(217, 168, 96, 0.22)' },
    { c: '#8fbf6f', bg: '#1d2719', border: 'rgba(143, 191, 111, 0.4)', soft: 'rgba(143, 191, 111, 0.22)' }
  ];
  var GAP = 34;             // button slot pitch (26px square + 8px gap)

  /* birth color of the next document: the first free color in violet ->
   * gold -> emerald order; a full list inherits the color of the entry it
   * evicts (so with three kept, the 4th is violet again, exactly the color
   * of the one that left). An entry keeps its color for life. */
  function nextCi(list) {
    for (var c = 0; c < RECENT_COLORS.length; c++) {
      if (!list.some(function (e) { return (e.ci || 0) === c; })) return c;
    }
    return list[list.length - 1].ci || 0;
  }

  function loadRecents() {
    try { return JSON.parse(localStorage.getItem(RECENTS_KEY) || '[]'); }
    catch (err) { return []; }
  }

  function saveRecents(list) {
    try { localStorage.setItem(RECENTS_KEY, JSON.stringify(list)); }
    catch (err) { /* unavailable or over quota: keep working without it */ }
  }

  function renderRecents() {
    var list = loadRecents();
    if (list.length > RECENT_COLORS.length) list.length = RECENT_COLORS.length;
    els.recentDock.textContent = '';
    els.recentDock.style.width = (list.length * GAP - 8) + 'px';
    list.forEach(function (entry, i) {
      var colors = RECENT_COLORS[entry.ci || 0];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'recent';
      btn.dataset.name = entry.name;
      btn.style.right = (i * GAP) + 'px';   // newest (i=0) at the right edge
      btn.style.setProperty('--rc', colors.c);
      btn.style.setProperty('--rc-bg', colors.bg);
      btn.style.setProperty('--rc-border', colors.border);
      btn.style.setProperty('--rc-soft', colors.soft);
      btn.title = entry.name;
      btn.setAttribute('aria-label', 'Open Recent: ' + entry.name);
      var icon = document.createElement('span');
      icon.className = 'recent-icon';
      icon.innerHTML = ICONS.doc;   // icon-only: the name shows on hover (title)
      btn.appendChild(icon);
      btn.onclick = function () { openRecent(entry.name); };
      btn.oncontextmenu = function (e) {   // right-click: manage the slots
        e.preventDefault();
        removeRecent(entry.name);
      };
      els.recentDock.appendChild(btn);
    });
    els.recentDock.hidden = list.length === 0;
  }

  /* swap the current document for another snapshot: flush what the outgoing
   * one owes (text + position - a pending session timer would otherwise
   * fire for the incoming one instead), then open the pressed document and
   * seat it exactly where its reading stopped, same as an app start.
   * Pressing the snapshot of the document already on screen does nothing:
   * reloading it would run a pointless render and re-seat the view for no
   * change at all. */
  function openRecent(name) {
    if (state.hasDoc && state.fileName === name) return;
    var next = loadRecents().find(function (e) { return e.name === name; });
    if (!next || typeof next.raw !== 'string') return;   // nothing cached
    syncRecent(state.fileName, state.raw, collectPosition(), false);
    loadText(next.raw, name);
    restorePosition(next.pos);
  }

  /* update-only when create is false: the session sync and swap flush must
   * never resurrect an entry the user right-clicked away */
  function syncRecent(name, raw, pos, create) {
    if (!name) return;    // the empty screen has no name to remember
    var list = loadRecents();
    var i = list.findIndex(function (e) { return e.name === name; });
    if (i === -1) {
      if (!create) return;
      var ci = nextCi(list);
      if (list.length >= RECENT_COLORS.length) list.length = RECENT_COLORS.length - 1;
      list.unshift({ name: name, raw: raw == null ? '' : raw, ci: ci, pos: null });
    } else {
      if (raw != null) list[i].raw = raw;
      if (pos) list[i].pos = pos;
    }
    saveRecents(list);
    renderRecents();
  }

  /* right-click: the entry and its button are gone for good (re-opening
   * the same file later is a fresh open and may claim a slot again).
   * Deleting the snapshot of the OPEN document falls forward instead of
   * leaving a dangling view: the newest survivor takes over, and deleting
   * the last one lands back on the start screen - so the cache can be
   * emptied entirely by hand. */
  function removeRecent(name) {
    var rest = loadRecents().filter(function (e) { return e.name !== name; });
    saveRecents(rest);
    renderRecents();
    if (!name || state.fileName !== name || !state.hasDoc) return;
    var next = rest.find(function (e) { return typeof e.raw === 'string'; });
    if (next) {           // fall forward: the newest survivor takes over
      loadText(next.raw, next.name);
      restorePosition(next.pos);
    } else {
      discardToEmpty();   // that was the last one: back to the start screen
    }
  }

  /* a rename follows the entry in place - same slot, same color */
  function noteRenamed(from, to) {
    var list = loadRecents();
    var i = list.findIndex(function (e) { return e.name === from; });
    if (i !== -1) { list[i].name = to; saveRecents(list); renderRecents(); }
  }

  /* ------------------------------------------------------------- init */
  renderRecents();
  if (!restoreSession()) {
    enableDocButtons(false);
    updateStatus();
  }
})();
