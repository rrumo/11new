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
    else if (key === 'korean') {
      g.korean = text;
      g.noKorean = text.includes('비한글') || text.includes('미지원');
      g.voice = text.includes('음성');
    }
    else if (key === 'rawLine') g.rawLine = text;
    else if (key.startsWith('tag:')) {
      const ti = parseInt(key.split(':')[1], 10);
      if (Array.isArray(g.tags) && ti >= 0 && ti < g.tags.length) g.tags[ti] = text;
    } else if (key.startsWith('point:')) {
      const pi = parseInt(key.split(':')[1], 10);
      if (Array.isArray(g.points) && pi >= 0 && pi < g.points.length) g.points[pi] = text;
    }
    store.save();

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
      el.setAttribute('contenteditable', editing ? 'plaintext-only' : 'false');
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
          const scale = document.getElementById('deck-stage').getBoundingClientRect().width / 1920;
          const dx = Math.round((e.clientX - dragState.sx) / scale);
          const dy = Math.round((e.clientY - dragState.sy) / scale);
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
    const next = Math.max(14, Math.min(150, Math.round(cur + delta)));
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

  const GH_REPO = 'rrumo/11new';
  const GH_PATH = 'index.html';
  const TOKEN_KEY = 'balguldan_11new_gh_token';

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64ToUtf8(b64) {
    const binary = atob(b64.replace(/\s+/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  function exportCleanHtml() {
    // Bump storageVersion only in the exported file so current localStorage stays matched
    const nextVersion = 'v-' + Date.now();
    const jsonText = store.exportJsonString(nextVersion);
    // Clone current document, inject updated JSON, strip runtime editor & deck states
    const clone = document.documentElement.cloneNode(true);
    clone.querySelector('body').classList.remove('is-editing');
    const stage = clone.querySelector('#deck-stage');
    if (stage) stage.removeAttribute('style');
    const intro = clone.querySelector('#view-intro');
    if (intro) { intro.hidden = false; intro.classList.add('active'); }
    const game = clone.querySelector('#view-game');
    if (game) {
      game.hidden = true;
      game.classList.remove('active', 'anim-cover', 'anim-info');
      game.dataset.phase = 'cover';
    }
    const outro = clone.querySelector('#view-outro');
    if (outro) { outro.hidden = true; outro.classList.remove('active'); }
    const outroGrid = clone.querySelector('#outro-grid');
    if (outroGrid) outroGrid.replaceChildren();
    const video = clone.querySelector('#shared-video');
    if (video) { video.removeAttribute('src'); video.removeAttribute('poster'); }
    const wipe = clone.querySelector('#wipe-overlay');
    if (wipe) wipe.classList.remove('is-running-fwd', 'is-running-bwd');
    const toast = clone.querySelector('#toast');
    if (toast) { toast.textContent = ''; toast.classList.remove('is-shown'); }
    clone.querySelectorAll('[contenteditable]').forEach((el) => {
      el.removeAttribute('contenteditable');
      el.removeAttribute('spellcheck');
      el.removeAttribute('data-edit-bound');
      el.classList.remove('is-selected');
    });
    const jsonEl = clone.querySelector('#games-data-json');
    if (jsonEl) {
      jsonEl.textContent = '\n' + jsonText + '\n  ';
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
    window.__DECK__.showToast('수정 데이터 반영 index.html 저장 완료', true);
  }

  async function publishToGitHub(resetToken = false) {
    let token = '';
    try {
      if (!resetToken) token = localStorage.getItem(TOKEN_KEY) || '';
    } catch {}
    if (!token) {
      const entered = window.prompt(
        'GitHub Fine-grained PAT 입력 (rrumo/11new · Contents Read & Write 권한 필요)\n※ 이 브라우저 localStorage에만 저장되고 저장소에는 절대 포함되지 않아.'
      );
      if (!entered || !entered.trim()) return;
      token = entered.trim();
      try { localStorage.setItem(TOKEN_KEY, token); } catch {}
    }

    const publishBtn = document.getElementById('edit-publish');
    if (publishBtn) publishBtn.disabled = true;
    window.__DECK__.showToast('GitHub Pages 반영 중...', true);

    try {
      const apiUrl = `https://api.github.com/repos/${GH_REPO}/contents/${GH_PATH}`;
      const headers = {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
      };
      const getRes = await fetch(apiUrl, { headers });
      if (getRes.status === 401 || getRes.status === 403) {
        try { localStorage.removeItem(TOKEN_KEY); } catch {}
        window.__DECK__.showToast('토큰 인증 실패 — 다시 클릭해 토큰을 입력해줘', true);
        return;
      }
      if (!getRes.ok) throw new Error(`GET 실패 (${getRes.status})`);
      const meta = await getRes.json();
      const remoteHtml = base64ToUtf8(meta.content);

      const re = /(<script id="games-data-json" type="application\/json">)([\s\S]*?)(<\/script>)/;
      const remoteMatch = re.exec(remoteHtml);
      if (!remoteMatch) throw new Error('원격 index.html에서 #games-data-json을 찾지 못했어');

      // Merge edited fields by slug onto the remote game list so deleted games are NEVER resurrected.
      const remoteData = JSON.parse(remoteMatch[2]);
      const localBySlug = new Map(store.getGames().map((g) => [g.slug, g]));
      const mergeFields = ['date', 'title', 'kind', 'source', 'platforms', 'shortTitle', 'oneLiner', 'price', 'korean', 'voice', 'noKorean', 'points', 'tags', 'customStyles'];
      if (Array.isArray(remoteData.games)) {
        remoteData.games = remoteData.games.map((rg) => {
          const lg = localBySlug.get(rg.slug);
          if (!lg) return rg;
          const next = Object.assign({}, rg);
          mergeFields.forEach((f) => {
            if (lg[f] !== undefined) next[f] = store.deepClone(lg[f]);
          });
          return next;
        });
      }
      remoteData.storageVersion = 'v-' + Date.now();
      const jsonText = JSON.stringify(remoteData, null, 2).replace(/<\//g, '<\\/');
      const updatedHtml = remoteHtml.replace(
        re,
        (_, open, _body, close) => `${open}\n${jsonText}\n  ${close}`
      );

      const putRes = await fetch(apiUrl, {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'content: 웹 인라인 편집 내용 반영',
          content: utf8ToBase64(updatedHtml),
          sha: meta.sha,
          branch: 'main',
        }),
      });
      if (putRes.status === 401 || putRes.status === 403) {
        try { localStorage.removeItem(TOKEN_KEY); } catch {}
        window.__DECK__.showToast('토큰 쓰기 권한 없음 — Contents Write 권한 확인 필요', true);
        return;
      }
      if (!putRes.ok) throw new Error(`PUT 실패 (${putRes.status})`);
      store.setState(remoteData);
      window.__DECK__.showToast('웹 영구 반영 완료 (1~2분 후 전체 기기 적용)', true);
    } catch (err) {
      console.error('GitHub publish error:', err);
      window.__DECK__.showToast(`웹 반영 실패: ${err.message}`, true);
    } finally {
      if (publishBtn) publishBtn.disabled = false;
    }
  }

  function toggle(force) {
    editing = typeof force === 'boolean' ? force : !editing;
    document.body.classList.toggle('is-editing', editing);
    window.__DECK__.rerenderCurrent();
    bindEditableNodes();
    if (!editing) selectElement(null);
    window.__DECK__.showToast(
      editing ? '인라인 편집 모드 (자동 저장 · Ctrl+S 파일 저장)' : '편집 종료 (이 브라우저에 자동 저장됨)',
      true
    );
  }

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
  document.getElementById('edit-publish')?.addEventListener('click', (e) => publishToGitHub(e.shiftKey));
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
    publishToGitHub,
  };
})();

