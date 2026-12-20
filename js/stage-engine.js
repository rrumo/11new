/* ============================================
   STAGE ENGINE — 62-step broadcast state machine
   Step 0: Intro | Steps 1..60: 20 games x (cover, trailer, info) | Step 61: Outro calendar
   ============================================ */
(function () {
  const PHASES = ['cover', 'trailer', 'info'];
  const store = window.BalguldanStore;
  const games = store.getGames();
  const totalSteps = games.length * 3 + 2; // 62

  const stageEl = document.getElementById('deck-stage');
  const wipeEl = document.getElementById('wipe-overlay');
  const introEl = document.getElementById('view-intro');
  const gameEl = document.getElementById('view-game');
  const outroEl = document.getElementById('view-outro');
  const videoEl = document.getElementById('shared-video');
  const videoFallbackEl = document.getElementById('video-fallback');
  const lowerThirdEl = document.getElementById('trailer-lower-third');
  const odometerEl = document.getElementById('header-odometer');
  const railEl = document.getElementById('timeline-rail');
  const overviewEl = document.getElementById('overview-modal');
  const overviewGridEl = document.getElementById('overview-grid');
  const outroGridEl = document.getElementById('outro-grid');
  const toastEl = document.getElementById('toast');

  const SVG_ICONS = {
    voice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>',
    sub: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="5" rx="2"/><path d="M7 15h4m4 0h2M7 11h2m4 0h4"/></svg>',
    nokorean: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>',
    vol: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
    mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
  };

  let curStep = 0;
  let curGameIdx = -1;
  let curPhase = 'cover';
  let loadedSlug = '';
  let ltTimer = null;
  let wipeTimer = null;
  let toastTimer = null;
  let isSeeking = false;

  /* ---- Responsive 1920x1080 fixed-stage scaling ---- */
  function fitStage() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scale = Math.min(vw / 1920, vh / 1080);
    const tx = Math.round((vw - 1920 * scale) / 2);
    const ty = Math.round((vh - 1080 * scale) / 2);
    stageEl.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
  }
  window.addEventListener('resize', fitStage);
  fitStage();

  /* ---- URL params & idle cursor ---- */
  const params = new URLSearchParams(window.location.search);
  if (params.get('obs') === '1') document.body.classList.add('obs-clean');
  if (params.get('rm') === '1') document.documentElement.classList.add('reduced-motion');
  if (params.get('chroma') === '1') document.body.classList.add('obs-chroma');
  if (params.get('fs') === '1') document.body.classList.add('stage-fullscreen');

  let idleTimer = null;
  function bumpCursor() {
    document.body.classList.remove('cursor-idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (!document.body.classList.contains('is-editing')) {
        document.body.classList.add('cursor-idle');
      }
    }, 1800);
  }
  window.addEventListener('mousemove', bumpCursor, { passive: true });
  bumpCursor();

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-shown');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-shown'), 2000);
  }

  /* ---- Helpers ---- */
  function platClass(p) {
    const u = p.toUpperCase();
    if (u.includes('PS5') || u.includes('PS4')) return 'plat-chip--ps';
    if (u.includes('NS2')) return 'plat-chip--ns2';
    if (u === 'NS') return 'plat-chip--ns';
    if (u.includes('PC')) return 'plat-chip--pc';
    if (u.includes('XSX') || u.includes('XBOX')) return 'plat-chip--xbox';
    return 'plat-chip--mobile';
  }

  function langInfo(game) {
    if (game.noKorean) return { cls: 'nokorean', icon: SVG_ICONS.nokorean, label: game.korean || '비한글화' };
    if (game.voice) return { cls: 'voice', icon: SVG_ICONS.voice, label: game.korean || '한국어 음성 지원' };
    return { cls: 'sub', icon: SVG_ICONS.sub, label: game.korean || '한국어 자막·UI' };
  }

  function tagToneClass(tag) {
    if (/한국어\s*음성|풀더빙/.test(tag)) return 'note-tag--voice';
    if (/비한글화|미지원/.test(tag)) return 'note-tag--nokorean';
    if (/키카드|주의|업그레이드 패스 없음|연기|미출시/.test(tag)) return 'note-tag--keycard';
    if (/무료|할인|데이원|체험판|한정판|얼리 액세스|OBT/.test(tag)) return 'note-tag--deal';
    if (/DL 온리|DL 코드|게임카드/.test(tag)) return 'note-tag--dl';
    return '';
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function stepToState(step) {
    const clamped = Math.max(0, Math.min(totalSteps - 1, step));
    if (clamped === 0) return { step: 0, mode: 'intro', gameIdx: -1, phase: 'cover' };
    if (clamped === totalSteps - 1) return { step: clamped, mode: 'outro', gameIdx: -1, phase: 'cover' };
    const zero = clamped - 1;
    return {
      step: clamped,
      mode: 'game',
      gameIdx: Math.floor(zero / 3),
      phase: PHASES[zero % 3],
    };
  }

  function setOdometer(text) {
    if (odometerEl.textContent === text) return;
    odometerEl.classList.remove('is-flipping');
    void odometerEl.offsetWidth;
    odometerEl.textContent = text;
    odometerEl.classList.add('is-flipping');
  }

  function applyTheme(palette) {
    const root = document.documentElement.style;
    root.setProperty('--game-primary', palette.primary || '#e60012');
    root.setProperty('--game-secondary', palette.secondary || '#ff6b6b');
    root.setProperty('--game-surface', palette.surface || '#12151f');
    root.setProperty('--game-glow', `${palette.primary || '#e60012'}52`);
    root.setProperty('--game-tint', `${palette.primary || '#e60012'}24`);
  }

  /* ---- Build static Intro mosaic, Timeline rail, Outro calendar & Overview ---- */
  function buildIntroMosaic() {
    const box = document.getElementById('intro-mosaic');
    const picks = ['stranger-than-heaven', 'metroid-ravenous', 'ananta', 'fate-extra-record'];
    box.innerHTML = picks
      .map((slug) => {
        const g = games.find((item) => item.slug === slug) || games[0];
        return `<div class="intro-mosaic-card"><img src="assets/posters/${g.slug}.webp" alt="${g.title}" loading="eager" /></div>`;
      })
      .join('');
  }

  function buildRail() {
    railEl.innerHTML = games
      .map(
        (g, idx) => `
      <button type="button" class="rail-item" data-game-idx="${idx}" style="--item-accent:${g.palette.primary}">
        <span class="rail-date">${g.date}</span>
        <span class="rail-title">${g.shortTitle || g.title}</span>
      </button>`
      )
      .join('');
    railEl.querySelectorAll('.rail-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.gameIdx, 10);
        goToStep(idx * 3 + 1);
      });
    });
  }

  function buildOutroCalendar() {
    outroGridEl.innerHTML = games
      .map((g, idx) => {
        const lCls = g.noKorean ? 'cal-lang--nokorean' : g.voice ? 'cal-lang--voice' : '';
        const lTxt = g.noKorean ? '비한글화' : g.voice ? '음성 지원' : '한글';
        return `
      <button type="button" class="cal-item" data-game-idx="${idx}" style="--item-accent:${g.palette.primary}">
        <div class="cal-top">
          <span class="cal-date">${g.date}</span>
          <span class="cal-lang ${lCls}">${lTxt}</span>
        </div>
        <div class="cal-name">${g.shortTitle || g.title}</div>
        <div class="cal-price">${g.price}</div>
      </button>`;
      })
      .join('');
    outroGridEl.querySelectorAll('.cal-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.gameIdx, 10);
        goToStep(idx * 3 + 1);
      });
    });
  }

  function buildOverview() {
    overviewGridEl.innerHTML = games
      .map(
        (g, idx) => `
      <button type="button" class="ov-card" data-game-idx="${idx}" style="--item-accent:${g.palette.primary}">
        <img src="assets/posters/${g.slug}.webp" alt="${g.title}" loading="lazy" />
        <div class="ov-card-body">
          <div class="cal-top">
            <span class="cal-date">${g.date}</span>
            <span class="cal-lang ${g.noKorean ? 'cal-lang--nokorean' : g.voice ? 'cal-lang--voice' : ''}">${g.noKorean ? '비한글화' : g.voice ? '음성' : '한글'}</span>
          </div>
          <div class="cal-name">${g.title}</div>
          <div class="cal-price">${g.price}</div>
        </div>
      </button>`
      )
      .join('');
    overviewGridEl.querySelectorAll('.ov-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.gameIdx, 10);
        toggleOverview(false);
        goToStep(idx * 3 + 1);
      });
    });
  }

  /* ---- Render game DOM ---- */
  function renderGameContent(idx) {
    const g = store.getGame(idx);
    if (!g) return;
    curGameIdx = idx;
    applyTheme(g.palette);

    const posterImg = document.getElementById('stage-poster-img');
    posterImg.src = `assets/posters/${g.slug}.webp`;
    posterImg.alt = g.title;

    document.getElementById('cover-date').textContent = g.date;
    document.getElementById('cover-title').textContent = g.title;
    document.getElementById('cover-oneliner').textContent = g.oneLiner;
    document.getElementById('info-oneliner-mini').textContent = g.oneLiner;

    const lInfo = langInfo(g);
    document.getElementById('cover-badges').innerHTML = `
      <span class="lang-badge lang-badge--${lInfo.cls}">${lInfo.icon}<span>${lInfo.label}</span></span>
    `;

    const platHtml = g.platforms
      .map((p) => `<span class="plat-chip ${platClass(p)}">${p}</span>`)
      .join('');
    document.getElementById('cover-platforms').innerHTML = platHtml;
    document.getElementById('info-platforms').innerHTML = platHtml;

    // Lower third
    document.getElementById('lt-date').textContent = g.date;
    document.getElementById('lt-title').textContent = g.title;
    document.getElementById('lt-sub').textContent = `${g.platforms.join(' · ')}  |  ${g.price}`;

    // Info sheet
    document.getElementById('info-date').textContent = `${g.date} (KST)`;
    document.getElementById('info-title').textContent = g.title;
    document.getElementById('info-price').textContent = g.price;

    const langValEl = document.getElementById('info-lang-value');
    langValEl.textContent = lInfo.label;
    langValEl.className = `spec-value spec-value--${lInfo.cls}`;

    document.getElementById('info-tags').innerHTML = (g.tags || [])
      .map((t, ti) => `<span class="note-tag ${tagToneClass(t)}" data-editable="tag:${ti}">${t}</span>`)
      .join('');

    document.getElementById('info-points').innerHTML = (g.points || [])
      .map((pt, pi) => `<li class="info-point-item" data-editable="point:${pi}">${pt}</li>`)
      .join('');

    document.getElementById('info-raw-line').textContent = g.rawLine || `${g.date} ${g.title} ${g.platforms.join(' | ')} ${g.price} (${g.notes})`;

    // Dock summary
    document.getElementById('dock-summary-title').textContent = `${g.date}  ${g.title}`;
    document.getElementById('dock-summary-meta').textContent = `${g.platforms.join(' | ')}  ·  ${g.price}  ·  ${lInfo.label}`;

    // YouTube fallback link
    const ytLink = document.getElementById('btn-yt-source');
    if (g.youtubeUrl) {
      ytLink.href = g.youtubeUrl;
      ytLink.style.display = 'inline-flex';
    } else {
      ytLink.style.display = 'none';
    }

    // Apply any inline-editor customStyles saved on the game
    document.querySelectorAll('[data-editable]').forEach((el) => {
      const key = el.dataset.editable;
      const st = (g.customStyles && g.customStyles[key]) || null;
      el.style.fontSize = st && st.fontSize ? st.fontSize : '';
      el.style.transform = st && st.transform ? st.transform : '';
    });

    // Rail active highlight
    railEl.querySelectorAll('.rail-item').forEach((btn, k) => {
      const on = k === idx;
      btn.classList.toggle('is-current', on);
      if (on) btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    });
    overviewGridEl.querySelectorAll('.ov-card').forEach((btn, k) => {
      btn.classList.toggle('is-current', k === idx);
    });

    // Load video lazily once per game
    if (loadedSlug !== g.slug) {
      loadedSlug = g.slug;
      videoFallbackEl.classList.remove('is-shown');
      videoEl.src = `assets/trailers/${g.slug}.mp4`;
      videoEl.load();
    }
  }

  /* ---- Video playback control per phase ---- */
  function syncVideoToPhase(mode, phase) {
    clearTimeout(ltTimer);
    lowerThirdEl.classList.remove('is-visible');
    stageEl.classList.remove('is-video-playing');

    if (mode !== 'game' || phase === 'cover') {
      videoEl.pause();
      if (mode !== 'game') {
        videoEl.removeAttribute('src');
        videoEl.load();
        loadedSlug = '';
      }
      document.getElementById('dock-video-bar').classList.remove('is-visible');
      document.getElementById('dock-center-summary').classList.remove('is-hidden');
      return;
    }

    if (phase === 'trailer') {
      videoEl.muted = false;
      videoEl.loop = false;
      videoEl.currentTime = 0;
      const p = videoEl.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          videoEl.muted = true;
          videoEl.play().catch(() => {});
          updateMuteBtn();
        });
      }
      stageEl.classList.add('is-video-playing');
      document.getElementById('dock-video-bar').classList.add('is-visible');
      document.getElementById('dock-center-summary').classList.add('is-hidden');
      // Nintendo Direct snap lower third auto show -> hide after 3.4s
      setTimeout(() => lowerThirdEl.classList.add('is-visible'), 180);
      ltTimer = setTimeout(() => {
        if (!videoEl.paused) lowerThirdEl.classList.remove('is-visible');
      }, 3600);
      updatePlayBtn();
      updateMuteBtn();
      return;
    }

    if (phase === 'info') {
      videoEl.muted = true;
      videoEl.loop = true;
      videoEl.play().catch(() => {});
      document.getElementById('dock-video-bar').classList.remove('is-visible');
      document.getElementById('dock-center-summary').classList.remove('is-hidden');
      updatePlayBtn();
      updateMuteBtn();
    }
  }

  function updatePlayBtn() {
    document.getElementById('btn-vid-play').innerHTML = videoEl.paused ? SVG_ICONS.play : SVG_ICONS.pause;
  }

  function updateMuteBtn() {
    document.getElementById('btn-vid-mute').innerHTML = videoEl.muted ? SVG_ICONS.mute : SVG_ICONS.vol;
  }

  videoEl.addEventListener('error', () => {
    if (curPhase === 'trailer') videoFallbackEl.classList.add('is-shown');
  });
  videoEl.addEventListener('timeupdate', () => {
    if (!isSeeking && Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
      document.getElementById('vid-seek').value = Math.round((videoEl.currentTime / videoEl.duration) * 1000);
      document.getElementById('vid-time').textContent = `${formatTime(videoEl.currentTime)} / ${formatTime(videoEl.duration)}`;
    }
  });
  videoEl.addEventListener('play', updatePlayBtn);
  videoEl.addEventListener('pause', () => {
    updatePlayBtn();
    if (curPhase === 'trailer') lowerThirdEl.classList.add('is-visible');
  });

  document.getElementById('btn-vid-play').addEventListener('click', () => {
    if (videoEl.paused) videoEl.play().catch(() => {});
    else videoEl.pause();
  });
  document.getElementById('btn-vid-mute').addEventListener('click', () => {
    videoEl.muted = !videoEl.muted;
    updateMuteBtn();
  });
  const seekEl = document.getElementById('vid-seek');
  seekEl.addEventListener('input', () => {
    isSeeking = true;
    if (Number.isFinite(videoEl.duration)) {
      videoEl.currentTime = (seekEl.value / 1000) * videoEl.duration;
    }
  });
  seekEl.addEventListener('change', () => {
    isSeeking = false;
  });

  /* ---- Wipe transition & view activation ---- */
  function commitStep(target, instant) {
    curStep = target.step;
    introEl.classList.toggle('active', target.mode === 'intro');
    gameEl.classList.toggle('active', target.mode === 'game');
    outroEl.classList.toggle('active', target.mode === 'outro');

    if (target.mode === 'intro') {
      curPhase = 'cover';
      curGameIdx = -1;
      applyTheme({ primary: '#e60012', secondary: '#ffde7d', surface: '#0e1118' });
      setOdometer('2027.01');
      syncVideoToPhase('intro', 'cover');
      document.getElementById('dock-summary-title').textContent = '게임발굴단 2027년 1월 신작 같이보기';
      document.getElementById('dock-summary-meta').textContent = '총 20종 라인업  ·  KST 출시일 순  ·  2026.12.28 라이브';
      railEl.querySelectorAll('.rail-item').forEach((b) => b.classList.remove('is-current'));
    } else if (target.mode === 'outro') {
      curPhase = 'cover';
      curGameIdx = -1;
      applyTheme({ primary: '#e60012', secondary: '#38bdf8', surface: '#0c0f16' });
      setOdometer('요약표');
      syncVideoToPhase('outro', 'cover');
      document.getElementById('dock-summary-title').textContent = '2027년 1월 전체 라인업 캘린더';
      document.getElementById('dock-summary-meta').textContent = '카드 클릭 시 해당 신작 커버로 즉시 이동';
      railEl.querySelectorAll('.rail-item').forEach((b) => b.classList.remove('is-current'));
    } else {
      curPhase = target.phase;
      renderGameContent(target.gameIdx);
      gameEl.setAttribute('data-phase', target.phase);
      setOdometer(store.getGame(target.gameIdx).date);
      syncVideoToPhase('game', target.phase);
    }

    document.querySelectorAll('.phase-tab').forEach((tab) => {
      tab.classList.toggle('is-active', target.mode === 'game' && tab.dataset.phase === target.phase);
    });

    if (history.replaceState) {
      history.replaceState(null, '', `#/${curStep + 1}`);
    }
    if (!instant && window.BalguldanEditor && window.BalguldanEditor.isEditing()) {
      window.BalguldanEditor.refreshBind();
    }
  }

  function runWipe(target, dirFwd) {
    const pal =
      target.mode === 'game' && store.getGame(target.gameIdx)
        ? store.getGame(target.gameIdx).palette
        : { primary: '#e60012', secondary: '#ffde7d', surface: '#0b0e14' };

    wipeEl.style.setProperty('--wipe-c1', pal.primary);
    wipeEl.style.setProperty('--wipe-c2', pal.secondary);
    wipeEl.style.setProperty('--wipe-c3', pal.surface);
    stageEl.classList.add('is-transitioning');
    wipeEl.classList.remove('is-running-fwd', 'is-running-bwd');
    void wipeEl.offsetWidth;
    wipeEl.classList.add(dirFwd ? 'is-running-fwd' : 'is-running-bwd');

    clearTimeout(wipeTimer);
    setTimeout(() => commitStep(target, false), 270);
    wipeTimer = setTimeout(() => {
      wipeEl.classList.remove('is-running-fwd', 'is-running-bwd');
      stageEl.classList.remove('is-transitioning');
    }, 680);
  }

  function goToStep(nextStep, opts) {
    const instant = opts && opts.instant;
    const prev = stepToState(curStep);
    const target = stepToState(nextStep);
    const sameGame = prev.mode === 'game' && target.mode === 'game' && prev.gameIdx === target.gameIdx;
    const dirFwd = target.step >= prev.step;

    if (instant || sameGame || document.documentElement.classList.contains('reduced-motion')) {
      commitStep(target, Boolean(instant));
    } else {
      runWipe(target, dirFwd);
    }
  }

  /* ---- Mode toggles ---- */
  function toggleFullscreenStage() {
    const on = document.body.classList.toggle('stage-fullscreen');
    document.getElementById('btn-fs').classList.toggle('is-active', on);
    showToast(on ? '풀스크린 단독 스테이지 모드' : 'OBS 캠·채팅 일체형 모드');
  }

  function toggleObsClean() {
    const on = document.body.classList.toggle('obs-clean');
    showToast(on ? 'OBS 클린 피드 (H 복귀)' : '컨트롤 UI 표시');
  }

  function toggleChroma() {
    const on = document.body.classList.toggle('obs-chroma');
    showToast(on ? '캠·채팅 크로마키 홀 활성' : '기본 다크 스튜디오 프레임');
  }

  function toggleOverview(force) {
    const open = typeof force === 'boolean' ? force : !overviewEl.classList.contains('is-open');
    overviewEl.classList.toggle('is-open', open);
    if (open) videoEl.pause();
  }

  /* ---- Wire buttons ---- */
  document.getElementById('btn-intro-start').addEventListener('click', () => goToStep(1));
  document.getElementById('btn-prev').addEventListener('click', () => goToStep(curStep - 1));
  document.getElementById('btn-next').addEventListener('click', () => goToStep(curStep + 1));
  document.getElementById('btn-fs').addEventListener('click', toggleFullscreenStage);
  document.getElementById('btn-overview').addEventListener('click', () => toggleOverview());
  document.getElementById('btn-overview-close').addEventListener('click', () => toggleOverview(false));
  document.getElementById('btn-obs').addEventListener('click', toggleObsClean);

  document.querySelectorAll('.phase-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const pIdx = PHASES.indexOf(tab.dataset.phase);
      if (pIdx === -1) return;
      const gIdx = curGameIdx >= 0 ? curGameIdx : 0;
      goToStep(gIdx * 3 + 1 + pIdx);
    });
  });

  /* ---- Keyboard shortcuts ---- */
  document.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    const tag = (e.target && e.target.tagName) || '';
    const editingText = e.target && (e.target.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA');

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      if (window.BalguldanEditor) {
        e.preventDefault();
        window.BalguldanEditor.exportCleanHtml();
      }
      return;
    }
    if (e.key === 'Escape') {
      if (overviewEl.classList.contains('is-open')) toggleOverview(false);
      return;
    }
    if (editingText) return;

    const k = e.key.toLowerCase();
    if (k === 'arrowright' || k === ' ' || k === 'pagedown') {
      e.preventDefault();
      goToStep(curStep + 1);
    } else if (k === 'arrowleft' || k === 'pageup') {
      e.preventDefault();
      goToStep(curStep - 1);
    } else if (k === 'k') {
      if (videoEl.paused) videoEl.play().catch(() => {});
      else videoEl.pause();
    } else if (k === 'j') {
      videoEl.currentTime = Math.max(0, videoEl.currentTime - 5);
    } else if (k === 'l') {
      if (Number.isFinite(videoEl.duration)) {
        videoEl.currentTime = Math.min(videoEl.duration, videoEl.currentTime + 5);
      }
    } else if (k === 'm') {
      videoEl.muted = !videoEl.muted;
      updateMuteBtn();
    } else if (k === 'b') {
      toggleFullscreenStage();
    } else if (k === 'h') {
      toggleObsClean();
    } else if (k === 'c') {
      toggleChroma();
    } else if (k === 'o') {
      toggleOverview();
    } else if (k === 'e') {
      if (window.BalguldanEditor) window.BalguldanEditor.toggle();
    } else if (k === 'f') {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
      else document.exitFullscreen().catch(() => {});
    } else if (k === 'home') {
      goToStep(0);
    } else if (k === 'end') {
      goToStep(totalSteps - 1);
    }
  });

  /* ---- Public API for Inline Editor & QA audit ---- */
  window.__DECK__ = {
    goTo: (step) => goToStep(step, { instant: true }),
    goToGame: (gameIdx, phase = 'cover') => {
      const pIdx = Math.max(0, PHASES.indexOf(phase));
      goToStep(gameIdx * 3 + 1 + pIdx, { instant: true });
    },
    getCurrentStep: () => curStep,
    getCurrentGameIndex: () => curGameIdx,
    getCurrentPhase: () => curPhase,
    totalSteps,
    rerenderCurrent: () => {
      if (curGameIdx >= 0) renderGameContent(curGameIdx);
      buildRail();
      buildOutroCalendar();
      buildOverview();
    },
    showToast,
  };

  /* ---- Boot ---- */
  buildIntroMosaic();
  buildRail();
  buildOutroCalendar();
  buildOverview();

  const hashMatch = /^#\/(\d+)$/.exec(window.location.hash);
  const startStep = hashMatch ? Math.max(0, Math.min(totalSteps - 1, parseInt(hashMatch[1], 10) - 1)) : 0;
  commitStep(stepToState(startStep), true);
})();
