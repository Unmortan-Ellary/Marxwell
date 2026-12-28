// Browser deep-stress battery D+E+F. Run with:
//   agent-browser eval "$(cat browser-battery.js)"
// Runs entirely in-page against the real app; returns a JSON results array.
(async () => {
  const PHASE = window.__BATPHASE || 'de';
  window.__BATPHASE = null;
  window.__BATDONE = null;
  const out = [];
  const A = (name, cond, info) => out.push({ name, ok: !!cond, info: info === undefined ? null : String(info).slice(0, 180) });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const $ = id => document.getElementById(id);

  async function until(fn, ms) {
    const t0 = performance.now();
    while (performance.now() - t0 < (ms || 3000)) { if (fn()) return true; await sleep(25); }
    return false;
  }
  function dropFile(content, name, type) {
    const file = new File([content], name, { type: type || 'text/markdown' });
    const dt = new DataTransfer();
    dt.items.add(file);
    const opt = { dataTransfer: dt, bubbles: true, cancelable: true };
    window.dispatchEvent(new DragEvent('dragenter', opt));
    window.dispatchEvent(new DragEvent('dragover', opt));
    window.dispatchEvent(new DragEvent('drop', opt));
  }
  function dropFiles(files) {
    const dt = new DataTransfer();
    files.forEach(f => dt.items.add(f));
    const opt = { dataTransfer: dt, bubbles: true, cancelable: true };
    window.dispatchEvent(new DragEvent('dragenter', opt));
    window.dispatchEvent(new DragEvent('dragover', opt));
    window.dispatchEvent(new DragEvent('drop', opt));
  }
  function pasteText(t) {
    const dt = new DataTransfer();
    dt.setData('text/plain', t);
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }
  function key(target, k, mods) {
    const e = new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, mods || {}));
    (target || window).dispatchEvent(e);
    return e.defaultPrevented;
  }
  const docLoaded = name => !$('content').hidden && $('docName').textContent === name;
  const hText = h => (h ? h.textContent.replace(/#$/, '').trim() : null);

  // ================================================== battery D: open paths
  if (PHASE === 'de') try {
    A('D00 clean start shows empty state', !$('empty').hidden && $('content').hidden);
    A('D00a no popup/notice system in the DOM',
      !document.querySelector('.toast') && !document.getElementById('toast'),
      'found ' + (document.querySelector('.toast') || 'nothing'));

    dropFile('# Hello Drop\n\nbody text\n', 'dropped.md');
    A('D01 drag-drop loads .md', await until(() => docLoaded('dropped.md')), $('docName').textContent);
    A('D01b drag renders heading', hText($('rendered').querySelector('h1')) === 'Hello Drop');
    A('D01c body.dragging class removed', !document.body.classList.contains('dragging'));

    dropFile(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]), 'evil.zip', 'application/zip');
    await sleep(250);
    A('D02 unsupported file is ignored, doc kept',
      docLoaded('dropped.md') && $('docName').textContent === 'dropped.md',
      $('docName').textContent);

    dropFiles([
      new File([new Uint8Array([1, 2, 3])], 'data.bin', { type: 'application/octet-stream' }),
      new File(['# Second Pick\n'], 'good2.md', { type: 'text/markdown' })
    ]);
    A('D03 multi-file drop picks the supported one', await until(() => docLoaded('good2.md')), $('docName').textContent);

    const gbk = new Uint8Array([0x23, 0x20, 0xd6, 0xd0, 0xce, 0xc4, 0xb1, 0xea, 0xcc, 0xe2, 0x20, 0x47, 0x42, 0x4b]);
    dropFile(gbk, 'gbk.md');
    A('D04 GBK file decoded via fallback', await until(() => docLoaded('gbk.md')) &&
      hText($('rendered').querySelector('h1')) === '中文标题 GBK',
      $('docName').textContent + '|' + hText($('rendered').querySelector('h1')));

    const bom = new Uint8Array([0xEF, 0xBB, 0xBF].concat([...new TextEncoder().encode('# BOM Free\n')]));
    dropFile(bom, 'bom.md');
    A('D05 UTF-8 BOM stripped', await until(() => docLoaded('bom.md')) &&
      hText($('rendered').querySelector('h1')) === 'BOM Free',
      hText($('rendered').querySelector('h1')));

    const rnd = new Uint8Array(512);
    for (let i = 0; i < 512; i++) rnd[i] = (i * 7 + 13) % 256;
    dropFile(rnd, 'binary.md');
    A('D06 binary garbage .md loads without crash', await until(() => docLoaded('binary.md')), $('docName').textContent);

    pasteText('# Pasted Doc\n\nfrom clipboard\n');
    A('D07 paste-open creates Pasted.md', await until(() => docLoaded('Pasted.md')), $('docName').textContent);

    pasteText('   \n\t  \n');
    await sleep(150);
    A('D08 whitespace-only paste ignored', docLoaded('Pasted.md'), $('docName').textContent);

    $('btnEdit').click();
    await sleep(150);
    const rawBefore = $('editor').value;
    const dt = new DataTransfer();
    dt.setData('text/plain', 'INSERTED INTO EDITOR');
    $('editor').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    await sleep(120);
    A('D09 paste into editor does not replace doc',
      docLoaded('Pasted.md') && $('editor').value === rawBefore,
      `name=${$('docName').textContent} changed=${$('editor').value !== rawBefore}`);

    // a .md file copied in the file manager opens even while editing: Ctrl+V
    // with a file payload is an open, not an edit (the same rule as a drop)
    const fdt = new DataTransfer();
    fdt.items.add(new File(['# Dropped While Editing\n'], 'ctrlv-while-editing.md', { type: 'text/markdown' }));
    $('editor').dispatchEvent(new ClipboardEvent('paste', { clipboardData: fdt, bubbles: true, cancelable: true }));
    A('D09a Ctrl+V file while editing opens it',
      await until(() => docLoaded('ctrlv-while-editing.md')), $('docName').textContent);
    A('D09b the opened file lands in preview mode',
      !document.body.classList.contains('editing'), 'editing=' + document.body.classList.contains('editing'));

    // the reported bug: an empty doc sitting in the editor + Ctrl+V of a
    // copied .md file must open it, exactly like any other load path
    $('btnEdit').click();
    await sleep(150);
    $('editor').setRangeText('', 0, $('editor').value.length, 'end');   // empty it
    $('editor').dispatchEvent(new InputEvent('input', { bubbles: true }));
    await sleep(150);
    const gdt = new DataTransfer();
    gdt.items.add(new File(['# Compose Then Open\n'], 'compose-then-open.md', { type: 'text/markdown' }));
    $('editor').dispatchEvent(new ClipboardEvent('paste', { clipboardData: gdt, bubbles: true, cancelable: true }));
    A('D09c empty doc in edit mode + Ctrl+V file opens it',
      await until(() => docLoaded('compose-then-open.md')), $('docName').textContent);
    A('D09d the opened file lands in preview mode',
      !document.body.classList.contains('editing'), 'editing=' + document.body.classList.contains('editing'));

    // regression: with an EMPTY document, a real paste whose caret sits on the
    // editor's syntax mirror (Chrome parks it there when the blank preview
    // leaves no text to click) must still open Pasted.md - the mirror is not
    // a text control, only the textarea itself is
    $('btnEdit').click();
    await sleep(150);
    $('editor').setRangeText('', 0, $('editor').value.length, 'end');
    $('editor').dispatchEvent(new InputEvent('input', { bubbles: true }));
    await sleep(150);
    const mirror = $('editorHl').querySelector('code');
    const mdt = new DataTransfer();
    mdt.setData('text/plain', '# Mirror Caret Paste\n\nopened fine\n');
    mirror.dispatchEvent(new ClipboardEvent('paste', { clipboardData: mdt, bubbles: true, cancelable: true }));
    A('D09e paste aimed at the mirror code opens Pasted.md',
      await until(() => docLoaded('Pasted.md') && hText($('rendered').querySelector('h1')) === 'Mirror Caret Paste'),
      $('docName').textContent);
    A('D09f the mirror paste left the editor empty and closed',
      $('editor').value === '' && !document.body.classList.contains('editing'));

    dropFile('', 'empty.md');
    A('D10 empty file loads, 0 words', await until(() => docLoaded('empty.md')) &&
      $('statusLeft').textContent.includes('0 Words'), $('statusLeft').textContent);
  } catch (e) { A('D-crash', false, e.message + ' @ ' + e.stack.split('\n')[1]); }
  // ============================================ battery E: interactions
  if (PHASE === 'de') try {
    // editor key handling
    dropFile('# Edit Target\n\nline one text\nline two text\nline three text\n', 'edit.md');
    await until(() => docLoaded('edit.md'));
    $('btnEdit').click();
    await sleep(150);
    const ed = $('editor');
    ed.focus();
    ed.setSelectionRange(10, 10);
    const prevented = key(ed, 'Tab');
    A('E01 Tab inserts two spaces at caret',
      prevented && ed.value.slice(10, 12) === '  ' && ed.selectionStart === 12,
      `prev=${prevented} slice="${ed.value.slice(10, 13)} caret=${ed.selectionStart}`);
    A('E01b state.raw follows Tab insert', ed.value.startsWith('# Edit T  ') || ed.value.slice(10, 12) === '  ');

    const len = ed.value.length;
    key(ed, 'Tab', { shiftKey: true });
    A('E02 Shift+Tab does not insert', !ed.value.slice(10, 12).includes('  ') || ed.value.length === len);

    ed.setSelectionRange(15, 25);
    key(ed, 'Tab');
    A('E03 Tab replaces selection', ed.value.slice(15, 17) === '  ' && ed.value.length === len - 8,
      `slice="${ed.value.slice(15, 17)}" len=${ed.value.length} want ${len - 8}`);

    // undo must restore the tabbed text if the edit was undoable
    ed.focus();
    let undone = null;
    try { undone = document.execCommand('undo'); } catch (e) { undone = 'err:' + e.message; }
    A('E04 Tab is undoable (Ctrl+Z restores)',
      undone === true && ed.value.length === len,
      `undo=${undone} len=${ed.value.length} want ${len}`);

    // save flow: filename derivation + blob fidelity
    const origClick = HTMLAnchorElement.prototype.click;
    let dl = null;
    HTMLAnchorElement.prototype.click = function () { dl = { name: this.download, href: this.href }; };
    try {
      const cases = [['plain.md', 'plain.md'], ['my.file.name.md', 'my.file.name.md'],
                     ['noext', 'noext.md'], ['.md', 'Untitled.md']];
      for (const [src, want] of cases) {
        dropFile('# Save Case\n\ncontent ' + src + '\n', src);
        await until(() => docLoaded(src));
        dl = null;
        key(window, 's', { ctrlKey: true });
        await sleep(50);
        A(`E05 save filename "${src}" -> "${want}"`, dl && dl.name === want, dl && dl.name);
      }
      const blobText = await fetch(dl.href).then(r => r.text());
      A('E05b saved blob matches raw content', blobText.startsWith('# Save Case'), blobText.slice(0, 30));
    } finally { HTMLAnchorElement.prototype.click = origClick; }

    // keyboard shortcuts
    key(window, 'e', { ctrlKey: true });
    await sleep(100);
    const editingNow = document.body.classList.contains('editing');
    A('E06a Ctrl+E toggles edit mode', editingNow === true);
    key(window, 'e', { ctrlKey: true });
    await sleep(100);
    A('E06b Ctrl+E toggles back', !document.body.classList.contains('editing'));

    let printed = 0;
    const origPrint = window.print;
    window.print = () => { printed++; };
    try {
      key(window, 'p', { ctrlKey: true });
      A('E06c Ctrl+P prints with doc', printed === 1, 'printed=' + printed);
      const beforeDoc = $('docName').textContent;
      const altPrevented = key(window, 's', { ctrlKey: true, altKey: true });
      await sleep(100);
      A('E06d Ctrl+Alt+S ignored (alt guard)', altPrevented === false &&
        $('docName').textContent === beforeDoc && printed === 1,
        'prevented=' + altPrevented + ' doc=' + $('docName').textContent);
    } finally { window.print = origPrint; }

    // Ctrl+O and empty-card keyboard both funnel to fileInput.click
    let picked = 0;
    $('fileInput').click = () => { picked++; };
    key(window, 'o', { ctrlKey: true });
    A('E07 Ctrl+O opens file picker', picked === 1, 'picked=' + picked);

    // copy button on code blocks
    dropFile('```\nconst x = 42;\n```\n', 'code.md');
    await until(() => docLoaded('code.md'));
    const btn = $('rendered').querySelector('.copy-btn');
    let clip = null;
    try { clip = btn && (await navigator.clipboard.readText()); } catch (e) { clip = 'denied'; }
    btn && btn.click();
    await sleep(350);
    A('E08 code copy button shows Copied', btn && btn.innerHTML.includes('Copied'), btn ? btn.innerHTML.slice(0, 60) : 'no btn');

    // outline: open via hotzone, click-to-scroll, active highlight
    const hs = Array.from({ length: 60 }, (_, i) => (i % 3 ? '## ' : '# ') + 'Head ' + i).join('\n\n') + '\n';
    pasteText(hs);
    await until(() => docLoaded('Pasted.md'));
    const hoverFine = matchMedia('(hover: hover) and (pointer: fine)').matches;
    A('E09a environment hover capability recorded', true, 'hover=' + hoverFine);
    if (hoverFine) {
      $('outlineHotzone').dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
      await sleep(350);
      A('E09b hotzone opens outline (hover env only)', $('outline').classList.contains('open'));
    } else {
      A('E09b hotzone opens outline (hover env only)', true, 'SKIPPED: headless has no hover');
    }
    // outline button: always-available toggle (touch/keyboard path)
    A('E09g outline button enabled with a doc open', !$('btnOutline').disabled);
    $('btnOutline').click();
    await sleep(350);
    A('E09h outline button opens drawer + active state',
      $('outline').classList.contains('open') && $('btnOutline').classList.contains('active') &&
      $('btnOutline').getAttribute('aria-pressed') === 'true');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(100);
    A('E09i Escape closes the drawer + button state',
      !$('outline').classList.contains('open') && !$('btnOutline').classList.contains('active'));
    const items = $('outlineList').querySelectorAll('a');
    A('E09c outline has 60 items', items.length === 60, 'items=' + items.length);
    const target = items[40];
    target.click();
    const hid = target.dataset.target;
    const hEl = document.getElementById(hid);
    await sleep(50);   // the jump is instant: one frame is all it takes
    const hRect = hEl.getBoundingClientRect();
    A('E09d outline click lands on the heading seat (instant jump)',
      Math.abs(hRect.top - 72) < 6,
      `rectTop=${Math.round(hRect.top)} scrollY=${Math.round(window.scrollY)}`);
    A('E09e active heading highlighted right after the jump',
      target.classList.contains('active'), 'active=' + document.querySelectorAll('#outlineList .active').length);
    A('E09j item click closes drawer',
      !$('outline').classList.contains('open') && !$('btnOutline').classList.contains('active'));
    if (hoverFine) {
      $('outlineHotzone').dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
      await sleep(400);
      A('E09f outline closes on mouse leave', !$('outline').classList.contains('open'));
    } else {
      A('E09f outline closes on mouse leave', true, 'SKIPPED: headless has no hover');
    }

    // duplicate heading slugs
    const dups = Array.from({ length: 30 }, () => '## Same Name\n\npara\n').join('');
    pasteText(dups);
    await until(() => $('rendered').querySelectorAll('h2').length === 30);
    const ids = [...$('rendered').querySelectorAll('h2')].map(h => h.id);
    A('E10a duplicate headings get unique ids', new Set(ids).size === 30, [...new Set(ids)].slice(0, 4).join(','));
    const it = $('outlineList').querySelectorAll('a')[17];
    it.click();
    const hEl2 = document.getElementById(it.dataset.target);
    await sleep(50);   // instant jump: one frame is all it takes
    const hRect2 = hEl2.getBoundingClientRect();
    A('E10b dup outline click hits the right heading seat',
      hEl2 && [...$('rendered').querySelectorAll('h2')].indexOf(hEl2) === 17 &&
        Math.abs(hRect2.top - 72) < 6,
      it.dataset.target + ' idx=' + (hEl2 ? [...$('rendered').querySelectorAll('h2')].indexOf(hEl2) : -1));

    // content links
    pasteText('## Link Target\n\n' + 'filler text\n\n'.repeat(30) + '[jump](#link-target)\n\n[rel](./other.md)\n\n[ext](https://example.com/x)\n');
    await until(() => $('rendered').querySelector('a[href="#link-target"]'));
    const tEl = document.querySelector('#rendered h2');
    const link = $('rendered').querySelector('a[href="#link-target"]');
    window.scrollTo(0, document.body.scrollHeight);   // far away: the worst case
    await sleep(80);
    const t0 = performance.now();
    link.click();
    await sleep(60);   // instant jump: one frame is all it takes
    const tRect = tEl.getBoundingClientRect();
    A('E11 anchor link lands on the heading seat instantly',
      Math.abs(tRect.top - 72) < 6 && performance.now() - t0 < 350,
      `rectTop=${Math.round(tRect.top)} elapsed=${Math.round(performance.now() - t0)}ms`);
    const relLink = [...$('rendered').querySelectorAll('a')].find(a => a.getAttribute('href') === './other.md');
    const scrollBefore = Math.round(window.scrollY);
    relLink.click();
    await sleep(120);
    A('E12 relative link swallowed, page static',
      $('docName').textContent === 'Pasted.md' && Math.round(window.scrollY) === scrollBefore,
      'doc=' + $('docName').textContent + ' scroll=' + Math.round(window.scrollY) + '/' + scrollBefore);
    const extLink = $('rendered').querySelector('a[href="https://example.com/x"]');
    A('E13 external link gets safe target', extLink && extLink.target === '_blank' &&
      /noopener/.test(extLink.rel), extLink && extLink.rel);

    // statusbar counting
    pasteText('# 标题\n\nhello world 中文\n');
    await until(() => $('statusLeft').textContent.includes('Words'));
    const bytes = new Blob(['# 标题\n\nhello world 中文\n']).size;
    A('E14 statusbar counts latin+cjk words and bytes',
      $('statusLeft').textContent.includes('6 Words') && $('statusLeft').textContent.includes(bytes + ' B'),
      $('statusLeft').textContent + ' expected ' + bytes + ' B');

    // rapid view toggling
    for (let i = 0; i < 20; i++) { $('btnEdit').click(); }
    await sleep(150);
    A('E15 20 rapid view toggles consistent', document.body.classList.contains('editing') === false);

    // input storm -> debounced render
    $('btnEdit').click();
    await sleep(150);
    let renders = 0;
    const mo = new MutationObserver(() => renders++);
    mo.observe($('rendered'), { childList: true, subtree: true });
    for (let i = 0; i < 60; i++) {
      ed.setRangeText('z', ed.selectionStart, ed.selectionEnd, 'end');
      ed.dispatchEvent(new InputEvent('input', { bubbles: true }));
      await sleep(8);
    }
    await sleep(600);
    mo.disconnect();
    A('E16 60-input storm collapses to ~1 render', renders >= 1 && renders <= 2, 'renders=' + renders);
    A('E16b final render matches editor', $('rendered').textContent.includes('zzz') || $('rendered').textContent.length > 100);
    $('btnEdit').click();
    await sleep(100);

    // edit-point sync: caret in a tall code block scrolls preview near it
    const tall = '```\n' + Array.from({ length: 120 }, (_, i) => 'line ' + i).join('\n') + '\n```\n';
    pasteText('# Tall\n\n' + tall + '\ntail text\n');
    await until(() => $('rendered').querySelector('pre'));
    $('btnEdit').click();
    await sleep(200);
    const ed2 = $('editor');
    const caretPos = ed2.value.indexOf('line 80');
    ed2.setSelectionRange(caretPos, caretPos);
    ed2.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await sleep(500);
    const block = $('rendered').querySelector('pre');
    const r = block.getBoundingClientRect();
    A('E17 edit-point sync scrolls tall block into view',
      r.top < window.innerHeight && r.bottom > 0, `top=${Math.round(r.top)} bottom=${Math.round(r.bottom)}`);
    $('btnEdit').click();
    await sleep(100);
  } catch (e) { A('E-crash', false, e.message + ' @ ' + e.stack.split('\n')[1]); }

  // ================================= battery E2: image zoom (click to view)
  if (PHASE === 'de') try {
    const px = 'data:image/svg+xml;base64,' + btoa(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="700">' +
      '<rect width="1200" height="700" fill="#b05a5a"/></svg>');
    // raw <img> HTML: the markdown ![..](data:) form keeps its parentheses
    // escaped by the attrs tokenizer, so the image never renders
    dropFile('# Zoom\n\n<img src="' + px + '" width="600" height="350" alt="pic">\n', 'zoom.md');
    await until(() => $('docName').textContent === 'zoom.md');   // wait for the new doc - a previous doc may already hold an img the old check would race on
    await sleep(550);        // let the edit-panel slide-out (0.42s from E17) finish before any rect is measured
    const img = $('rendered').querySelector('img');
    img.scrollIntoView({ block: 'center' });
    await sleep(80);
    const before = img.getBoundingClientRect().toJSON();
    const scrollBefore = window.scrollY;

    // the fit box the app should use: largest box with the natural ratio in
    // 94vw x 94vh - the same math as fitBox() in app.js
    const natW = img.naturalWidth, natH = img.naturalHeight;
    const fS = Math.min(0.94 * innerWidth / natW, 0.94 * innerHeight / natH);
    const fitW = natW * fS, fitH = natH * fS;
    const parseT = t => { const m =
      /translate\(([-\d.]+)px, ?([-\d.]+)px\) scale\(([-\d.]+), ?([-\d.]+)\)/.exec(t || '');
      return m ? { tx: +m[1], ty: +m[2], kx: +m[3], ky: +m[4] } : null; };

    img.click();                                   // zoom in; read the start
    const t0 = parseT(document.querySelector('.zoom-veil img').style.transform);
    A('E18d glide starts exactly on the page image (no jump)',
      !!t0 && Math.abs(t0.kx - before.width / fitW) < 0.003 &&
      Math.abs(t0.ky - before.height / fitH) < 0.003 &&
      Math.abs(t0.tx - (before.left + before.width / 2 - innerWidth / 2)) < 2,
      't0=' + JSON.stringify(t0) + ' fit=' + Math.round(fitW) + 'x' + Math.round(fitH));
    const op = el => getComputedStyle(el).opacity;   // a dim layer may fade -
    await sleep(140);                              // the flying image may not
    const flying = document.querySelector('.zoom-veil img');
    A('E18e image never dims mid-glide (no blink on open)',
      !!flying && op(flying) === '1' && op(flying.parentElement) === '1',
      'img=' + (flying && op(flying)) + ' veil=' + (flying && op(flying.parentElement)));
    await sleep(260);
    const veil = document.querySelector('.zoom-veil');
    const full = veil && veil.querySelector('img');
    A('E18 zoom opens a veil over the page', !!veil && veil.classList.contains('on'));
    A('E18a fullscreen image centered and large',
      !!full && Math.abs(full.getBoundingClientRect().left - (innerWidth - full.getBoundingClientRect().width) / 2) < 3 &&
      full.getBoundingClientRect().width > innerWidth * 0.5);
    A('E18c zoomed image stretched to the exact fit box',
      !!full && Math.abs(full.getBoundingClientRect().width - fitW) < 3 &&
      Math.abs(full.getBoundingClientRect().height - fitH) < 3,
      'rect=' + (full && Math.round(full.getBoundingClientRect().width) + 'x' +
        Math.round(full.getBoundingClientRect().height)) + ' fit=' + Math.round(fitW) + 'x' + Math.round(fitH));
    A('E18f dim layer sits behind the image, not on it',
      !!full && getComputedStyle(full).position === 'relative' &&
      getComputedStyle(full.parentElement, '::before').content !== 'none');
    A('E18b original hides in place (layout unmoved)',
      before.left === img.getBoundingClientRect().left &&
      before.top === img.getBoundingClientRect().top &&
      img.style.visibility === 'hidden',
      'before=' + before.left + ',' + before.top + ' now=' + img.getBoundingClientRect().left + ',' + img.getBoundingClientRect().top + ' vis=' + img.style.visibility);

    full.click();                                   // zoom out; read the end
    const t1 = parseT(document.querySelector('.zoom-veil img').style.transform);
    A('E19c glide ends exactly on the page image (no jump)',
      !!t1 && Math.abs(t1.kx - before.width / fitW) < 0.003 &&
      Math.abs(t1.ky - before.height / fitH) < 0.003,
      't1=' + JSON.stringify(t1));
    await sleep(140);                              // mid-close: image may not
    const flyingOut = document.querySelector('.zoom-veil img');
    A('E19e image never dims mid-glide (no blink on close)',
      !!flyingOut && op(flyingOut) === '1' && op(flyingOut.parentElement) === '1',
      'img=' + (flyingOut && op(flyingOut)) + ' veil=' + (flyingOut && op(flyingOut.parentElement)));
    await sleep(360);
    A('E19 click zooms back: veil removed', !document.querySelector('.zoom-veil'));
    A('E19a image visible again at the same spot',
      img.style.visibility === '' && before.left === img.getBoundingClientRect().left,
      'vis=' + img.style.visibility + ' before=' + before.left + ' now=' + img.getBoundingClientRect().left);
    A('E19b no stray scroll from the zoom', Math.abs(window.scrollY - scrollBefore) < 2,
      'before=' + Math.round(scrollBefore) + ' after=' + Math.round(window.scrollY));

    // small image stretch: a 300x70 image must fill the screen when zoomed
    const pxs = 'data:image/svg+xml;base64,' + btoa(
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="70">' +
      '<rect width="300" height="70" fill="#5a7ab0"/></svg>');
    dropFile('# Small\n\n<img src="' + pxs + '" width="300" height="70" alt="tiny">\n', 'small.md');
    await until(() => $('docName').textContent === 'small.md');
    await sleep(150);
    const tiny = $('rendered').querySelector('img');
    A('E21a small image page size kept (300 wide)',
      Math.round(tiny.getBoundingClientRect().width) === 300,
      'w=' + Math.round(tiny.getBoundingClientRect().width));
    tiny.click();
    await sleep(400);
    const zimg = document.querySelector('.zoom-veil img');
    A('E21b small image stretched to fit the screen when zoomed',
      !!zimg && Math.abs(zimg.getBoundingClientRect().width - innerWidth * 0.94) < 8,
      'w=' + (zimg && Math.round(zimg.getBoundingClientRect().width)) + ' vw=' + innerWidth);
    A('E21c stretched box keeps the image ratio (300:70)',
      !!zimg && Math.abs(zimg.getBoundingClientRect().width /
        zimg.getBoundingClientRect().height - 300 / 70) < 0.02,
      'ratio=' + (zimg && (zimg.getBoundingClientRect().width /
        zimg.getBoundingClientRect().height).toFixed(3)));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(500);
    A('E21d Escape closes the stretched zoom', !document.querySelector('.zoom-veil'));

    img.click();                                    // Esc must close too
    await sleep(400);
    document.body.dispatchEvent(   // the app's handler is on document, so the
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); // synthetic event must bubble from below it
    await sleep(500);
    A('E20 Escape closes the zoom', !document.querySelector('.zoom-veil'));
    A('E20a nothing left behind', !document.querySelector('.zoom-veil') &&
      !document.querySelector('.zoom-veil img'));
  } catch (e) { A('E2-crash', false, e.message + ' @ ' + e.stack.split('\n')[1]); }

  // ===================================== battery E3: footnote nav + attrs styling
  if (PHASE === 'de') try {
    // a doc with a mid-page footnote reference (so the back-jump has real
    // scroll distance), an accented inline span, an accented paragraph and
    // a heading with a {#id} attr block
    dropFile(
      '# Footnote Nav\n\n' + 'filler text line\n\n'.repeat(8) +
      'Reference here,[^1] plus an accent *styled*{.accent} span and a plain *italic* one.\n\n' +
      'This paragraph gets a class\n{.accent}\n\n' +
      '### Heading with id {#seat-check}\n\n' +
      'closing filler\n\n' +
      '[^1]: The note body.\n',
      'fnav.md');
    await until(() => $('docName').textContent === 'fnav.md');
    await sleep(550);

    // --- accent styling actually applies (class is not dead)
    const em = $('rendered').querySelector('em.accent');
    const plainEm = $('rendered').querySelector('em:not(.accent)');
    const pAcc = $('rendered').querySelector('p.accent');
    A('E3a inline {.accent} span colored differently from plain em',
      !!em && !!plainEm && getComputedStyle(em).color !== getComputedStyle(plainEm).color,
      em ? getComputedStyle(em).color : 'no em.accent');
    A('E3b paragraph {.accent} gets the left bar',
      !!pAcc && getComputedStyle(pAcc).borderLeftWidth !== '0px' &&
      getComputedStyle(pAcc).borderLeftColor !== 'rgba(0, 0, 0, 0)',
      pAcc ? getComputedStyle(pAcc).borderLeftWidth + '/' + getComputedStyle(pAcc).borderLeftColor : 'no p.accent');

    // --- footnote forward hop and back-arrow both land below the topbar
    const topbar = document.querySelector('.topbar');
    const barH = topbar ? topbar.getBoundingClientRect().height : 54;
    const ref = document.getElementById('fnref1');
    ref.scrollIntoView({ block: 'center' });
    await sleep(400);
    ref.click();
    await sleep(500);
    const fnTop = document.getElementById('fn1').getBoundingClientRect().top;
    A('E3c forward hop: footnote lands below the topbar', fnTop > barH, 'fnTop=' + Math.round(fnTop));
    $('fn1').querySelector('.footnote-backref').click();
    await sleep(500);
    const refTop = document.getElementById('fnref1').getBoundingClientRect().top;
    A('E3d back-arrow: the reference lands below the topbar (visible)',
      refTop > barH, 'refTop=' + Math.round(refTop));
    A('E3e back-arrow reference not covered by the topbar',
      refTop >= barH - 1, 'refTop=' + Math.round(refTop) + ' barH=' + Math.round(barH));

    // --- {#id} on a heading: jumping to it also lands at a seat
    const h = document.getElementById('seat-check');
    h.scrollIntoView({ block: 'start' });
    await sleep(400);
    const hTop = h.getBoundingClientRect().top;
    A('E3f {#id} heading scroll lands below the topbar', hTop > barH, 'hTop=' + Math.round(hTop));
  } catch (e) { A('E3-crash', false, e.message + ' @ ' + e.stack.split('\n')[1]); }

  // ===================================== battery F: security + platform
  if (PHASE === 'f') try {
    // runtime XSS: if any handler fires, the flag flips
    window.__xssFired = false;
    const payloads = [
      '<img src=x onerror="window.__xssFired=1">',
      '<svg onload="window.__xssFired=1"><rect width=100 height=100></svg>',
      '<details open ontoggle="window.__xssFired=1">t</details>',
      '<iframe src="javascript:window.__xssFired=1"></iframe>',
      '<script>window.__xssFired=1<\/script>',
      '<a href="javascript:window.__xssFired=1">a</a>',
      '<a href="jAvAsCrIpT:window.__xssFired=1">b</a>',
      '<a href="&#106;avascript:window.__xssFired=1">c</a>',
      '<a href="jav\tascript:window.__xssFired=1">d</a>',
      '[md](javascript:window.__xssFired=1)',
      '[data](data:text/html;base64,PHNjcmlwdD53aW5kb3cuX3hzc0ZpcmVkPTE8L3NjcmlwdD4=)',
      '<form><input type=image src=x onerror="window.__xssFired=1"></form>',
      '<math><mtext></form><form><mglyph><style></math><img src=x onerror="window.__xssFired=1">',
      '<video><source onerror="window.__xssFired=1"></video>',
      '<div style="background:url(javascript:window.__xssFired=1)">x</div>',
      'text{onclick=window.__xssFired=1}',
      '$\\href{javascript:window.__xssFired=1}{x}$'
    ].join('\n\n');
    pasteText('# XSS Battery\n\n' + payloads);
    await until(() => $('rendered').querySelectorAll('*').length > 5);
    await sleep(500); // async image errors
    A('F01 no payload executed at runtime', window.__xssFired === false, 'fired=' + window.__xssFired);

    // DOM scan of the rendered payload
    const bad = [];
    $('rendered').querySelectorAll('*').forEach(el => {
      const tag = el.tagName.toLowerCase();
      if (['script', 'iframe', 'object', 'embed', 'form', 'meta', 'base'].includes(tag)) bad.push('tag:' + tag);
      for (const at of el.attributes) {
        if (/^on/i.test(at.name)) bad.push('attr:' + at.name);
        if ((at.name === 'href' || at.name === 'src') && /^\s*javascript:/i.test(at.value)) bad.push('js:' + at.name);
      }
      if (el.getAttribute('style') && /javascript:|expression\(/i.test(el.getAttribute('style'))) bad.push('style');
    });
    const inputs = [...$('rendered').querySelectorAll('input')].filter(i => !(i.type === 'checkbox' && i.disabled));
    if (inputs.length) bad.push('input:' + inputs.length);
    A('F02 DOM clean after sanitize', bad.length === 0, bad.slice(0, 6).join(','));

    // task list checkboxes survive sanitization?
    pasteText('- [ ] a\n- [x] b\n');
    await until(() => $('rendered').querySelectorAll('li').length >= 2);
    const boxes = $('rendered').querySelectorAll('input[type=checkbox]');
    A('F03 task-list checkboxes survive sanitizer', boxes.length === 2 && boxes[1].hasAttribute('checked'),
      'boxes=' + boxes.length + ' checked=' + (boxes[1] && boxes[1].checked));

    // srcset neutralization
    pasteText('<img src="https://example.com/ok.png" srcset="pic.png 2x" alt="a">\n\n![](relative.png)\n');
    await until(() => $('rendered').querySelectorAll('img').length === 2);
    const imgs = $('rendered').querySelectorAll('img');
    const relImg = [...imgs].find(i => i.classList.contains('img-broken'));
    const srcsetImg = [...imgs].find(i => i.hasAttribute('srcset'));
    A('F04a relative img neutralized (no src)', relImg && !relImg.hasAttribute('src'));
    A('F04b relative srcset neutralized', !srcsetImg, srcsetImg && srcsetImg.getAttribute('srcset'));
    A('F04c absolute src kept when srcset was stripped',
      [...imgs].some(i => i.getAttribute('src') === 'https://example.com/ok.png'));

    // session quota: fill storage until it throws, back off 4KB, then the
    // 1s save of a ~100KB doc must exceed what is left -> one notice, app alive
    try {
      const MB = 1024 * 1024;
      let filler = '';
      try { while (true) { localStorage.setItem('filler', filler + 'x'.repeat(MB)); filler += 'x'.repeat(MB); } } catch (e) { /* full at 1MB steps */ }
      try { while (true) { localStorage.setItem('filler', filler + 'x'.repeat(16384)); filler += 'x'.repeat(16384); } } catch (e) { /* full at 16KB steps */ }
      localStorage.setItem('filler', filler.slice(0, -4096)); // leave < 20KB free
    } catch (e) { A('F05 filler setup', false, e.message); }
    pasteText('# Quota Test\n\n' + 'filler words for a document that clearly exceeds the headroom. '.repeat(1600));
    await until(() => $('statusLeft').textContent.includes('Words'));
    await sleep(1600); // past the save debounce (quota still full: the
    // write fails silently; F05b/F05c prove the app survives and recovers)
    const ed3 = $('editor');
    $('btnEdit').click();
    await sleep(200);
    ed3.setRangeText('Q', 10, 10, 'end');
    ed3.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await sleep(300);
    A('F05b app stays responsive when storage is full', ed3.value.includes('Q'));
    localStorage.removeItem('filler');
    $('btnEdit').click(); // view change queues a save - now it must succeed
    await sleep(1600);
    A('F05c save recovers once space is free',
      (JSON.parse(localStorage.getItem('marxwell.session.v1') || '{}') || {}).raw !== undefined,
      localStorage.getItem('marxwell.session.v1') ? 'key present' : 'no key');

    // aria / a11y basics
    $('btnEdit').click();
    await sleep(150);
    A('F06a btnEdit aria-pressed true in edit', $('btnEdit').getAttribute('aria-pressed') === 'true');
    A('F06b editPanel aria-hidden false in edit', $('editPanel').getAttribute('aria-hidden') === 'false');

    /* F07: the syntax-colored editor must SHOW raw HTML lines. Regression:
       the build's script-escaping once corrupted highlight.js's xml grammar
       (regex /<!--/ rewritten to /<\!--/, invalid under its /u flag), so
       raw HTML blocks rendered as empty spans -> <div>/<img>/<br> lines
       turned invisible while editing. */
    const ed7 = $('editor');
    ed7.setRangeText('<div align="center">\n\n<img src="https://example.test/logo.png" alt="Logo" width="760">\n\n<br><br>\n\n# T', 0, 0, 'end');
    ed7.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await sleep(400);   // past the 90ms repaint debounce
    const mirror = $('editorHl').querySelector('code');
    A('F07a editor mirror keeps raw HTML text visible',
      mirror.textContent.includes('<div align="center">') &&
      mirror.textContent.includes('example.test') &&
      mirror.textContent.includes('<br><br>'));
    A('F07b editor mirror colors raw HTML (xml subgrammar alive)',
      mirror.querySelectorAll('.hljs-tag, .hljs-name, .hljs-attr, .hljs-string').length >= 4);
    A('F07c mirror stays in sync with the editor text',
      Math.abs(mirror.textContent.length - ed7.value.length) <= 1);

    $('btnEdit').click();
    await sleep(150);
    A('F06c aria-pressed false in preview', $('btnEdit').getAttribute('aria-pressed') === 'false');
    A('F06d editPanel aria-hidden true in preview', $('editPanel').getAttribute('aria-hidden') === 'true');
  } catch (e) { A('F-crash', false, e.message + ' @ ' + e.stack.split('\n')[1]); }

  // ============================== battery G: compose / rename / hotkeys
  if (PHASE === 'g') try {
    A('G01 Edit Source enabled on empty screen', !$('btnEdit').disabled);

    $('btnEdit').click();
    await sleep(300);
    A('G02 compose opens new.md in the editor',
      document.body.classList.contains('editing') && $('docName').textContent === 'new.md' &&
      $('empty').hidden && !$('content').hidden && document.title.startsWith('new.md'));
    A('G02b doc buttons enable while composing',
      !$('btnSave').disabled && !$('btnPrint').disabled && !$('btnOutline').disabled);

    const ed = $('editor');
    ed.setRangeText('# Composed Doc\n\nhello world', 0, 0, 'end');
    ed.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await sleep(400);
    A('G03 live preview works on a composed doc',
      hText($('rendered').querySelector('h1')) === 'Composed Doc' &&
      $('statusLeft').textContent.includes('new.md'));

    $('docName').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await sleep(80);
    const inp = document.querySelector('.doc-name-input');
    A('G04a dblclick turns the name into an input', !!inp && inp.value === 'new.md');
    inp.value = 'renamed.md';
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await sleep(80);
    A('G04b Enter commits the rename',
      $('docName').textContent === 'renamed.md' && document.title.startsWith('renamed.md') &&
      $('statusLeft').textContent.includes('renamed.md'));
    await sleep(1200);
    A('G04c rename reaches the stored session',
      JSON.parse(localStorage.getItem('marxwell.session.v1') || '{}').fileName === 'renamed.md');

    $('docName').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await sleep(80);
    const inp2 = document.querySelector('.doc-name-input');
    inp2.value = 'zzz-cancelled.md';
    inp2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(80);
    A('G05 Escape cancels the rename',
      $('docName').textContent === 'renamed.md' && !document.querySelector('.doc-name-input'));

    $('statusLeft').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await sleep(80);
    A('G06 dblclick on the statusbar name opens the rename input',
      !!document.querySelector('.doc-name-input'));
    document.querySelector('.doc-name-input')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    const origClick = HTMLAnchorElement.prototype.click;
    let dl = null;
    HTMLAnchorElement.prototype.click = function () { dl = { name: this.download }; };
    key(window, 's', { ctrlKey: true });
    await sleep(60);
    HTMLAnchorElement.prototype.click = origClick;
    A('G07 Ctrl+S downloads under the renamed name', dl && dl.name === 'renamed.md', dl && dl.name);

    const order = [...document.querySelectorAll('.actions button')].map(b => b.id);
    A('G08 button order: outline, open, save, edit, print',
      order.indexOf('btnOpen') < order.indexOf('btnSave') &&
      order.indexOf('btnSave') < order.indexOf('btnEdit'), order.join(','));

    let picked = 0;
    $('fileInput').click = () => { picked++; };
    key(window, 'q', { ctrlKey: true });
    await sleep(250);
    A('G09a Ctrl+Q opens the outline', $('outline').classList.contains('open'));
    A('G09b Ctrl+Q does not trigger Open File', picked === 0, 'picked=' + picked);
    key(window, 'q', { ctrlKey: true });
    await sleep(100);
    A('G09c Ctrl+Q toggles the outline closed', !$('outline').classList.contains('open'));
    key(window, 'o', { ctrlKey: true });
    A('G10 plain Ctrl+O still opens the picker', picked === 1, 'picked=' + picked);

    const beforeScroll = window.scrollY;
    ed.setRangeText('', 0, ed.value.length, 'end');
    ed.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await sleep(300);
    $('btnEdit').click();   // close the editor on a completely empty doc
    await sleep(300);
    A('G11 empty doc + close editor keeps the document',
      $('empty').hidden && !$('content').hidden && $('docName').textContent === 'renamed.md',
      'name=' + $('docName').textContent);
    A('G11a the empty doc keeps its snapshot button',
      JSON.parse(localStorage.getItem('marxwell.recents.v1') || '[]')
        .some(e => e.name === 'renamed.md'));
    A('G11b preview mode is back, Edit stays enabled',
      !document.body.classList.contains('editing') && !$('btnEdit').disabled);
    A('G11c no stray scroll from the closed editor', Math.abs(window.scrollY) < 5,
      'scrollY=' + Math.round(window.scrollY) + ' before=' + Math.round(beforeScroll));

    // ---- the fox logo doubles as Create File (with its squeak wiggle) ----
    // 1) a loaded document is open in preview: the fox composes a fresh
    //    new.md, and the outgoing doc's snapshot is kept in the dock
    dropFile('# Outgoing Doc\n\nkeep my spot', 'outgoing.md');
    await until(() => docLoaded('outgoing.md'));
    const fox = document.querySelector('.brand-logo');
    fox.click();
    await sleep(400);
    A('G11d fox click squeaks and composes a fresh new.md',
      $('docName').textContent === 'new.md' && fox.classList.contains('squeak') &&
      document.body.classList.contains('editing') && $('editor').value === '',
      'name=' + $('docName').textContent + ' squeak=' + fox.classList.contains('squeak'));
    const gNames = () => JSON.parse(localStorage.getItem('marxwell.recents.v1') || '[]').map(e => e.name);
    A('G11e the outgoing document was flushed to the dock',
      gNames().includes('outgoing.md'), 'names=' + gNames().join());

    // 2) a new.md draft that already holds text must not be wiped: the fox
    //    moves it aside (new-1.md) and starts another new.md
    const edFox = $('editor');
    edFox.setRangeText('# Precious Draft\n\nmust survive', 0, 0, 'end');
    edFox.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await sleep(400);
    fox.click();
    await sleep(400);
    A('G11f fox on a new.md draft moves it aside, not wiped',
      $('docName').textContent === 'new.md' && $('editor').value === '' &&
      gNames().includes('new-1.md'), 'names=' + gNames().join());
    const draftEntry = JSON.parse(localStorage.getItem('marxwell.recents.v1') || '[]')
      .find(e => e.name === 'new-1.md');
    A('G11g the moved-aside draft keeps its text',
      draftEntry && String(draftEntry.raw).includes('Precious Draft'),
      'raw=' + (draftEntry && String(draftEntry.raw).slice(0, 30)));

    // 3) a second draft presses the fox again: the next free name is used
    edFox.setRangeText('# Second Draft\n', 0, 0, 'end');
    edFox.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await sleep(400);
    fox.click();
    await sleep(400);
    A('G11h a second draft aside gets the next free name',
      gNames().includes('new-1.md') && gNames().includes('new-2.md') &&
      $('docName').textContent === 'new.md' && $('editor').value === '',
      'names=' + gNames().join());

    // back to a clean single empty new.md for the checks below
    document.querySelectorAll('#recentDock .recent').forEach(b => {
      if (b.dataset.name !== 'new.md') {
        b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      }
    });
    await sleep(200);
    A('G11i cleanup: dock holds only the fresh new.md',
      gNames().join() === 'new.md' && docLoaded('new.md'), 'names=' + gNames().join());
    // rename the fresh draft to renamed.md and close the editor, so the
    // flow below continues exactly where the old battery expected it
    $('docName').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await sleep(80);
    document.querySelector('.doc-name-input').value = 'renamed.md';
    document.querySelector('.doc-name-input')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await sleep(80);
    $('btnEdit').click();               // back to preview on an empty doc
    await sleep(300);
    A('G11j cleanup: empty renamed.md in preview again',
      docLoaded('renamed.md') && !document.body.classList.contains('editing'),
      'name=' + $('docName').textContent);

    // leave a composed, renamed document behind for the post-reload check
    $('btnEdit').click();
    await sleep(250);
    const ed3 = $('editor');
    ed3.setRangeText('# Kept For Reload\n', 0, 0, 'end');
    ed3.dispatchEvent(new InputEvent('input', { bubbles: true }));
    $('docName').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await sleep(80);
    document.querySelector('.doc-name-input').value = 'reload-check.md';
    document.querySelector('.doc-name-input')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await sleep(1300);
    const sess = JSON.parse(localStorage.getItem('marxwell.session.v1') || '{}');
    A('G12 composed + renamed document stored for the next open',
      sess.fileName === 'reload-check.md' && String(sess.raw).includes('Kept For Reload'));

    // edit-mode scroll tracking: the active heading must follow the preview
    // scroll while editing, or a reload restores the wrong section (the
    // position from BEFORE entering edit mode)
    const sections = [];
    for (let i = 1; i <= 12; i++) sections.push('## Sec ' + i + '\n\nfiller text for section ' + i + '\n\n');
    pasteText('# Scroll Tracking\n\n' + sections.join(''));
    await until(() => $('rendered').querySelectorAll('h2').length === 12);
    $('btnEdit').click();
    await sleep(600);                                // slide-in settles
    $('sec-3').scrollIntoView({ block: 'start' });
    await sleep(200);
    const activeWhileEditing = document.querySelector('.outline a.active');
    A('G13 active heading follows preview scroll while editing',
      activeWhileEditing && activeWhileEditing.dataset.target === 'sec-3',
      'active=' + (activeWhileEditing && activeWhileEditing.dataset.target));
    await sleep(1000);                                // session saves (1s debounce)
    const sess2 = JSON.parse(localStorage.getItem('marxwell.session.v1') || '{}');
    A('G13a the stored session holds the edit-mode position',
      sess2.activeId === 'sec-3' && sess2.view === 'edit', 'activeId=' + sess2.activeId);
  } catch (e) { A('G-crash', false, e.message + ' @ ' + e.stack.split('\n')[1]); }

  // ================================================== battery R: recents dock
  // phase r1: wipe state and reload, then run as r2 (set __BATPHASE below).
  // Wait out any pending 1s session save first: clearing while it is still
  // armed would let the timer re-write storage after the clear and the
  // "fresh" page would restore the previous phase's state instead.
  if (PHASE === 'r1') try {
    await sleep(1300);   // longer than the 1s session debounce
    localStorage.clear();
    location.reload();   // the battery re-runs on the fresh page
    return 'reloading';
  } catch (e) { A('R-crash', false, e.message + ' @ ' + e.stack.split('\n')[1]); }

  if (PHASE === 'r2') try {
    const dock = $('recentDock');
    const btns = () => [...dock.querySelectorAll('.recent')];
    const names = () => btns().map(b => b.dataset.name);
    const stored = () => JSON.parse(localStorage.getItem('marxwell.recents.v1') || '[]');
    const rc = i => getComputedStyle(dock.children[i]).getPropertyValue('--rc').trim();

    A('R0 dock empty on a fresh start', btns().length === 0);

    dropFile('# A\n\ntext a', 'a.md');
    await until(() => btns().length === 1);
    A('R1 one open -> one square button', btns().length === 1 && names()[0] === 'a.md');
    A('R1a icon-only: doc glyph, no initials text', !dock.textContent.trim() &&
      !!dock.querySelector('.recent-icon svg'));
    A('R1b the name shows on hover (title tooltip)', dock.children[0].title === 'a.md');
    A('R1c first button is violet',
      rc(0) === '#a58fd4', rc(0));
    const dRect = dock.getBoundingClientRect();
    const b0 = dock.children[0].getBoundingClientRect();
    A('R1d the dock is centered in the topbar (group centered, button at its right edge)',
      Math.abs((dRect.left + dRect.right) / 2 - innerWidth / 2) < 3 &&
      Math.abs(dRect.right - b0.right) < 2,
      'dock mid=' + (dRect.left + dRect.right) / 2 + ' vw=' + innerWidth / 2);
    const st0 = getComputedStyle(dock.children[0]);
    A('R1e no movement animation: no keyframes, no position transition',
      st0.animationName === 'none' && /transform/.test(st0.transitionProperty) &&
      !/right|left/.test(st0.transitionProperty),
      'anim=' + st0.animationName + ' trans=' + st0.transitionProperty);

    dropFile('# B\n\ntext b', 'b.md');
    await until(() => btns().length === 2);
    A('R2 second open: newest in front, order is newest-first',
      names().join() === 'b.md,a.md');
    A('R2a b.md gold in front, a.md violet steps left',
      rc(0) === '#d9a860' && rc(1) === '#a58fd4', rc(0) + '/' + rc(1));
    dropFile('# C\n\ntext c', 'c.md');
    await until(() => btns().length === 3);
    A('R3 third open: three buttons, c.md emerald in front',
      names().join() === 'c.md,b.md,a.md' && rc(0) === '#8fbf6f',
      names().join() + ' ' + rc(0));

    dropFile('# D\n\ntext d', 'd.md');
    await until(() => btns().length === 3 && names()[0] === 'd.md');
    A('R4 fourth open: a.md evicted, d.md born violet in front',
      names().join() === 'd.md,c.md,b.md' && rc(0) === '#a58fd4',
      names().join() + ' ' + rc(0));
    A('R4a the survivors keep their colors (c emerald, b gold)',
      rc(1) === '#8fbf6f' && rc(2) === '#d9a860', rc(1) + '/' + rc(2));

    // ---- scroll memory: each snapshot remembers its own reading spot ----
    // a tall document with many sections; read deep into it, then swap away
    // and back - the restore must land on the nearest heading's seat, the
    // exact system the app-start session restore uses
    const secs = Array.from({ length: 40 }, (_, i) => '## Section ' + i + '\n\n' + 'lorem ipsum '.repeat(20)).join('\n\n');
    dropFile('# D\n\n' + secs, 'd.md');
    await until(() => docLoaded('d.md'));
    await sleep(100);
    window.scrollTo(0, 900);
    await sleep(1300);   // position rides the 1s session debounce
    const dEntry = stored().find(e => e.name === 'd.md') || {};
    const seatTop = () => document.getElementById(dEntry.pos.activeId).getBoundingClientRect().top;
    const activeTarget = () => (document.querySelector('.outline a.active') || {}).dataset.target;
    A('S1 the stored snapshot holds the session-shaped position',
      dEntry.pos && typeof dEntry.pos.scrollY === 'number' &&
      typeof dEntry.pos.activeId === 'string' && dEntry.pos.activeId.startsWith('section-'),
      'pos=' + JSON.stringify(dEntry.pos));

    btns().find(b => b.dataset.name === 'b.md').click();   // swap away
    await until(() => docLoaded('b.md'));
    A('S2 a swap lands on top of the other document',
      Math.abs(window.scrollY) < 2, 'scrollY=' + window.scrollY);
    A('S2a swapping away kept d.md\'s spot stored',
      JSON.stringify((stored().find(e => e.name === 'd.md') || {}).pos) === JSON.stringify(dEntry.pos));

    btns().find(b => b.dataset.name === 'd.md').click();   // swap back
    await until(() => docLoaded('d.md'));
    await sleep(500);   // double rAF + settle before measuring the seat
    A('S3 swapping back seats the nearest heading (top at the 72px seat)',
      Math.abs(seatTop() - 72) < 6, 'top=' + seatTop());
    A('S3a the seated heading is the active outline entry',
      activeTarget() === dEntry.pos.activeId, 'active=' + activeTarget());

    // press a cached one: loads, does NOT reorder (presses are not openings)
    btns().find(b => b.dataset.name === 'b.md').click();
    await until(() => docLoaded('b.md'));
    await sleep(300);
    A('R5 press loads the cached snapshot, order untouched',
      hText($('rendered').querySelector('h1')) === 'B' &&
      names().join() === 'd.md,c.md,b.md', 'order=' + names().join());

    // edit it: the snapshot must stay fresh without touching the order
    $('btnEdit').click();
    await sleep(400);
    $('editor').setRangeText('# B+\n\nedited', 0, 0, 'end');
    $('editor').dispatchEvent(new InputEvent('input', { bubbles: true }));
    await sleep(1600);   // snapshot rides the 1s session debounce
    A('R6 edits refresh the stored snapshot',
      (stored().find(e => e.name === 'b.md') || {}).raw === $('editor').value,
      'raw=' + ((stored().find(e => e.name === 'b.md') || {}).raw || '').slice(0, 20));
    A('R6a editing did not reorder the buttons', names().join() === 'd.md,c.md,b.md');
    $('btnEdit').click();   // close editor, keep the doc
    await sleep(400);

    // rename follows the entry in place
    $('docName').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await sleep(100);
    const rin = document.querySelector('.doc-name-input');
    rin.value = 'renamed.md';
    rin.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await sleep(200);
    A('R7 a rename updates the button in place',
      names().join() === 'd.md,c.md,renamed.md' && dock.children[2].title === 'renamed.md',
      'order=' + names().join());

    // closing the editor on an empty doc keeps it: the snapshot dock's
    // right-click is the one way to remove a document
    await sleep(200);
    $('btnEdit').click();
    await sleep(300);
    $('editor').setRangeText('', 0, $('editor').value.length, 'end');
    $('editor').dispatchEvent(new InputEvent('input', { bubbles: true }));
    await sleep(300);
    $('btnEdit').click();  // close on empty -> the doc stays
    await sleep(300);
    A('R8 closing the editor on an empty doc keeps its button',
      btns().some(b => b.dataset.name === 'renamed.md') &&
      names().join() === 'd.md,c.md,renamed.md', 'order=' + names().join());
    A('R8b the kept empty doc is still the open one',
      docLoaded('renamed.md') && $('empty').hidden === true);
    A('R8a survivors keep their colors after the close',
      rc(0) === '#a58fd4' && rc(1) === '#8fbf6f', rc(0) + '/' + rc(1));

    // ---- right-click removal: the slots are the user's to manage ----
    btns().find(b => b.dataset.name === 'c.md')
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await sleep(150);
    A('R11 right-click removes the entry and its button',
      !btns().some(b => b.dataset.name === 'c.md') &&
      !stored().some(e => e.name === 'c.md'), 'order=' + names().join());
    A('R11a the survivors keep their slots and colors',
      names().join() === 'd.md,renamed.md' && rc(0) === '#a58fd4' && rc(1) === '#d9a860',
      'order=' + names().join());

    // re-open a doc so session writes flow again: the update-only sync must
    // not resurrect the right-clicked-away entry
    btns().find(b => b.dataset.name === 'd.md').click();
    await until(() => docLoaded('d.md'));
    await sleep(1300);   // the 1s session write fires here
    A('R11b the deleted entry stays gone after a session write',
      !stored().some(e => e.name === 'c.md') && names().join() === 'd.md,renamed.md');
  } catch (e) { A('R-crash', false, e.message + ' @ ' + e.stack.split('\n')[1]); }

  // phase r3: persistence - run `agent-browser reload`, then eval with
  // __BATPHASE='r3' (state at end of r2: d.md violet + renamed.md gold,
  // d.md open at its stored position)
  if (PHASE === 'r3') try {
    const dock = $('recentDock');
    const names = () => [...dock.querySelectorAll('.recent')].map(b => b.dataset.name);
    const rc = i => getComputedStyle(dock.children[i]).getPropertyValue('--rc').trim();
    const stored = () => JSON.parse(localStorage.getItem('marxwell.recents.v1') || '[]');
    A('R9 the dock restores from local storage on init',
      names().join() === 'd.md,renamed.md', 'order=' + names().join());
    A('R9a restored entries keep their life colors',
      rc(0) === '#a58fd4' && rc(1) === '#d9a860', rc(0) + '/' + rc(1));
    const dPos = (stored().find(e => e.name === 'd.md') || {}).pos;
    A('R9b the session-shaped position survives the restart in storage',
      dPos && typeof dPos.scrollY === 'number' &&
      typeof dPos.activeId === 'string', 'pos=' + JSON.stringify(dPos));

    // pressing the snapshot of the ALREADY OPEN document does nothing at all
    A('R10 the restored session reopens d.md',
      docLoaded('d.md'), 'name=' + $('docName').textContent);
    await sleep(700);                          // outlast the reload's 350ms re-seat
    window.scrollTo(0, 0);                     // park away from the stored seat
    await sleep(150);
    const stillTop = () => Math.round(window.scrollY) < 2;
    let noOpRenders = 0;
    const mo = new MutationObserver(() => noOpRenders++);
    mo.observe($('rendered'), { childList: true, subtree: true });
    dock.children[0].click();                  // d.md - the open document
    await sleep(700);                         // a reload would re-seat by now
    mo.disconnect();
    A('R10a pressing the open doc\'s button is a no-op (no run, no re-seat)',
      docLoaded('d.md') && stillTop() && noOpRenders === 0,
      'name=' + $('docName').textContent + ' scrollY=' + Math.round(window.scrollY) +
      ' renders=' + noOpRenders);
    A('R10b the no-op press did not reorder',
      names().join() === 'd.md,renamed.md', 'order=' + names().join());

    // a different snapshot still swaps and seats normally
    document.getElementById(dPos.activeId).scrollIntoView({ block: 'start' });
    await sleep(150);                         // re-seat before the swap flush
    dock.children[1].click();                 // renamed.md
    await until(() => docLoaded('renamed.md'));
    A('R10c pressing another snapshot still opens it',
      docLoaded('renamed.md') && $('empty').hidden === true);
    dock.children[0].click();                 // back to d.md
    await until(() => docLoaded('d.md'));
    await sleep(500);   // double rAF + settle before measuring the seat
    A('S4 a restored button still seats the remembered heading (top at 72px)',
      Math.abs(document.getElementById(dPos.activeId).getBoundingClientRect().top - 72) < 6,
      'top=' + Math.round(document.getElementById(dPos.activeId).getBoundingClientRect().top));
  } catch (e) { A('R-crash', false, e.message + ' @ ' + e.stack.split('\n')[1]); }

  // phase T: topbar layout invariants across dock states (run on a fresh
  // page with cleared storage; walks 0 -> 1 -> 3 buttons). Guards the bug
  // where the action buttons drifted into the center track when the dock
  // had no buttons at all.
  if (PHASE === 'T') try {
    const tb = document.querySelector('.topbar');
    const brandEl = () => document.querySelector('.topbar > .brand').getBoundingClientRect();
    const actEl = () => document.querySelector('.topbar > .actions').getBoundingClientRect();
    const dockEl = $('recentDock');
    const btns = () => [...dockEl.querySelectorAll('.recent')];

    A('T0 fresh start: no snapshot buttons, dock hidden',
      btns().length === 0 && dockEl.hidden, 'n=' + btns().length);
    const cols = getComputedStyle(tb).gridTemplateColumns.split(' ');
    A('T1 three topbar tracks at all times, sides equal',
      cols.length === 3 && Math.abs(parseFloat(cols[0]) - parseFloat(cols[2])) < 1,
      cols.join('|'));
    const a0 = actEl(), b0 = brandEl();
    A('T2 with 0 buttons the actions stay in the right corner',
      Math.abs(a0.right - (innerWidth - 16)) < 3, 'right=' + Math.round(a0.right) + ' vw=' + innerWidth);
    A('T3 actions are not lured into the center track',
      Math.abs(a0.left - (innerWidth - a0.width) / 2) > 40, 'left=' + Math.round(a0.left));
    A('T4 the brand stays in the left corner', b0.left <= 18, 'left=' + Math.round(b0.left));

    dropFile('# One\n\nbody', 'one.md');
    await until(() => btns().length === 1);
    const r1 = btns()[0].getBoundingClientRect();
    A('T5 one button: dead-center of the topbar',
      Math.abs((r1.left + r1.right) / 2 - innerWidth / 2) < 3,
      'cx=' + Math.round((r1.left + r1.right) / 2) + ' vw/2=' + Math.round(innerWidth / 2));
    const a1 = actEl();
    A('T6 one button: actions did not move',
      Math.abs(a1.right - a0.right) < 1 && Math.abs(a1.left - a0.left) < 1,
      'dRight=' + Math.round(a1.right - a0.right));

    dropFile('# Two\n\nbody', 'two.md');
    dropFile('# Three\n\nbody', 'three.md');
    await until(() => btns().length === 3);
    const dr = dockEl.getBoundingClientRect();
    A('T7 three buttons: dock dead-center',
      Math.abs((dr.left + dr.right) / 2 - innerWidth / 2) < 3,
      'cx=' + Math.round((dr.left + dr.right) / 2));
    const a2 = actEl(), b2 = brandEl();
    A('T8 three buttons: actions still unmoved',
      Math.abs(a2.right - a0.right) < 1 && Math.abs(a2.left - a0.left) < 1,
      'dRight=' + Math.round(a2.right - a0.right));
    A('T9 the brand still unmoved', Math.abs(b2.left - b0.left) < 1,
      'dLeft=' + Math.round(b2.left - b0.left));
  } catch (e) { A('T-crash', false, e.message + ' @ ' + e.stack.split('\n')[1]); }

  // phase J: outline jumps on a ~50KB document (fresh page). Guards the bug
  // where the smooth glide stalled midway through dozens of screens of
  // body text; every outline click must land on the heading seat instantly.
  if (PHASE === 'J') try {
    const secs = Array.from({ length: 50 }, (_, i) =>
      '## S' + i + '\n\n' + 'lorem ipsum dolor sit amet '.repeat(38)).join('\n\n');
    const big = '# J\n\n' + secs;                       // ~51KB of markdown
    A('J0 the document is ~50KB', big.length > 45000 && big.length < 60000,
      'len=' + big.length);
    dropFile(big, 'big.md');
    await until(() => docLoaded('big.md'));
    const items = () => [...$('outlineList').querySelectorAll('a')];
    await until(() => items().length === 51);           // h1 + 50 sections
    $('btnOutline').click();                            // open the rail (button path)
    await sleep(300);
    A('J0a outline opened', $('outline').classList.contains('open'));

    window.scrollTo(0, 0);                              // start at the very top
    await sleep(100);
    const far = items()[46];                           // deep, near the end
    const farEl = document.getElementById(far.dataset.target);
    let t0 = performance.now();
    far.click();
    let landed = await until(() => Math.abs(farEl.getBoundingClientRect().top - 72) < 6, 400);
    const el1 = performance.now() - t0;
    A('J1 the far jump lands on the seat, instantly',
      landed && el1 < 350, 'elapsed=' + Math.round(el1) + 'ms');
    A('J2 seat precision (top at the 72px slot)',
      Math.abs(farEl.getBoundingClientRect().top - 72) < 6,
      'top=' + Math.round(farEl.getBoundingClientRect().top));
    A('J3 it is a deep jump, not the middle of the document',
      window.scrollY > (document.documentElement.scrollHeight - innerHeight) * 0.5,
      'scrollY=' + Math.round(window.scrollY));
    A('J4 the clicked entry is active right after the jump',
      far.classList.contains('active') &&
      document.querySelector('.outline a.active') === far);
    A('J5 the outline closed after the click',
      !$('outline').classList.contains('open'));

    const near = items()[2];                           // back up near the top
    const nearEl = document.getElementById(near.dataset.target);
    t0 = performance.now();
    near.click();
    landed = await until(() => Math.abs(nearEl.getBoundingClientRect().top - 72) < 6, 400);
    A('J6 the upward jump is instant too',
      landed && performance.now() - t0 < 350,
      'elapsed=' + Math.round(performance.now() - t0) + 'ms');
    A('J7 landed near the top', window.scrollY < 2000, 'scrollY=' + Math.round(window.scrollY));

    t0 = performance.now();                            // once more, far down
    far.click();
    landed = await until(() => Math.abs(farEl.getBoundingClientRect().top - 72) < 6, 400);
    A('J8 a second far jump is still instant',
      landed && performance.now() - t0 < 350,
      'elapsed=' + Math.round(performance.now() - t0) + 'ms');

    // in-content anchor link on the same big document: same instant rule
    pasteText('# JA\n\n' + Array.from({ length: 40 }, (_, i) =>
      '## A' + i + '\n\n' + 'lorem ipsum dolor sit amet '.repeat(38)).join('\n\n') +
      '\n\n[back to A3](#a3)\n');
    await until(() => $('rendered').querySelector('a[href="#a3"]'));
    const aEl = document.getElementById('a3');
    window.scrollTo(0, 0);                          // start high at the doc start
    await sleep(80);
    const a0 = performance.now();
    $('rendered').querySelector('a[href="#a3"]').click();
    landed = await until(() => Math.abs(aEl.getBoundingClientRect().top - 72) < 6, 400);
    A('J9 in-content anchor link on the huge doc is instant',
      landed && performance.now() - a0 < 350,
      'elapsed=' + Math.round(performance.now() - a0) + 'ms top=' +
      Math.round(aEl.getBoundingClientRect().top));
    A('J10 anchor lands on the exact seat, not mid-document',
      Math.abs(aEl.getBoundingClientRect().top - 72) < 6,
      'top=' + Math.round(aEl.getBoundingClientRect().top));
  } catch (e) { A('J-crash', false, e.message + ' @ ' + e.stack.split('\n')[1]); }

  // phase X: snapshot deletion fall-forward + cache clearing + Create File
  // (run on a fresh page with cleared storage)
  if (PHASE === 'X') try {
    const dock = $('recentDock');
    const btns = () => [...dock.querySelectorAll('.recent')];
    const names = () => btns().map(b => b.dataset.name);
    const stored = () => JSON.parse(localStorage.getItem('marxwell.recents.v1') || '[]');
    const cur = () => $('docName').textContent;
    const rm = n => btns().find(b => b.dataset.name === n)
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    A('X0 fresh start: empty state visible',
      $('empty').hidden === false && btns().length === 0);

    // Create File button: same as pressing Edit Source from the start screen
    $('btnCreate').click();
    await until(() => $('empty').hidden === true, 2000);
    A('X1 Create File leaves the start screen into the editor',
      cur() === 'new.md' && document.body.classList.contains('editing'),
      'name=' + cur() + ' editing=' + document.body.classList.contains('editing'));
    $('editor').setRangeText('# Composed\n\nhello', 0, 0, 'end');
    $('editor').dispatchEvent(new InputEvent('input', { bubbles: true }));
    await sleep(1600);                     // ride the session debounce
    A('X2 the composed doc got a snapshot button',
      btns().length === 1 && names().join() === 'new.md', 'names=' + names().join());

    // fall-forward: delete a NON-current doc - view must not change
    dropFile('# Other\n\nother body', 'other.md');
    await until(() => cur() === 'other.md');
    await sleep(300);
    rm('other.md');                        // deleting the OPEN doc, one survivor
    await until(() => cur() !== 'other.md' || $('empty').hidden === false, 2000);
    A('X3 deleting the open doc falls forward to the survivor',
      cur() === 'new.md' && $('empty').hidden === true &&
      hText($('rendered').querySelector('h1')) === 'Composed',
      'cur=' + cur() + ' h1=' + hText($('rendered').querySelector('h1')));
    A('X3a the deleted entry is gone from dock and storage',
      !names().includes('other.md') && !stored().some(e => e.name === 'other.md'),
      'names=' + names().join());

    // editing after a fall-forward must not resurrect the deleted entry
    $('btnEdit').click();
    await sleep(300);
    $('editor').setRangeText('# B2\n\nedit', 0, 0, 'end');
    $('editor').dispatchEvent(new InputEvent('input', { bubbles: true }));
    await sleep(1600);
    A('X4 session writes do not resurrect the deleted entry',
      !stored().some(e => e.name === 'other.md') && names().join() === 'new.md',
      'names=' + names().join());
    $('btnEdit').click();                  // close editor, keep doc
    await sleep(300);

    // deleting the LAST snapshot: back to the start box, cache empty
    rm('new.md');
    await until(() => $('empty').hidden === false, 2000);
    A('X5 deleting the last snapshot returns to the start screen',
      $('empty').hidden === false && $('content').hidden === true &&
      $('docName').hidden === true,
      'docName=' + cur() + ' status=' + $('statusLeft').textContent);
    A('X6 the cache is fully cleared',
      btns().length === 0 && stored().length === 0,
      'stored=' + stored().length);
    A('X6a the stored session is gone too',
      localStorage.getItem('marxwell.session.v1') === null, 'session=' +
      localStorage.getItem('marxwell.session.v1'));
    A('X8 print buttons disabled again on the start screen',
      $('btnPrint').disabled === true && $('btnSave').disabled === true);

    // the cleared app restarts clean: Create File works again from scratch
    $('btnCreate').click();
    await until(() => $('empty').hidden === true, 2000);
    A('X9 after clearing, Create File still works',
      cur() === 'new.md' && document.body.classList.contains('editing'),
      'name=' + cur());

    // the reported bug: a brand-new empty new.md open in the editor + Ctrl+V
    // of a .md file copied in the file manager must open that file, exactly
    // like every other snapshot-loaded document behaves
    await sleep(300);
    const vdt = new DataTransfer();
    vdt.items.add(new File(['# Opened Over Compose\n'], 'v-over-compose.md', { type: 'text/markdown' }));
    $('editor').dispatchEvent(new ClipboardEvent('paste', { clipboardData: vdt, bubbles: true, cancelable: true }));
    A('X9a Ctrl+V file over an empty new.md opens it',
      await until(() => cur() === 'v-over-compose.md'), 'name=' + cur());
    A('X9b the opened file lands in preview mode',
      !document.body.classList.contains('editing'), 'editing=' + document.body.classList.contains('editing'));

    // walk the whole cache down to the start screen, doc by doc
    dropFile('# Alpha\n\na', 'alpha.md');
    dropFile('# Beta\n\nb', 'beta.md');
    dropFile('# Gamma\n\ng', 'gamma.md');
    await until(() => cur() === 'gamma.md' && btns().length === 3);
    rm('gamma.md');                        // delete the OPEN one (top of stack)
    await until(() => cur() !== 'gamma.md', 2000);
    A('X10 fall-forward walks to the newest survivor',
      cur() === 'beta.md' && hText($('rendered').querySelector('h1')) === 'Beta',
      'cur=' + cur());
    rm('beta.md');                         // delete the new OPEN one again
    await until(() => cur() !== 'beta.md', 2000);
    A('X11 second fall-forward lands on the last survivor',
      cur() === 'alpha.md' && hText($('rendered').querySelector('h1')) === 'Alpha',
      'cur=' + cur());
    rm('alpha.md');                        // the last one: cache empty
    await until(() => $('empty').hidden === false, 2000);
    A('X12 the whole cache cleared doc by doc',
      btns().length === 0 && stored().length === 0 &&
      $('empty').hidden === false,
      'stored=' + stored().length);
    A('X13 the start screen shows the Create File button again',
      $('btnCreate') && $('empty').hidden === false &&
      $('btnCreate').offsetParent !== null);
  } catch (e) { A('X-crash', false, e.message + ' @ ' + e.stack.split('\n')[1]); }

  // phase M: phone topbar geometry (run at a phone viewport, e.g. 375x667
  // via `agent-browser set viewport`). Below 640px the topbar stacks in two
  // rows - brand + file name on top, cached squares left / controls right
  // under them - so the two groups can never collide, whatever the dock holds.
  if (PHASE === 'M') try {
    const tb = document.querySelector('.topbar');
    const brand = document.querySelector('.topbar > .brand');
    const act = document.querySelector('.topbar > .actions');
    const dockEl = $('recentDock');
    const btns = () => [...dockEl.querySelectorAll('.recent')];

    A('M0 running at a phone viewport', innerWidth <= 640, 'vw=' + innerWidth);
    A('M1 two-row topbar is taller than the desktop 54px',
      tb.getBoundingClientRect().height > 60, 'h=' + Math.round(tb.getBoundingClientRect().height));
    const colT = getComputedStyle(tb).gridTemplateAreas;
    A('M2 grid seats brand on row 1, dock + actions on row 2',
      /"brand[^"]*"\s*".*dock.*actions.*"/.test(colT.replace(/'/g, '"')), JSON.stringify(colT));

    // fill the dock with three documents, the worst case for the width
    dropFile('# One\n\nbody', 'one.md');
    dropFile('# Two\n\nbody', 'two.md');
    dropFile('# Three\n\nbody', 'three.md');
    await until(() => btns().length === 3);
    const d = dockEl.getBoundingClientRect();
    const a = act.getBoundingClientRect();
    const b = brand.getBoundingClientRect();
    A('M3 cached squares sit at the left edge of the row', d.left <= 20, 'left=' + Math.round(d.left));
    A('M4 control buttons keep the right edge', a.right >= innerWidth - 20, 'right=' + Math.round(a.right));
    A('M5 no collision: a clear gap between the cached and control groups',
      a.left - d.right >= 6, 'gap=' + Math.round(a.left - d.right));
    A('M6 both groups live on the second row', d.top >= b.bottom - 2 && Math.abs(a.top - d.top) < 8,
      'dockY=' + Math.round(d.top) + ' actY=' + Math.round(a.top) + ' brandBottom=' + Math.round(b.bottom));
    A('M7 the brand keeps the first row to itself', b.bottom <= d.top + 2,
      'brandBottom=' + Math.round(b.bottom) + ' dockTop=' + Math.round(d.top));

    // content must clear the taller bar
    const layPad = parseFloat(getComputedStyle(document.querySelector('.layout')).paddingTop);
    A('M8 page padding follows the two-row height',
      layPad >= tb.getBoundingClientRect().height - 1, 'pad=' + layPad);
    const mainTop = document.querySelector('.main').getBoundingClientRect().top;
    A('M9 content starts below the topbar', mainTop >= tb.getBoundingClientRect().bottom - 1,
      'mainTop=' + Math.round(mainTop));

    // a long file name must ellipsize inside its row, not push the layout
    dropFile('# Long\n\nbody', 'an-extremely-long-document-name-that-keeps-going-on.md');
    await until(() => docLoaded('an-extremely-long-document-name-that-keeps-going-on.md'));
    const dn = $('docName').getBoundingClientRect();
    const tbR = tb.getBoundingClientRect();
    A('M10 a long file name stays inside row 1', dn.right <= tbR.right - 10,
      'right=' + Math.round(dn.right) + ' barRight=' + Math.round(tbR.right));
    A('M11 the long name is ellipsized, not overflowing',
      $('docName').scrollWidth > $('docName').clientWidth,
      'scroll=' + $('docName').scrollWidth + ' client=' + $('docName').clientWidth);

    // the dock empty state keeps row 2 clean too
    btns().forEach(btn => btn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    await until(() => btns().length === 0, 2000);
    const a2 = act.getBoundingClientRect();
    A('M12 empty dock: controls still on the right, nothing drifted',
      Math.abs(a2.right - a.right) < 1 && btns().length === 0,
      'right drift=' + Math.round(a2.right - a.right));
  } catch (e) { A('M-crash', false, e.message + ' @ ' + e.stack.split('\n')[1]); }

  window.__BATDONE = PHASE;
  const failed = out.filter(r => !r.ok);
  return JSON.stringify({ phase: PHASE, total: out.length, failed: failed.length, results: out });
})()
