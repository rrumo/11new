/* ============================================
   GAMES DATA STORE — parses embedded #games-data-json
   and syncs inline edits with localStorage ("balguldan_202701_live").
   ============================================ */
(function () {
  const STORAGE_KEY = 'balguldan_202701_live';

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadBaseData() {
    const el = document.getElementById('games-data-json');
    if (!el) return { meta: {}, games: [] };
    try {
      return JSON.parse(el.textContent);
    } catch (err) {
      console.error('Failed to parse #games-data-json:', err);
      return { meta: {}, games: [] };
    }
  }

  const baseData = loadBaseData();
  let state = deepClone(baseData);

  function mergeSaved() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || saved.storageVersion !== baseData.storageVersion) return;
      if (Array.isArray(saved.games) && saved.games.length === baseData.games.length && saved.games.every((g,i)=>g?.slug===baseData.games[i].slug)) {
        state = saved;
      }
    } catch (err) {
      console.warn('Ignoring corrupted localStorage data:', err);
    }
  }

  mergeSaved();

  // On hosted URLs (GitHub Pages max-age=600), silently verify latest storageVersion once on load
  // so opening https://balguldan.me/11new without ?v= never stays stuck on a stale browser cache.
  if (location.protocol.startsWith('http') && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    fetch(location.pathname, { cache: 'no-store' })
      .then((r) => (r.ok ? r.text() : ''))
      .then((html) => {
        const m = /"storageVersion"\s*:\s*"([^"]+)"/.exec(html);
        const remoteVer = m && m[1];
        if (!remoteVer || remoteVer === baseData.storageVersion) return;
        const guardKey = 'balguldan_11new_reloaded';
        if (sessionStorage.getItem(guardKey) === remoteVer) return;
        sessionStorage.setItem(guardKey, remoteVer);
        location.reload();
      })
      .catch(() => {});
  }

  function save() {
    try {
      state.storageVersion = baseData.storageVersion || 'v1';
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('localStorage save failed:', err);
    }
  }

  function reset() {
    state = deepClone(baseData);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
    return state;
  }

  function exportJsonString(overrideVersion) {
    const clean = deepClone(state);
    if (overrideVersion) clean.storageVersion = overrideVersion;
    return JSON.stringify(clean, null, 2).replace(/<\//g, '<\\/');
  }

  window.BalguldanStore = {
    STORAGE_KEY,
    getMeta: () => state.meta || {},
    getGames: () => state.games || [],
    getGame: (idx) => (state.games && state.games[idx]) || null,
    getState: () => state,
    setState: (next) => {
      state = deepClone(next);
      save();
    },
    save,
    reset,
    exportJsonString,
    deepClone,
  };
})();
