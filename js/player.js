(() => {
  'use strict';
  const frame = document.getElementById('shared-video-box');
  const video = document.getElementById('shared-video');
  const game = document.getElementById('view-game');
  const deck = window.__DECK__;
  if (!frame || !video || !deck) return;
  document.getElementById('deck-player')?.remove();

  const panel = document.createElement('div');
  panel.id = 'deck-player';
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', '영상 재생 제어');
  panel.innerHTML = `
    <button type="button" class="play-toggle">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path class="play-icon" d="M6 3.6v16.8L20 12Z"/>
        <path class="pause-icon" d="M5 4h5v16H5zm9 0h5v16h-5z"/>
      </svg>
    </button>
    <div class="seek-bar" role="slider" tabindex="0" aria-label="영상 탐색" aria-valuemin="0">
      <div class="seek-track"><div class="seek-progress"></div></div>
    </div>
    <span class="player-clock"></span>
    <button type="button" class="mute-toggle">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M2 8h4l6-5v18l-6-5H2z"/>
        <g stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round">
          <path class="sound-icon" d="M15.5 8a5.7 5.7 0 0 1 0 8M18.5 5a10 10 0 0 1 0 14"/>
          <path class="mute-icon" d="m16 9 6 6m0-6-6 6"/>
        </g>
      </svg>
    </button>`;
  frame.append(panel);
  const bar = panel.querySelector('.seek-bar');
  const clock = panel.querySelector('.player-clock');
  const play = panel.querySelector('.play-toggle');
  const sound = panel.querySelector('.mute-toggle');
  let drag = null, timeout;
  const active = () => !game.hidden && game.dataset.phase !== 'cover' &&
    !document.body.classList.contains('is-editing');
  const duration = () => Number.isFinite(video.duration) ? video.duration : 0;
  const time = n => Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0');
  function refresh() {
    const end = duration();
    const pos = Math.min(video.currentTime || 0, end);
    bar.style.setProperty('--elapsed', (end ? 100 * pos / end : 0) + '%');
    bar.setAttribute('aria-valuemax', Math.ceil(end));
    bar.setAttribute('aria-valuenow', Math.floor(pos));
    bar.setAttribute('aria-valuetext', time(pos) + ' / ' + time(end));
    clock.textContent = time(pos) + ' / ' + time(end);
    play.setAttribute('aria-label', video.paused ? '재생' : '일시정지');
    sound.setAttribute('aria-label', video.muted ? '음소거 해제' : '음소거');
    panel.classList.toggle('paused', video.paused);
    panel.classList.toggle('muted', video.muted);
  }
  function hide() {
    if (!drag) panel.classList.remove('shown');
  }
  function reveal() {
    if (!active()) return;
    clearTimeout(timeout);
    panel.classList.add('shown');
    timeout = setTimeout(hide, 2600);
  }
  function approach(e) {
    const rect = frame.getBoundingClientRect();
    if (drag || rect.bottom - e.clientY <= panel.getBoundingClientRect().height * 1.3) reveal();
    else hide();
  }
  frame.addEventListener('pointermove', approach);
  frame.addEventListener('pointerdown', approach);
  frame.addEventListener('pointerleave', hide);
  panel.addEventListener('focusin', reveal);
  panel.addEventListener('click', e => {
    e.stopPropagation();
    if (!active()) return;
    reveal();
    if (play.contains(e.target)) deck.pauseOrPlay();
    if (sound.contains(e.target)) deck.toggleMute();
    if (e.detail) e.target.closest('button')?.blur();
  });
  panel.addEventListener('dblclick', e => e.stopPropagation());
  panel.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.target.blur();
      hide();
    }
  });
  function seek(seconds) {
    if (!active() || !duration()) return;
    video.dataset.manualSeek = '1';
    video.currentTime = Math.max(0, Math.min(seconds, duration() - 0.1));
    refresh();
    reveal();
  }
  bar.addEventListener('keydown', e => {
    const step = e.shiftKey ? 10 : 5;
    const moves = {ArrowLeft: -step, ArrowRight: step, ArrowUp: step, ArrowDown: -step};
    if (e.key in moves) seek(video.currentTime + moves[e.key]);
    else if (e.key === 'Home') seek(0);
    else if (e.key === 'End') seek(duration());
    else if (e.key === ' ' || e.key === 'Enter') deck.pauseOrPlay();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  function scrub(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const rect = bar.getBoundingClientRect();
    if (rect.width) seek(duration() * (e.clientX - rect.left) / rect.width);
  }
  bar.addEventListener('pointerdown', e => {
    if (drag || e.button !== 0 || !active() || !duration()) return;
    e.preventDefault();
    if (document.activeElement === bar) bar.blur();
    bar.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId, resume:!video.paused, step:deck.getCurrentStep()};
    video.dataset.scrubbing = '1';
    video.pause();
    scrub(e);
  });
  bar.addEventListener('pointermove', scrub);
  function finish(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    if (e?.type === 'pointerup') scrub(e);
    const {resume, id, step} = drag;
    drag = null;
    delete video.dataset.scrubbing;
    if (bar.hasPointerCapture(id)) bar.releasePointerCapture(id);
    if (e && active() && step === deck.getCurrentStep()) {
      if (resume && video.paused) deck.pauseOrPlay();
      reveal();
    } else hide();
  }
  for (const event of ['pointerup','pointercancel','lostpointercapture']) bar.addEventListener(event, finish);
  for (const event of ['loadedmetadata','durationchange','timeupdate','play','pause','volumechange','emptied','seeked']) {
    video.addEventListener(event, refresh);
  }
  const reset = new MutationObserver(() => {
    finish();
    if (panel.contains(document.activeElement)) document.activeElement.blur();
    hide();
  });
  reset.observe(game, {attributes:true, attributeFilter:['hidden','data-phase']});
  reset.observe(document.body, {attributes:true, attributeFilter:['class']});
  refresh();
})();
