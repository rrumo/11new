(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const store = window.BalguldanStore;
  const phases = ['cover', 'trailer', 'info'];
  const totalSteps = 2 + store.getGames().length * phases.length;
  const last = totalSteps - 1;
  const stage = $('deck-stage');
  const slides = [$('view-intro'), $('view-game'), $('view-outro')];
  const game = $('view-game');
  const poster = $('stage-poster-img');
  const video = $('shared-video');
  const fallback = $('video-fallback');
  const wipe = $('wipe-overlay');
  const calendar = $('outro-grid');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const quiet = new URLSearchParams(location.search).get('rm') === '1';
  document.documentElement.classList.toggle('reduced-motion', quiet);

  let step = 0, pending = 0, index = -1, phase = 'cover', returnStep = 0;
  let loaded = '', muted = false, playRequest = 0, wipeCommitTimer, wipeCleanTimer, toastTimer;
  const editing = () => window.BalguldanEditor?.isEditing() || false;
  const clamp = n => Math.min(last, Math.max(0, Math.trunc(Number(n)) || 0));
  const gameAt = n => n === 0 || n === last ? -1 : Math.floor((n - 1) / phases.length);
  const stepAt = (i, name) => 1 + phases.length * i + Math.max(0, phases.indexOf(name));
  const path = (g, type) => type === 'video' ? 'assets/trailers/' + g.slug + '.mp4' :
    'assets/posters/' + g.slug + '.webp';
  const readHash = () => clamp(Number(/^#\/(\d+)$/.exec(location.hash)?.[1]) - 1);

  function resize() {
    stage.style.setProperty('--zoom', Math.min(innerWidth / 1920, innerHeight / 1080));
  }
  resize();
  addEventListener('resize', resize);
  document.addEventListener('fullscreenchange', () => { resize(); requestAnimationFrame(resize); });

  function showToast(message, force = false) {
    if (!editing() && !force) return;
    $('toast').textContent = message;
    $('toast').classList.add('is-shown');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toast').classList.remove('is-shown'), 1800);
  }

  function dateLabel(date) {
    return date.replace(/^(\d{1,2})\/(\d{1,2})$/, (_, m, d) => Number(m) + '월 ' + Number(d) + '일');
  }

  // Match different title lengths without truncating proper names.
  function fitLine(el, minimum) {
    if (!el.clientWidth) return;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (el.scrollWidth > el.clientWidth + 1) {
      const ratio = el.clientWidth / el.scrollWidth;
      el.style.fontSize = Math.max(minimum, Math.floor(size * ratio - 1)) + 'px';
    }
  }

  function renderSchedule() {
    calendar.style.setProperty('--rows',Math.ceil(store.getGames().length/2));
    const entries = store.getGames().map((g, i) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'entry';
      item.style.setProperty('--i', i);
      const date = document.createElement('time');
      const first = i === 0 || i === Math.ceil(store.getGames().length/2) || store.getGame(i-1).date !== g.date;
      item.setAttribute('aria-label',dateLabel(g.date)+' '+g.title);
      date.textContent = first ? g.date.replace('/', '.') : '';
      item.classList.toggle('new-day',first);
      const art = new Image();
      art.alt = '';
      art.src = path(g);
      const title = document.createElement('span');
      title.textContent = g.title + (['공개 베타','앞서 해보기','PS5판'].includes(g.kind) ? ' · '+g.kind : '');
      item.append(date, art, title);
      item.onclick = () => go(stepAt(i, 'cover'));
      return item;
    });
    calendar.replaceChildren(...entries);
    calendar.querySelectorAll('span').forEach(el => fitLine(el, 26));
  }

  // Each cover uses its official main poster (assets/posters/<slug>.webp) full-bleed.
  const shots = {
    'vindictus-defying-fate':     { volume: 0.6457, y: 35, cue: 32.65 },
    'ember-and-blade':            { volume: 0.6310, y: 18, cue: 20.64 },
    'brokenlore-ascend':          { volume: 0.4074, y: 50, cue: 8.19 },
    'danganronpa-2x2':            { volume: 0.6607, y: 22, cue: 10.53 },
    'terranigma':                 { volume: 1.0000, y: 45, cue: 26.72 },
    'ananta':                     { volume: 0.8414, y: 45, cue: 31.5 },
    'stranger-than-heaven':       { volume: 1.0000, y: 25, cue: 50.48 },
    'panzer-dragoon-zwei-remake': { volume: 0.4786, y: 45, cue: 28.9 },
    'forza-horizon-6':            { volume: 0.6531, y: 50, cue: 12.2 },
    'sf6-tifa-dlc':               { volume: 0.7161, y: 28, cue: 62.36 },
    'until-dawn-2':               { volume: 0.7413, y: 30, cue: 56.4 },
    'fate-extra-record':          { volume: 0.7328, y: 0,  cue: 14.85 },
    'metroid-ravenous':           { volume: 0.8810, y: 35, cue: 56.41 },
    'caladrius2-dark-element':    { volume: 0.4786, y: 12, cue: 22.88 },
    'taito-milestones-5':         { volume: 1.0000, y: 50, cue: 26.72 },
    'tropico-7':                  { volume: 0.4315, y: 28, cue: 12.2 },
    'warhammer-40k-dark-heresy':  { volume: 0.6310, y: 26, cue: 23.62 },
  };

  function renderList(id, kind, items) {
    $(id).replaceChildren(...items.map((text, i) => {
      const li = document.createElement('li');
      li.dataset.editable = kind + ':' + i;
      li.textContent = text;
      return li;
    }));
  }

  function applyGamePalette(g) {
    const pal = g?.palette || {};
    game.style.setProperty('--g-primary', pal.primary || '#141518');
    game.style.setProperty('--g-secondary', pal.secondary || '#3a3d46');
    game.style.setProperty('--g-surface', pal.surface || '#111215');
  }

  function renderGame(g) {
    applyGamePalette(g);
    const shot = shots[g.slug] || {};
    const src = path(g);
    if (poster.getAttribute('src') !== src) poster.src = src;
    poster.style.setProperty('--focus', (shot.y ?? 50) + '%');
    poster.style.setProperty('--art-scale', shot.scale ?? 1);
    game.classList.toggle('logo-art', ['danganronpa-2x2','taito-milestones-5'].includes(g.slug));
    game.style.setProperty('--backdrop', 'url(' + JSON.stringify(new URL(src,document.baseURI).href) + ')');
    $('kind').textContent = g.kind;
    $('cover-date').textContent = editing() ? g.date : dateLabel(g.date);
    $('cover-title').textContent = g.title;
    $('cover-oneliner').textContent = g.oneLiner;
    $('info-platforms').textContent = g.platforms.map(p => ({
      NS2: 'Nintendo Switch 2', NS: 'Nintendo Switch', 'XSX|S': 'Xbox Series X|S',
    })[p] || p).join('   ·   ');
    $('info-price').textContent = g.price;
    $('info-lang-value').textContent = editing()
      ? g.korean
      : (g.korean === '비한글화' ? '미지원' : g.korean.replace(/^한국어\s*/, ''));
    renderList('info-points', 'point', g.points);
    renderList('info-tags', 'tag', g.tags);

    game.querySelectorAll('[data-editable]').forEach(el => {
      const style = g.customStyles?.[el.dataset.editable];
      el.style.fontSize = style?.fontSize || '';
      el.style.transform = style?.transform || '';
    });
    if (phase === 'trailer') return;
    fitLine($('info-platforms'), 26);
    fitLine($('info-price'), 42);
    fitLine($('cover-title'), 48);
    fitLine($('cover-oneliner'), 28);
    if (phase === 'info') {
      const tags = $('info-tags');
      tags.style.fontSize = '';
      while (tags.offsetHeight > 85 && parseFloat(getComputedStyle(tags).fontSize) > 25) {
        tags.style.fontSize = parseFloat(getComputedStyle(tags).fontSize) - 1 + 'px';
      }
    }
  }

  async function play() {
    const request = ++playRequest;
    try {
      await video.play();
    } catch (err) {
      if (request !== playRequest || err.name === 'AbortError') return;
      if (err.name === 'NotAllowedError' && !video.muted) {
        video.muted = true;
        return play();
      }
      fallback.hidden = false;
    }
  }

  let previewStart = 0, localFile = '', loader;
  // Python's local http.server cannot seek via HTTP byte ranges.
  // Buffer only the current local clip. File and hosted URLs stream natively.
  const localServer = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

  function releaseClip() {
    loader?.abort();
    loader = null;
    video.pause();
    video.removeAttribute('src');
    video.removeAttribute('poster');
    video.load();
    if (localFile) URL.revokeObjectURL(localFile);
    localFile = loaded = '';
  }

  async function syncMedia(g) {
    const request = ++playRequest;
    if (!g) {
      if (loaded) releaseClip();
      return;
    }
    if (loaded !== g.slug) {
      if (loaded) releaseClip();
      loaded = g.slug;
      fallback.hidden = true;
      fallback.href = g.youtubeUrl;
      video.poster = path(g);
      const src = path(g, 'video');
      if (localServer) {
        const job = loader = new AbortController();
        job.ready = fetch(src, { signal: job.signal }).then(response => {
          if (!response.ok) throw new Error(response.statusText);
          return response.blob();
        }).then(blob => {
          if (!job.signal.aborted) video.src = localFile = URL.createObjectURL(blob);
        }).catch(() => {
          if (!job.signal.aborted) video.src = src;
        });
      } else video.src = src;
    }
    if (phase === 'cover') {
      video.pause();
      return;
    }
    if (loader) await loader.ready;
    if (playRequest !== request) return;
    video.volume = shots[g.slug]?.volume ?? 1;
    video.muted = phase === 'info' || muted;
    video.loop = phase === 'info';
    previewStart = shots[g.slug]?.cue ?? 0;
    video.currentTime = phase === 'trailer' ? 0 : previewStart;
    play();
  }
  video.addEventListener('timeupdate', () => {
    if (phase !== 'info' || !video.duration || video.seeking) return;
    const cut = Math.min(previewStart + 18, video.duration - 1.5);
    if (cut > previewStart && video.currentTime >= cut) video.currentTime = previewStart;
  });
  video.addEventListener('error', () => {
    if (loaded && video.error) fallback.hidden = false;
  });
  video.addEventListener('playing', () => { fallback.hidden = true; });
  video.addEventListener('ended', () => {
    if (phase === 'trailer' && pending === step && video.ended) go(step + 1);
  });

  function render() {
    if (step === last) renderSchedule();
    else if (index >= 0) renderGame(store.getGame(index));
    if (editing()) window.BalguldanEditor.refreshBind();
  }

  function retriggerAnim(el, cls) {
    el.classList.remove('anim-cover', 'anim-info');
    if (!cls || quiet) return;
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function commit(n, shouldAnimate = false) {
    if (n === last && step !== last) returnStep = step;
    step = n;
    index = gameAt(n);
    phase = index < 0 ? 'cover' : phases[(n - 1) % phases.length];
    const active = n === 0 ? slides[0] : n === last ? slides[2] : game;
    slides.forEach(el => {
      el.hidden = el !== active;
      el.classList.toggle('active', el === active);
    });
    game.dataset.phase = phase;
    render();
    if (shouldAnimate && active === game) {
      retriggerAnim(game, phase === 'cover' ? 'anim-cover' : phase === 'info' ? 'anim-info' : '');
    } else {
      game.classList.remove('anim-cover', 'anim-info');
    }
    syncMedia(index < 0 ? null : store.getGame(index));
    const hash = '#/' + (n + 1);
    if (location.hash !== hash) history.replaceState(null, '', hash);
  }

  function go(n, instant = false) {
    const target = clamp(n);
    if (target === pending && !instant) return;
    pending = target;
    clearTimeout(wipeCommitTimer);
    clearTimeout(wipeCleanTimer);
    wipe.classList.remove('is-running-fwd', 'is-running-bwd');
    if (target === step) return;
    const sameGame = index >= 0 && gameAt(target) === index;
    const animate = !instant && !quiet && !reduced.matches;
    const box = $('shared-video-box');
    box.getAnimations().forEach(a => a.cancel());

    if (!animate) {
      commit(target, false);
      return;
    }

    if (sameGame) {
      const prevPhase = phase;
      const nextPhase = phases[(target - 1) % phases.length];
      const dock = prevPhase === 'trailer' && nextPhase === 'info';
      const expand = prevPhase === 'info' && nextPhase === 'trailer';
      const oldX=box.offsetLeft,oldY=box.offsetTop,oldW=box.offsetWidth;
      commit(target, true);
      if (dock) {
        box.animate([
          { transform: 'translate(-' + box.offsetLeft + 'px,-' + box.offsetTop +
              'px) scale(' + stage.offsetWidth / box.offsetWidth + ')', transformOrigin: '0 0', zIndex: 2 },
          { transform: 'none', transformOrigin: '0 0', zIndex: 2 },
        ], { duration: 480, easing: 'cubic-bezier(.22, 1, .36, 1)' });
      } else if (expand) {
        box.animate([
          { transform: 'translate('+oldX+'px,'+oldY+'px) scale(' + (oldW / stage.offsetWidth) + ')', transformOrigin: '0 0', zIndex: 2 },
          { transform: 'none', transformOrigin: '0 0', zIndex: 2 },
        ], { duration: 440, easing: 'cubic-bezier(.22, 1, .36, 1)' });
      }
      return;
    }

    const targetGameIdx = gameAt(target);
    const targetGame = targetGameIdx >= 0 ? store.getGame(targetGameIdx) : null;
    if (targetGame?.palette) {
      wipe.style.setProperty('--wipe-c1', targetGame.palette.primary);
      wipe.style.setProperty('--wipe-c2', targetGame.palette.secondary);
      wipe.style.setProperty('--wipe-c3', targetGame.palette.surface);
    } else {
      wipe.style.setProperty('--wipe-c1', '#ffffff');
      wipe.style.setProperty('--wipe-c2', '#111215');
      wipe.style.setProperty('--wipe-c3', '#1f2127');
    }
    const direction = target > step ? 1 : -1;
    void wipe.offsetWidth;
    wipe.classList.add(direction > 0 ? 'is-running-fwd' : 'is-running-bwd');
    wipeCommitTimer = setTimeout(() => {
      if (target !== pending) return;
      commit(target, true);
    }, 260);
    wipeCleanTimer = setTimeout(() => {
      wipe.classList.remove('is-running-fwd', 'is-running-bwd');
    }, 680);
  }

  function pauseOrPlay() {
    if (video.paused) play();
    else { ++playRequest; video.pause(); }
  }

  stage.addEventListener('click', e => {
    if (editing() || e.target.closest('a,button') || step === last) return;
    if (phase === 'trailer') pauseOrPlay();
    else go(pending + 1);
  });

  document.addEventListener('keydown', e => {
    if (e.isComposing || e.altKey) return;
    const key = e.code || e.key;
    if (e.ctrlKey || e.metaKey) {
      if (key === 'KeyS' && window.BalguldanEditor) {
        e.preventDefault();
        window.BalguldanEditor.exportCleanHtml();
      }
      return;
    }
    if (key === 'Escape' && editing()) return window.BalguldanEditor.toggle(false);
    if (e.target?.isContentEditable || e.target?.matches?.('input,textarea')) return;
    if (e.target?.closest?.('a,button') && ['Enter', 'Space'].includes(key)) return;
    if (e.repeat && !['KeyJ', 'KeyL'].includes(key)) return;
    const playable = index >= 0 && phase !== 'cover';
    switch (key) {
      case 'ArrowRight': case 'PageDown': case 'Space': go(pending + 1); break;
      case 'ArrowLeft': case 'PageUp': go(pending - 1); break;
      case 'Home': go(0); break;
      case 'End': go(last); break;
      case 'BracketRight': go(stepAt(Math.min(store.getGames().length-1,index+1),'cover')); break;
      case 'BracketLeft': go(stepAt(step===last?store.getGames().length-1:Math.max(0,index-1),'cover')); break;
      case 'KeyO': go(step === last ? returnStep : last); break;
      case 'Escape': if (step === last) go(returnStep); break;
      case 'KeyK': if (playable) pauseOrPlay(); break;
      case 'KeyJ': case 'KeyL':
        if (playable && Number.isFinite(video.duration)) {
          video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + (key === 'KeyJ' ? -5 : 5)));
        }
        break;
      case 'KeyM':
        if (playable) {
          video.muted = !video.muted;
          if (phase === 'trailer') muted = video.muted;
        }
        break;
      case 'KeyE':
        if (index >= 0 && phase !== 'trailer') window.BalguldanEditor.toggle();
        else showToast('게임 표지 또는 정보 화면에서 E를 눌러 편집할 수 있어', true);
        break;
      case 'KeyB': case 'KeyF': case 'F11':
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else document.documentElement.requestFullscreen?.().catch(() => {});
        break;
      default: return;
    }
    e.preventDefault();
  });

  window.__DECK__ = {
    goTo: n => go(n, true),
    goToGame: (i, name = 'cover') => go(stepAt(i, name), true),
    getCurrentStep: () => step, getCurrentGameIndex: () => index,
    getCurrentPhase: () => phase, totalSteps, rerenderCurrent: render, showToast,
  };
  pending = readHash();
  commit(pending);
  addEventListener('hashchange', () => go(readHash(), true));
  Promise.allSettled([document.fonts.load('600 36px "Seoul On Air"'),document.fonts.load('900 82px "Seoul On Air"'),
    document.fonts.load('900 80px "Paperlogy Show"'),
    document.fonts.ready]).then(() => { if (!editing()) render(); }).catch(() => {});
})();



