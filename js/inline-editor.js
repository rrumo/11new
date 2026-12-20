/* ============================================
   INLINE EDITOR (E key)
   - Click-to-edit game one-liner, title, date, price, tags, key points
   - Font size A- / A+, Alt+Drag position offset
   - Add / Remove tag, 30-step Undo/Redo (Ctrl+Z / Ctrl+Y)
   - Reset & Clean HTML Export (Ctrl+S) embedding edited JSON
   ============================================ */
(function () {
  const store = window.BalguldanStore;
  const toolbar = document.getElementById('edit-toolbar');
  const statusEl = document.getElementById('edit-status');
  const MAX_UNDO = 30;

  let editing = false;
  let selectedEl = null;
  let undoStack = [];
  let redoStack = [];
  let dragState = null;

  function pushUndo() {
    undoStack.push(store.exportJsonString());
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    redoStack = [];
  }

  function applySnapshot(jsonStr) {
    try {
      const parsed = JSON.parse(jsonStr);
      store.setState(parsed);
      window.__DECK__.rerenderCurrent();
      if (editing) bindEditableNodes();
    } catch (err) {
      console.error('Undo snapshot error:', err);
    }
  }

  function saveFieldValue(key, text) {
    const idx = window.__DECK__.getCurrentGameIndex();
    if (idx < 0) return;
    const g = store.getGame(idx);
    if (!g) return;

    if (key === 'oneLiner') g.oneLiner = text;
    else if (key === 'title') g.title = text;
    else if (key === 'date') g.date = text;
    else if (key === 'price') g.price = text;
    else if (key === 'rawLine') g.rawLine = text;
    else if (key.startsWith('tag:')) {
      const ti = parseInt(key.split(':')[1], 10);
      if (Array.isArray(g.tags) && ti >= 0 && ti < g.tags.length) g.tags[ti] = text;
    } else if (key.startsWith('point:')) {
      const pi = parseInt(key.split(':')[1], 10);
      if (Array.isArray(g.points) && pi >= 0 && pi < g.points.length) g.points[pi] = text;
    }
    store.save();

    // Sync mirrored oneLiner or title immediately
    if (key === 'oneLiner') {
      const coverEl = document.getElementById('cover-oneliner');
      const miniEl = document.getElementById('info-oneliner-mini');
      if (coverEl && document.activeElement !== coverEl) coverEl.textContent = text;
      if (miniEl && document.activeElement !== miniEl) miniEl.textContent = text;
    }
    if (key === 'title') {
      const c = document.getElementById('cover-title');
      const i = document.getElementById('info-title');
      if (c && document.activeElement !== c) c.textContent = text;
      if (i && document.activeElement !== i) i.textContent = text;
    }
  }

  function saveStyleValue(el, styleObj) {
    const idx = window.__DECK__.getCurrentGameIndex();
    if (idx < 0) return;
    const g = store.getGame(idx);
    const key = el && el.dataset.editable;
    if (!g || !key) return;
    if (!g.customStyles) g.customStyles = {};
    g.customStyles[key] = Object.assign({}, g.customStyles[key], styleObj);
    store.save();
  }

  function bindEditableNodes() {
    const nodes = document.querySelectorAll('[data-editable]');
    nodes.forEach((el) => {
      el.setAttribute('contenteditable', editing ? 'true' : 'false');
      el.setAttribute('spellcheck', 'false');
      if (editing && !el.dataset.editBound) {
        el.dataset.editBound = '1';
        el.addEventListener('focus', () => {
          selectElement(el);
          pushUndo();
        });
        el.addEventListener('input', () => {
          saveFieldValue(el.dataset.editable, el.textContent.trim());
        });
        el.addEventListener('click', (e) => {
          if (!editing) return;
          e.stopPropagation();
          selectElement(el);
        });
        el.addEventListener('pointerdown', (e) => {
          if (!editing || !e.altKey) return;
          e.preventDefault();
          selectElement(el);
          pushUndo();
          const m = /translate3d\(([-\d.]+)px,\s*([-\d.]+)px/.exec(el.style.transform || '');
          dragState = {
            el,
            sx: e.clientX,
            sy: e.clientY,
            ox: m ? parseFloat(m[1]) : 0,
            oy: m ? parseFloat(m[2]) : 0,
          };
          el.setPointerCapture(e.pointerId);
        });
        el.addEventListener('pointermove', (e) => {
          if (!dragState || dragState.el !== el) return;
          const dx = Math.round(e.clientX - dragState.sx);
          const dy = Math.round(e.clientY - dragState.sy);
          const tf = `translate3d(${dragState.ox + dx}px, ${dragState.oy + dy}px, 0)`;
          el.style.transform = tf;
        });
        el.addEventListener('pointerup', () => {
          if (!dragState || dragState.el !== el) return;
          saveStyleValue(el, { transform: el.style.transform });
          dragState = null;
        });
      }
    });
  }

  function selectElement(el) {
    if (selectedEl) selectedEl.classList.remove('is-selected');
    selectedEl = el;
    if (selectedEl) {
      selectedEl.classList.add('is-selected');
      statusEl.textContent = `편집 중: ${el.dataset.editable}`;
    } else {
      statusEl.textContent = '편집 모드 활성';
    }
  }

  function adjustFontSize(delta) {
    if (!selectedEl) {
      window.__DECK__.showToast('먼저 수정할 텍스트를 클릭해줘');
      return;
    }
    pushUndo();
    const cur = parseFloat(getComputedStyle(selectedEl).fontSize) || 24;
    const next = Math.max(14, Math.min(110, Math.round(cur + delta)));
    selectedEl.style.fontSize = `${next}px`;
    saveStyleValue(selectedEl, { fontSize: `${next}px` });
  }

  function addTag() {
    const idx = window.__DECK__.getCurrentGameIndex();
    if (idx < 0) return window.__DECK__.showToast('게임 화면에서 태그를 추가해줘');
    const g = store.getGame(idx);
    const val = window.prompt('추가할 특이사항 태그:');
    if (!val || !val.trim()) return;
    pushUndo();
    g.tags = g.tags || [];
    g.tags.push(val.trim());
    store.save();
    window.__DECK__.rerenderCurrent();
    bindEditableNodes();
  }

  function removeSelectedTag() {
    if (!selectedEl || !selectedEl.dataset.editable.startsWith('tag:')) {
      return window.__DECK__.showToast('삭제할 특이사항 태그를 먼저 선택해줘');
    }
    const idx = window.__DECK__.getCurrentGameIndex();
    const ti = parseInt(selectedEl.dataset.editable.split(':')[1], 10);
    const g = store.getGame(idx);
    if (!g || !Array.isArray(g.tags)) return;
    pushUndo();
    g.tags.splice(ti, 1);
    store.save();
    selectElement(null);
    window.__DECK__.rerenderCurrent();
    bindEditableNodes();
  }

  function exportCleanHtml() {
    // Bump storageVersion so re-deployed index.html overrides older localStorage caches
    store.getState().storageVersion = 'v-' + Date.now();
    store.save();
    // Clone current document, inject updated JSON, strip runtime editor states
    const clone = document.documentElement.cloneNode(true);
    clone.querySelector('body').classList.remove('is-editing', 'obs-clean', 'cursor-idle');
    clone.querySelectorAll('[contenteditable]').forEach((el) => {
      el.removeAttribute('contenteditable');
      el.removeAttribute('spellcheck');
      el.removeAttribute('data-edit-bound');
      el.classList.remove('is-selected');
    });
    const jsonEl = clone.querySelector('#games-data-json');
    if (jsonEl) {
      jsonEl.textContent = '\n' + store.exportJsonString() + '\n  ';
    }
    const htmlOut = '<!DOCTYPE html>\n' + clone.outerHTML;
    const blob = new Blob([htmlOut], { type: 'text/html;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'index.html';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 300);
    window.__DECK__.showToast('수정 데이터 반영 index.html 저장 완료');
  }

  function toggle(force) {
    editing = typeof force === 'boolean' ? force : !editing;
    document.body.classList.toggle('is-editing', editing);
    document.getElementById('btn-edit').classList.toggle('is-active', editing);
    bindEditableNodes();
    if (!editing) selectElement(null);
    window.__DECK__.showToast(editing ? '인라인 편집 모드 (Ctrl+S 저장)' : '인라인 편집 종료');
  }

  document.getElementById('btn-edit').addEventListener('click', () => toggle());
  document.getElementById('edit-font-dec').addEventListener('click', () => adjustFontSize(-2));
  document.getElementById('edit-font-inc').addEventListener('click', () => adjustFontSize(2));
  document.getElementById('edit-add-tag').addEventListener('click', addTag);
  document.getElementById('edit-del-tag').addEventListener('click', removeSelectedTag);
  document.getElementById('edit-undo').addEventListener('click', () => {
    if (!undoStack.length) return;
    redoStack.push(store.exportJsonString());
    applySnapshot(undoStack.pop());
  });
  document.getElementById('edit-redo').addEventListener('click', () => {
    if (!redoStack.length) return;
    undoStack.push(store.exportJsonString());
    applySnapshot(redoStack.pop());
  });
  document.getElementById('edit-reset').addEventListener('click', () => {
    if (!window.confirm('로컬 편집 내역을 모두 초기화하고 원본으로 되돌릴까?')) return;
    store.reset();
    window.__DECK__.rerenderCurrent();
    bindEditableNodes();
    window.__DECK__.showToast('원본 데이터 복원 완료');
  });
  document.getElementById('edit-save').addEventListener('click', exportCleanHtml);
  document.getElementById('edit-close').addEventListener('click', () => toggle(false));

  document.addEventListener('keydown', (e) => {
    if (!editing) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      if (!undoStack.length) return;
      e.preventDefault();
      redoStack.push(store.exportJsonString());
      applySnapshot(undoStack.pop());
    } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
      if (!redoStack.length) return;
      e.preventDefault();
      undoStack.push(store.exportJsonString());
      applySnapshot(redoStack.pop());
    }
  });

  window.BalguldanEditor = {
    toggle,
    isEditing: () => editing,
    refreshBind: bindEditableNodes,
    exportCleanHtml,
  };
})();
