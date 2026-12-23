/* РУСт 0.2 «Байкал» — «Гонять ящеров»: полевая забава.
   Canvas 2D, без библиотек. Богатырь гоняет ящеров по берегу Байкала:
   WASD/стрелки или мышь/палец — бег, Пробел/«Ухват» — рывок.
   Счёт, серия, золотой ящер, рекорд в localStorage (rust-rus:lizards-game:v1).
   Звуки: гойда, свист ухвата, писк ящера, «Слава Роду!» — assets/audio/*.mp3 + синтез. */
(function () {
  'use strict';
  var canvas = document.getElementById('lizardGame');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var W = 960, H = 540;
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  function $(id) { return document.getElementById(id); }
  var hudScore = $('gameScore'), hudTime = $('gameTime'), hudStreak = $('gameStreak'), hudBest = $('gameBest');
  var timeBar = $('gameTimeBar'), timeWrap = $('gameTimeWrap');
  var overlay = $('gameOverlay'), overlayTitle = $('gameOverlayTitle'), overlayText = $('gameOverlayText');
  var overlayScore = $('gameOverlayScore'), playBtn = $('gamePlayBtn'), againBtn = $('gameAgainBtn');
  var statusEl = $('gameStatus'), soundBtn = $('soundToggle'), dashBtn = $('dashBtn');

  var KEY_BEST = 'rust-rus:lizards-game:v1';
  var KEY_SITE_LIZARDS = 'rust-rus:lizards:v1';
  var GAME_TIME = 45;

  function storeGet(k, d) {
    try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
  }
  function storeSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  var best = Number(storeGet(KEY_BEST, 0)) || 0;
  if (hudBest) hudBest.textContent = String(best);

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
  function seeded(seed) {
    return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  }
  var rnd = seeded(20261223);

  /* ============================================================
     ЗВУК: файлы + синтез (включается кнопкой «Звук»)
     ============================================================ */
  var soundOn = false, ac = null, sfxGain = null, music = null;
  var AUDIO = {
    goyda: 'assets/audio/goyda.mp3',
    sword: 'assets/audio/sword-whoosh.mp3',
    lizard: 'assets/audio/lizard-squeak.mp3',
    slava: 'assets/audio/slava-rodu.mp3',
    raid: 'assets/audio/lizard-raid.mp3',
    music: 'assets/audio/slavic-bg.mp3'
  };

  function ensureAudio() {
    if (ac) { if (ac.state === 'suspended' && ac.resume) ac.resume(); return ac; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
    sfxGain = ac.createGain();
    sfxGain.gain.value = 0.5;
    sfxGain.connect(ac.destination);
    return ac;
  }
  function playClip(key, vol, rate) {
    if (!soundOn) return;
    var src = AUDIO[key];
    if (!src) return;
    try {
      var a = new Audio(src);
      a.volume = vol == null ? 0.5 : vol;
      a.playbackRate = rate || 1;
      var p = a.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }
  function tone(f0, f1, dur, type, peak, delay) {
    if (!soundOn) return;
    if (!ensureAudio()) return;
    var t = ac.currentTime + (delay || 0);
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak || 0.2), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(sfxGain || ac.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, freq, peak, delay) {
    if (!soundOn) return;
    if (!ensureAudio()) return;
    var sr = ac.sampleRate, len = Math.max(1, Math.floor(sr * dur));
    var buf = ac.createBuffer(1, len, sr), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var t = ac.currentTime + (delay || 0);
    var s = ac.createBufferSource(); s.buffer = buf;
    var f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 900; f.Q.value = 0.8;
    var g = ac.createGain(); g.gain.value = peak || 0.2;
    s.connect(f); f.connect(g); g.connect(sfxGain || ac.destination);
    s.start(t);
  }
  function chime(freqs, peak, dur, delay) {
    if (!soundOn) return;
    for (var i = 0; i < freqs.length; i++) {
      tone(freqs[i], freqs[i], dur || 0.9, i % 2 ? 'triangle' : 'sine', (peak || 0.2) / (i + 1), (delay || 0) + i * 0.015);
    }
  }
  function startMusic() {
    if (!soundOn) return;
    ensureAudio();
    if (!music) {
      try { music = new Audio(AUDIO.music); music.loop = true; music.volume = 0.11; } catch (e) { music = null; return; }
    }
    try { var p = music.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
  function stopMusic() { if (music) { try { music.pause(); } catch (e) {} } }

  var lastGoydaAt = 0;
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function soundStart() {
    playClip('raid', 0.34);
    chime([146.83, 196, 293.66], 0.18, 1.2, 0);
  }
  function soundCatch(golden) {
    if (!soundOn) return;
    var now = nowMs();
    if (now - lastGoydaAt > 165) {
      lastGoydaAt = now;
      playClip('goyda', golden ? 0.62 : 0.5, 0.94 + Math.random() * 0.14);
    }
    playClip('lizard', golden ? 0.22 : 0.3, 1.05 + Math.random() * 0.25);
    if (golden) {
      chime([523.25, 659.25, 783.99, 1046.5], 0.16, 0.5, 0);
      chime([659.25, 783.99, 1046.5, 1318.5], 0.11, 0.55, 0.09);
    }
  }
  function soundDash() {
    playClip('sword', 0.5, 0.98 + Math.random() * 0.18);
    noise(0.14, 900, 0.12, 0);
  }
  function soundEnd(isRecord) {
    playClip('slava', isRecord ? 0.72 : 0.42, isRecord ? 1 : 0.94);
    chime([196, 293.66, 392], 0.16, 1.2, 0.05);
  }
  function soundTick() { tone(1040, 780, 0.055, 'square', 0.1, 0); }

  var soundLabel = function () {
    if (!soundBtn) return;
    soundBtn.textContent = soundOn ? 'Звук: Вкл' : 'Звук: Выкл';
    soundBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
  };
  if (soundBtn) {
    soundBtn.addEventListener('click', function () {
      soundOn = !soundOn;
      if (soundOn) { ensureAudio(); startMusic(); chime([523.25, 783.99, 1046.5], 0.14, 0.4, 0); playClip('lizard', 0.35, 1.25); }
      else stopMusic();
      soundLabel();
    });
    soundLabel();
  }

  /* ============================================================
     МИР И ПОЛЕ
     ============================================================ */
  var LAKE_TOP = 118;       // дальний берег
  var LAND_TOP = 246;       // линия берега
  var TOP_EDGE = LAND_TOP + 26;
  var BOTTOM_EDGE = H - 30;

  var hero = { x: W / 2, y: H / 2 + 96, vx: 0, vy: 0, r: 22, dir: 1, dash: 0, dashCd: 0, walk: 0 };
  var lizards = [];
  var particles = [];
  var keys = {};
  var pointer = { active: false, x: 0, y: 0 };
  var state = 'menu'; // menu | playing | over
  var timeLeft = GAME_TIME, score = 0, caught = 0, streak = 0, lastCatchAt = -10, elapsed = 0;
  var goldenTimer = 9, goldenLizard = null;
  var clock = 0, shake = 0, flash = 0, lastTickSec = -1;

  var PAL_GREEN = [
    { body: '#2B6E38', light: '#57C06B', dark: '#143A1C', belly: '#C9E6B0' },
    { body: '#3C7A2F', light: '#74C35A', dark: '#1B3D16', belly: '#D2E7A8' },
    { body: '#2F6B55', light: '#5FB98A', dark: '#12362A', belly: '#BFE2C5' }
  ];
  var PAL_GOLD = { body: '#C58B2B', light: '#F0C56A', dark: '#6E4A12', belly: '#F6E3A6' };

  /* ---------- Декорации (детерминированно) ---------- */
  var decor = [];
  (function () {
    for (var i = 0; i < 170; i++) {
      var roll = rnd();
      var t = roll < 0.08 ? 'flower' : (roll < 0.14 ? 'stone' : 'grass');
      decor.push({
        x: 14 + rnd() * (W - 28),
        y: LAND_TOP + 22 + rnd() * (H - LAND_TOP - 34),
        s: 0.55 + rnd() * 0.9,
        t: t, a: rnd() * 6.28, ph: rnd() * 6.28, c: rnd()
      });
    }
  })();
  var reeds = [];
  (function () {
    for (var i = 0; i < 26; i++) {
      var left = i < 13;
      reeds.push({
        x: left ? 8 + rnd() * 150 : W - 8 - rnd() * 150,
        h: 34 + rnd() * 30,
        lean: (rnd() - 0.5) * 0.5,
        ph: rnd() * 6.28
      });
    }
  })();
  var glints = [];
  (function () {
    for (var i = 0; i < 28; i++) {
      glints.push({
        x: 790 + (rnd() - 0.5) * 240,
        y: LAKE_TOP + 14 + rnd() * (LAND_TOP - LAKE_TOP - 30),
        w: 6 + rnd() * 16,
        ph: rnd() * 6.28
      });
    }
  })();
  var clouds = [
    { x: 90, y: 40, s: 1.1, v: 4.5 },
    { x: 390, y: 26, s: 0.78, v: 3.1 },
    { x: 640, y: 54, s: 0.95, v: 3.9 }
  ];
  var ridgeTrees = [];
  (function () {
    for (var x = 8; x < W; x += 13) {
      if (rnd() < 0.82) ridgeTrees.push({ x: x + rnd() * 6, h: 6 + rnd() * 9, w: 4 + rnd() * 3 });
    }
  })();
  var motes = [];
  (function () {
    for (var i = 0; i < 26; i++) {
      motes.push({
        x: rnd() * W,
        y: LAND_TOP + 22 + rnd() * (H - LAND_TOP - 44),
        r: 0.9 + rnd() * 1.6,
        sp: 0.35 + rnd() * 0.6,
        ph: rnd() * 6.28,
        drift: 8 + rnd() * 16
      });
    }
  })();

  function shoreY(x) { return LAND_TOP + Math.sin(x * 0.012 + 1.2) * 8 + Math.sin(x * 0.031) * 3; }
  function ridgeY(x) { return 131 + Math.sin(x * 0.011 + 1.7) * 6 + Math.sin(x * 0.031) * 3; }
  function farRidgeY(x) { return 120 + Math.sin(x * 0.006 + 0.8) * 14 + Math.sin(x * 0.017 + 2.1) * 7; }

  /* ============================================================
     ЛОГИКА
     ============================================================ */
  function randomFarPoint(minFromHero, pad) {
    pad = pad || 54;
    for (var i = 0; i < 40; i++) {
      var x = pad + Math.random() * (W - pad * 2);
      var y = TOP_EDGE + 18 + Math.random() * (BOTTOM_EDGE - TOP_EDGE - 18 - pad * 0.4);
      if (dist(x, y, hero.x, hero.y) > minFromHero) return { x: x, y: y };
    }
    return { x: Math.random() * W, y: TOP_EDGE + 30 + Math.random() * (H - TOP_EDGE - 80) };
  }

  function makeLizard(golden) {
    var p = randomFarPoint(240, 54);
    return {
      x: p.x, y: p.y, vx: 0, vy: 0,
      tx: p.x, ty: p.y, retarget: Math.random() * 1.6,
      r: 18, golden: !!golden, alive: true, spawn: 0,
      phase: Math.random() * 6.28, seed: Math.random() * 6.28,
      speed: (golden ? 225 : 146 + Math.random() * 34),
      flip: Math.random() < 0.5 ? 1 : -1,
      pal: golden ? PAL_GOLD : PAL_GREEN[Math.floor(Math.random() * PAL_GREEN.length)]
    };
  }
  function spawnLizard(golden) {
    var l = makeLizard(golden);
    lizards.push(l);
    if (golden) goldenLizard = l;
    return l;
  }

  function resetGame() {
    hero.x = W / 2; hero.y = H / 2 + 86; hero.vx = 0; hero.vy = 0; hero.dir = 1; hero.dash = 0; hero.dashCd = 0; hero.walk = 0;
    lizards = []; particles = []; goldenLizard = null;
    timeLeft = GAME_TIME; score = 0; caught = 0; streak = 0; lastCatchAt = -10; elapsed = 0;
    goldenTimer = 9; shake = 0; flash = 0; lastTickSec = -1;
    for (var i = 0; i < 5; i++) spawnLizard(false);
    updateHud();
  }

  function updateHud() {
    if (hudScore) hudScore.textContent = String(score);
    if (hudTime) hudTime.textContent = Math.max(0, Math.ceil(timeLeft)) + ' с';
    if (hudStreak) hudStreak.textContent = String(streak);
    if (hudBest) hudBest.textContent = String(Math.max(best, score));
    if (timeBar) timeBar.style.width = Math.max(0, Math.min(100, timeLeft / GAME_TIME * 100)).toFixed(1) + '%';
    var low = state === 'playing' && timeLeft <= 10;
    if (timeWrap) timeWrap.classList.toggle('is-low', low);
    if (hudTime && hudTime.classList) hudTime.classList.toggle('is-hot', low);
  }

  function showOverlay(kind) {
    if (!overlay) return;
    overlay.hidden = false;
    if (kind === 'menu') {
      if (overlayTitle) overlayTitle.textContent = 'Гонять ящеров';
      if (overlayText) overlayText.textContent = 'Богатырь гоняет ящеров по берегу Байкала. Беги за ними — они убегают. Лови касанием, а рывком «Ухват» догоняй самых шустрых. 45 секунд на всё.';
      if (overlayScore) overlayScore.textContent = 'Рекорд: ' + best;
      if (playBtn) { playBtn.hidden = false; playBtn.textContent = 'Начать погоню'; }
      if (againBtn) againBtn.hidden = true;
    } else {
      var isRecord = score > best;
      if (isRecord) { best = score; storeSet(KEY_BEST, best); }
      if (overlayTitle) overlayTitle.textContent = isRecord ? 'ГОЙДА! Новый рекорд!' : 'ГОЙДА! Погоня окончена';
      if (overlayText) overlayText.textContent = isRecord ? 'Ящеры разбегаются, репка гордится тобой.' : 'Ящеры ещё побегают — попробуй ещё раз.';
      if (overlayScore) overlayScore.textContent = 'Поймано: ' + caught + ' · Счёт: ' + score + ' · Рекорд: ' + best;
      if (playBtn) playBtn.hidden = true;
      if (againBtn) { againBtn.hidden = false; againBtn.textContent = 'Ещё раз'; }
      if (hudBest) hudBest.textContent = String(best);
    }
  }

  function startGame() {
    ensureAudio();
    var was = state;
    resetGame();
    state = 'playing';
    if (overlay) overlay.hidden = true;
    if (statusEl) statusEl.textContent = 'Гойда! Ящеры уже в бегах.';
    if (was !== 'playing') soundStart();
    updateHud();
  }

  function endGame() {
    if (state !== 'playing') return;
    state = 'over';
    var isRecord = score > best;
    if (caught > 0) {
      var cur = Number(storeGet(KEY_SITE_LIZARDS, 0)) || 0;
      storeSet(KEY_SITE_LIZARDS, cur + caught);
    }
    showOverlay('over');
    soundEnd(isRecord);
    if (statusEl) statusEl.textContent = 'Погоня окончена. Ящеров в своде прибавилось.';
    updateHud();
  }

  function dash() {
    if (state !== 'playing' || hero.dashCd > 0) return;
    var dx = 0, dy = 0;
    if (pointer.active) { dx = pointer.x - hero.x; dy = pointer.y - hero.y; }
    if (!dx && !dy) {
      dx = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
      dy = (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0) - (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0);
    }
    if (!dx && !dy) { dx = hero.dir; dy = 0; }
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    hero.vx = dx / len * 640; hero.vy = dy / len * 640;
    hero.dash = 0.17; hero.dashCd = 1.05;
    hero.dir = dx >= 0 ? 1 : -1;
    soundDash();
    burst(hero.x, hero.y, '#E4AE52', 9, 'spark');
    particles.push({ kind: 'ring', x: hero.x, y: hero.y, r0: 16, grow: 240, life: 0.3, max: 0.3, color: '#E4AE52' });
  }

  function burst(x, y, color, n, kind) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.283, sp = 60 + Math.random() * 220;
      particles.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.45 + Math.random() * 0.35, max: 0.8,
        color: color, r: 1.6 + Math.random() * 2.8,
        kind: kind || 'spark', rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * 14
      });
    }
  }
  function floatText(x, y, text, color, size) {
    particles.push({ x: x, y: y, vx: 0, vy: -48, life: 0.95, max: 0.95, color: color || '#B8211A', text: text, kind: 'text', size: size || 21 });
  }
  function ring(x, y, color, r0, grow, life) {
    particles.push({ kind: 'ring', x: x, y: y, r0: r0 || 8, grow: grow || 150, life: life || 0.35, max: life || 0.35, color: color });
  }

  /* ============================================================
     ОБНОВЛЕНИЕ
     ============================================================ */
  function update(dt) {
    elapsed += dt;
    timeLeft -= dt;
    if (timeLeft <= 0) { timeLeft = 0; updateHud(); endGame(); return; }
    if (timeLeft <= 5.5) {
      var sec = Math.ceil(timeLeft);
      if (sec !== lastTickSec) { lastTickSec = sec; soundTick(); }
    }
    shake = Math.max(0, shake - dt * 1.9);
    flash = Math.max(0, flash - dt * 1.5);

    // --- богатырь ---
    var ix = 0, iy = 0;
    if (keys['KeyD'] || keys['ArrowRight']) ix += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) ix -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) iy += 1;
    if (keys['KeyW'] || keys['ArrowUp']) iy -= 1;
    if (pointer.active) {
      var pdx = pointer.x - hero.x, pdy = pointer.y - hero.y;
      var pd = Math.sqrt(pdx * pdx + pdy * pdy);
      if (pd > 7) { ix = pdx / pd; iy = pdy / pd; }
    }
    var ilen = Math.sqrt(ix * ix + iy * iy);
    if (ilen > 1) { ix /= ilen; iy /= ilen; }

    hero.dashCd = Math.max(0, hero.dashCd - dt);
    if (hero.dash > 0) {
      hero.dash -= dt;
      hero.vx *= Math.pow(0.02, dt);
      hero.vy *= Math.pow(0.02, dt);
      if (Math.random() < 0.7) burst(hero.x - hero.vx * 0.02, hero.y - hero.vy * 0.02 + 8, '#C58B2B', 1, 'spark');
    } else {
      var accel = 1900, maxV = 255;
      hero.vx += ix * accel * dt;
      hero.vy += iy * accel * dt;
      var fr = Math.pow(0.0009, dt);
      hero.vx *= fr; hero.vy *= fr;
      var sp = Math.sqrt(hero.vx * hero.vx + hero.vy * hero.vy);
      if (sp > maxV) { hero.vx = hero.vx / sp * maxV; hero.vy = hero.vy / sp * maxV; }
    }
    hero.x += hero.vx * dt; hero.y += hero.vy * dt;
    hero.x = clamp(hero.x, hero.r + 8, W - hero.r - 8);
    hero.y = clamp(hero.y, LAND_TOP + hero.r * 0.8, H - hero.r - 4);
    var hsp = Math.sqrt(hero.vx * hero.vx + hero.vy * hero.vy);
    if (Math.abs(hero.vx) > 12) hero.dir = hero.vx >= 0 ? 1 : -1;
    hero.walk += dt * (hsp * 0.085 + (hsp > 20 ? 2.5 : 0));
    if (hsp > 90 && Math.random() < dt * 12) {
      particles.push({
        kind: 'dust', x: hero.x - hero.vx * 0.05 + (Math.random() - 0.5) * 10, y: hero.y + 20,
        vx: -hero.vx * 0.08 + (Math.random() - 0.5) * 20, vy: -12 - Math.random() * 12,
        life: 0.4, max: 0.4, color: '#C9B58B', r: 3 + Math.random() * 3
      });
    }
    if (streak >= 2 && Math.random() < dt * 9) {
      particles.push({ kind: 'star', x: hero.x + (Math.random() - 0.5) * 26, y: hero.y - 8 - Math.random() * 26, vx: (Math.random() - 0.5) * 18, vy: -34 - Math.random() * 24, life: 0.55, max: 0.55, color: '#E4AE52', r: 4 + Math.random() * 3, rot: 0, spin: 3 });
    }

    // --- сложность ---
    var lvl = elapsed / 15;
    var wantCount = Math.min(9, 5 + Math.floor(lvl));

    // --- золотой ящер ---
    goldenTimer -= dt;
    if (goldenTimer <= 0 && !goldenLizard && state === 'playing') {
      goldenTimer = 11 + Math.random() * 3;
      var g = spawnLizard(true);
      g.ttl = 6.5;
      ring(g.x, g.y, '#E4AE52', 10, 120, 0.45);
      if (statusEl) statusEl.textContent = 'Золотой ящер! Успей поймать — он втрое дороже.';
    }
    if (goldenLizard) {
      goldenLizard.ttl -= dt;
      if (goldenLizard.ttl <= 0 && goldenLizard.alive) {
        goldenLizard.golden = false; goldenLizard.pal = PAL_GREEN[0]; goldenLizard.speed = 170; goldenLizard = null;
      }
    }

    // --- ящеры ---
    for (var i = 0; i < lizards.length; i++) {
      var l = lizards[i];
      if (!l.alive) { l.spawn -= dt; if (l.spawn <= 0) respawnLizard(l); continue; }
      l.phase += dt * 9;
      l.retarget -= dt;
      var dh = dist(l.x, l.y, hero.x, hero.y);
      var flee = dh < 170;
      var wantX, wantY;

      if (flee) {
        var fx = l.x - hero.x, fy = l.y - hero.y;
        var fl = Math.sqrt(fx * fx + fy * fy) || 1;
        var side = (l.phase % 2 < 1 ? 1 : -1) * 0.35;
        wantX = fx / fl - fy / fl * side;
        wantY = fy / fl + fx / fl * side;
      } else if (l.retarget <= 0) {
        l.retarget = 1.1 + Math.random() * 1.6;
        l.tx = 50 + Math.random() * (W - 100);
        l.ty = TOP_EDGE + 26 + Math.random() * (H - TOP_EDGE - 86);
        wantX = l.tx - l.x; wantY = l.ty - l.y;
      } else {
        wantX = l.tx - l.x; wantY = l.ty - l.y;
      }
      var edge = 46;
      if (l.x < edge) wantX += (edge - l.x) / edge;
      if (l.x > W - edge) wantX -= (l.x - (W - edge)) / edge;
      if (l.y < TOP_EDGE + 8) wantY += (TOP_EDGE + 8 - l.y) / 40;
      if (l.y > H - 42) wantY -= (l.y - (H - 42)) / 40;

      var wl = Math.sqrt(wantX * wantX + wantY * wantY) || 1;
      var sp2 = l.speed * (flee ? 1.12 : 0.75) + lvl * 12;
      var vx2 = wantX / wl * sp2, vy2 = wantY / wl * sp2;
      var lerp = 1 - Math.pow(0.004, dt);
      l.vx += (vx2 - l.vx) * lerp; l.vy += (vy2 - l.vy) * lerp;
      l.x += l.vx * dt; l.y += l.vy * dt;
      l.x = clamp(l.x, 30, W - 30); l.y = clamp(l.y, TOP_EDGE + 6, H - 30);
      if (Math.abs(l.vx) > 8) l.flip = l.vx > 0 ? 1 : -1;

      // --- поимка ---
      if (dh < hero.r + l.r - 3) {
        var golden = l.golden;
        var now = elapsed;
        if (now - lastCatchAt < 1.7) streak += 1; else streak = 0;
        lastCatchAt = now;
        var gain = (golden ? 3 : 1) + Math.min(3, streak);
        score += gain; caught += 1;
        shake = Math.min(0.5, shake + 0.28); flash = 0.22;
        burst(l.x, l.y, golden ? '#E4AE52' : '#57C06B', golden ? 18 : 11, 'spark');
        burst(l.x, l.y, golden ? '#F0C56A' : l.pal.light, golden ? 10 : 6, 'scale');
        for (var s = 0; s < (golden ? 8 : 4); s++) {
          var sa = Math.random() * 6.283;
          particles.push({ kind: 'star', x: l.x, y: l.y, vx: Math.cos(sa) * 110, vy: Math.sin(sa) * 110 - 20, life: 0.5, max: 0.5, color: '#F0C56A', r: 4 + Math.random() * 3, rot: 0, spin: 4 });
        }
        ring(l.x, l.y, golden ? '#E4AE52' : '#57C06B', 12, 210, 0.38);
        floatText(l.x, l.y - 18 - (streak % 3) * 5, (streak >= 1 ? '×' + (streak + 1) + ' ' : '') + 'ГОЙДА! +' + gain, golden ? '#C58B2B' : '#B8211A', golden ? 27 : 21);
        soundCatch(golden);
        if (golden) { goldenLizard = null; l.golden = false; l.pal = PAL_GREEN[0]; l.speed = 168; }
        l.alive = false; l.spawn = 0.45;
        updateHud();
      }
    }
    var aliveCount = 0;
    for (var k = 0; k < lizards.length; k++) if (lizards[k].alive) aliveCount++;
    if (aliveCount < wantCount) spawnLizard(false);
    if (lizards.length > 12) {
      lizards = lizards.filter(function (x) { return x.alive || x.golden; });
    }

    // --- частицы ---
    for (var p = particles.length - 1; p >= 0; p--) {
      var pt = particles[p];
      pt.life -= dt;
      if (pt.kind === 'text') {
        pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy *= Math.pow(0.25, dt);
      } else if (pt.kind === 'ring') {
        pt.r0 += pt.grow * dt;
      } else {
        pt.x += pt.vx * dt; pt.y += pt.vy * dt;
        if (pt.kind === 'spark' || pt.kind === 'star' || pt.kind === 'scale') { pt.vy += 190 * dt; pt.vx *= 0.985; pt.rot += pt.spin * dt; }
        if (pt.kind === 'dust') { pt.vx *= 0.96; pt.vy -= 8 * dt; }
      }
      if (pt.life <= 0) particles.splice(p, 1);
    }
    updateHud();
  }

  function respawnLizard(l) {
    var p = randomFarPoint(240, 54);
    l.x = p.x; l.y = p.y; l.vx = 0; l.vy = 0; l.alive = true; l.spawn = 0; l.spawnAnim = 0.45;
    l.tx = p.x; l.ty = p.y; l.retarget = Math.random() * 1.4;
    l.phase = Math.random() * 6.28; l.seed = Math.random() * 6.28;
    l.pal = l.golden ? PAL_GOLD : PAL_GREEN[Math.floor(Math.random() * PAL_GREEN.length)];
    if (!l.golden) l.speed = 146 + Math.random() * 34;
  }

  /* ============================================================
     РИСОВАНИЕ
     ============================================================ */
  function drawCloud(x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(255, 249, 235, .82)';
    ctx.strokeStyle = 'rgba(30, 23, 18, .14)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 34, 12, 0, 0, 6.283);
    ctx.ellipse(-20, 3, 22, 9, 0, 0, 6.283);
    ctx.ellipse(24, 4, 24, 9, 0, 0, 6.283);
    ctx.ellipse(4, -8, 20, 11, 0, 0, 6.283);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawSky() {
    var g = ctx.createLinearGradient(0, 0, 0, LAKE_TOP + 30);
    g.addColorStop(0, '#F8ECCF');
    g.addColorStop(0.6, '#F1DEB6');
    g.addColorStop(1, '#E2CBA0');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, LAKE_TOP + 30);

    // солнце с коловратными лучами
    var sx = 790, sy = 58;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(clock * 0.09);
    ctx.strokeStyle = 'rgba(197, 139, 43, .55)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (var i = 0; i < 16; i++) {
      var a = i * Math.PI / 8;
      var r1 = 36, r2 = i % 2 ? 52 : 63;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      ctx.stroke();
    }
    ctx.restore();
    var sg = ctx.createRadialGradient(sx - 8, sy - 8, 4, sx, sy, 26);
    sg.addColorStop(0, '#FCE9AE');
    sg.addColorStop(0.55, '#EABE64');
    sg.addColorStop(1, '#C58B2B');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.arc(sx, sy, 25, 0, 6.283); ctx.fill();
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 2.5; ctx.stroke();

    // облака
    for (var c = 0; c < clouds.length; c++) {
      var cl = clouds[c];
      var cx = ((cl.x + clock * cl.v) % (W + 280)) - 140;
      drawCloud(cx, cl.y, cl.s);
    }

    // чайки над Байкалом
    ctx.strokeStyle = 'rgba(30, 23, 18, .55)';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    for (var b = 0; b < 3; b++) {
      var bx = ((clock * (22 + b * 7) + b * 330) % (W + 120)) - 60;
      var by = 34 + b * 17 + Math.sin(clock * 1.2 + b * 1.9) * 5;
      var flap = Math.sin(clock * 5.2 + b * 1.3) * 3.2;
      ctx.beginPath();
      ctx.moveTo(bx - 8, by - flap);
      ctx.quadraticCurveTo(bx - 3, by - 4, bx, by);
      ctx.quadraticCurveTo(bx + 3, by - 4, bx + 8, by - flap);
      ctx.stroke();
    }
  }

  function drawHills() {
    // дальний хребет
    ctx.fillStyle = '#3E6E66';
    ctx.beginPath();
    ctx.moveTo(0, LAKE_TOP + 10);
    for (var x = 0; x <= W; x += 16) ctx.lineTo(x, farRidgeY(x));
    ctx.lineTo(W, LAKE_TOP + 22); ctx.lineTo(0, LAKE_TOP + 22); ctx.closePath(); ctx.fill();

    // ближний берег с тайгой
    ctx.fillStyle = '#2A4F44';
    ctx.beginPath();
    ctx.moveTo(0, LAKE_TOP + 16);
    for (var x2 = 0; x2 <= W; x2 += 16) ctx.lineTo(x2, ridgeY(x2));
    ctx.lineTo(W, LAKE_TOP + 24); ctx.lineTo(0, LAKE_TOP + 24); ctx.closePath(); ctx.fill();

    // ёлочки на ближнем хребте
    ctx.fillStyle = '#1C3A32';
    for (var t = 0; t < ridgeTrees.length; t++) {
      var tr = ridgeTrees[t];
      var by = ridgeY(tr.x) + 1;
      ctx.beginPath();
      ctx.moveTo(tr.x, by - tr.h);
      ctx.lineTo(tr.x - tr.w, by);
      ctx.lineTo(tr.x + tr.w, by);
      ctx.closePath(); ctx.fill();
    }
  }

  function drawIsland(x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#31474C';
    ctx.strokeStyle = '#1E1712';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 2, 30, 9, 0, 0, 6.283);
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-22, 2);
    ctx.quadraticCurveTo(-16, -16, -4, -14);
    ctx.quadraticCurveTo(2, -4, 0, 2);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-2, 2);
    ctx.quadraticCurveTo(8, -22, 20, -16);
    ctx.quadraticCurveTo(26, -6, 24, 2);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // сосенка
    ctx.fillStyle = '#1C3A32';
    ctx.beginPath();
    ctx.moveTo(-8, -14); ctx.lineTo(-12, -28); ctx.lineTo(-4, -28); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-8, -20); ctx.lineTo(-13, -36); ctx.lineTo(-3, -36); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5A3A22';
    ctx.fillRect(-9.5, -14, 3, 16);
    ctx.restore();
  }

  function drawFish() {
    var cyc = 9; // раз в 9 секунд рыба выпрыгивает
    var ph = (clock % cyc) / 0.55;
    if (ph > 1) return;
    var fx = 430 + Math.floor(clock / cyc) % 4 * 70;
    var fy = LAKE_TOP + 62;
    var arc = Math.sin(ph * Math.PI);
    var x = fx + ph * 46;
    var y = fy - arc * 26;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((ph - 0.5) * 1.6);
    ctx.fillStyle = '#D9C79A';
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(0, 0, 9, 4, 0, 0, 6.283); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(-15, -4); ctx.lineTo(-15, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    // круги на воде
    ctx.strokeStyle = 'rgba(244, 233, 210, ' + (0.5 * (1 - arc)).toFixed(3) + ')';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.ellipse(fx + 20, fy + 3, 10 + ph * 22, 3 + ph * 3, 0, 0, 6.283); ctx.stroke();
  }

  function drawLake() {
    var g = ctx.createLinearGradient(0, LAKE_TOP, 0, LAND_TOP + 10);
    g.addColorStop(0, '#24698C');
    g.addColorStop(0.5, '#1A5474');
    g.addColorStop(1, '#103C54');
    ctx.fillStyle = g;
    ctx.fillRect(0, LAKE_TOP, W, LAND_TOP + 16 - LAKE_TOP);

    // блики солнца
    for (var gi = 0; gi < glints.length; gi++) {
      var gl = glints[gi];
      var ga = Math.max(0, Math.sin(clock * 2.1 + gl.ph));
      ctx.strokeStyle = 'rgba(244, 233, 210, ' + (0.14 + ga * 0.5).toFixed(3) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(gl.x - gl.w / 2, gl.y); ctx.lineTo(gl.x + gl.w / 2, gl.y);
      ctx.stroke();
    }

    // волны
    for (var k = 0; k < 6; k++) {
      ctx.strokeStyle = 'rgba(244, 233, 210, ' + (0.06 + k * 0.022).toFixed(3) + ')';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (var x = 0; x <= W; x += 20) {
        var y = LAKE_TOP + 28 + k * 16 + Math.sin(x * 0.022 + clock * 1.25 + k * 1.1) * 2.4;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    drawIsland(196, 204);
    drawFish();

    // пена у берега (бежит волной)
    ctx.strokeStyle = 'rgba(244, 233, 210, .45)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (var xf = 0; xf <= W; xf += 16) {
      var yf = shoreY(xf) + Math.sin(xf * 0.05 + clock * 1.6) * 1.8 - 2;
      if (xf === 0) ctx.moveTo(xf, yf); else ctx.lineTo(xf, yf);
    }
    ctx.stroke();
  }

  function drawLandBase() {
    // суша: от линии берега вниз
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, shoreY(0));
    for (var x = 0; x <= W; x += 24) ctx.lineTo(x, shoreY(x));
    ctx.lineTo(W, H);
    ctx.closePath();
    var lg = ctx.createLinearGradient(0, LAND_TOP, 0, H);
    lg.addColorStop(0, '#ECD9AB');
    lg.addColorStop(0.09, '#E4CF9E');
    lg.addColorStop(0.19, '#CBCF96');
    lg.addColorStop(0.55, '#B5C386');
    lg.addColorStop(1, '#A3B775');
    ctx.fillStyle = lg;
    ctx.fill();

    // золотая кромка берега
    ctx.strokeStyle = '#C58B2B';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (var xb = 0; xb <= W; xb += 16) {
      var yb = shoreY(xb);
      if (xb === 0) ctx.moveTo(xb, yb); else ctx.lineTo(xb, yb);
    }
    ctx.stroke();

    // пятна травы для глубины
    ctx.fillStyle = 'rgba(60, 96, 52, .08)';
    var patches = [[180, 420, 120, 34], [640, 470, 160, 40], [800, 350, 110, 26], [360, 320, 90, 22], [520, 505, 140, 26]];
    for (var i = 0; i < patches.length; i++) {
      var pt = patches[i];
      ctx.beginPath(); ctx.ellipse(pt[0], pt[1], pt[2], pt[3], 0, 0, 6.283); ctx.fill();
    }
  }

  function drawDecor() {
    for (var i = 0; i < decor.length; i++) {
      var d = decor[i];
      if (d.t === 'stone') {
        ctx.fillStyle = 'rgba(91, 74, 60, .3)';
        ctx.beginPath(); ctx.ellipse(d.x, d.y, 6 * d.s, 3.6 * d.s, d.a, 0, 6.283); ctx.fill();
        ctx.fillStyle = 'rgba(244, 233, 210, .25)';
        ctx.beginPath(); ctx.ellipse(d.x - d.s, d.y - d.s, 3 * d.s, 1.4 * d.s, d.a, 0, 6.283); ctx.fill();
      } else if (d.t === 'flower') {
        var fx = d.x + Math.sin(clock * 1.5 + d.ph) * 2.2;
        ctx.strokeStyle = 'rgba(60, 110, 60, .55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(fx, d.y - 8 * d.s); ctx.stroke();
        var cols = ['#FFF3D0', '#F1C84A', '#E4572E', '#E9D8F0'];
        ctx.fillStyle = cols[Math.floor(d.c * cols.length) % cols.length];
        ctx.beginPath(); ctx.arc(fx, d.y - 9 * d.s, 2.4 * d.s, 0, 6.283); ctx.fill();
        ctx.fillStyle = 'rgba(197, 139, 43, .9)';
        ctx.beginPath(); ctx.arc(fx, d.y - 9 * d.s, 1 * d.s, 0, 6.283); ctx.fill();
      } else {
        var sway = Math.sin(clock * 1.4 + d.ph) * 2.6 * d.s;
        ctx.strokeStyle = d.c > 0.5 ? 'rgba(58, 106, 58, .55)' : 'rgba(86, 130, 62, .5)';
        ctx.lineWidth = 1.7 * d.s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.quadraticCurveTo(d.x - 2 * d.s, d.y - 6 * d.s, d.x - 5 * d.s + sway, d.y - 11 * d.s);
        ctx.moveTo(d.x, d.y);
        ctx.quadraticCurveTo(d.x + 1 * d.s, d.y - 6 * d.s, d.x + 1 * d.s + sway * 0.8, d.y - 13 * d.s);
        ctx.moveTo(d.x, d.y);
        ctx.quadraticCurveTo(d.x + 3 * d.s, d.y - 5 * d.s, d.x + 6 * d.s + sway, d.y - 9 * d.s);
        ctx.stroke();
      }
    }
  }

  function drawReeds() {
    for (var i = 0; i < reeds.length; i++) {
      var r = reeds[i];
      var by = shoreY(r.x) + 2;
      var sway = Math.sin(clock * 1.1 + r.ph) * 3.2;
      var tx = r.x + r.lean * r.h + sway;
      var ty = by - r.h;
      ctx.strokeStyle = '#5C6B32';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(r.x, by);
      ctx.quadraticCurveTo(r.x + r.lean * r.h * 0.3, by - r.h * 0.55, tx, ty);
      ctx.stroke();
      ctx.fillStyle = '#6B4A24';
      ctx.beginPath();
      ctx.ellipse(tx + r.lean * 5, ty + 7, 3.2, 8, r.lean * 0.5, 0, 6.283);
      ctx.fill();
    }
  }

  function drawSign() {
    // деревянная дощечка «БАЙКАЛЪ» у берега
    ctx.save();
    ctx.translate(862, 498);
    ctx.rotate(-0.06);
    ctx.fillStyle = '#6B4A2A';
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 2;
    ctx.fillRect(-8, 0, 8, 34); ctx.strokeRect(-8, 0, 8, 34);
    var pg = ctx.createLinearGradient(0, -22, 0, 6);
    pg.addColorStop(0, '#B98A54'); pg.addColorStop(1, '#8E6337');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.rect(-50, -22, 100, 28);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(30, 23, 18, .35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-44, -12); ctx.lineTo(44, -12); ctx.stroke();
    ctx.fillStyle = '#2A1C12';
    ctx.font = '700 15px "Russo One", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('БАЙКАЛЪ', 0, -2);
    ctx.restore();
  }

  function drawMotes() {
    for (var i = 0; i < motes.length; i++) {
      var m = motes[i];
      var mx = m.x + Math.sin(clock * m.sp + m.ph) * m.drift;
      var my = m.y + Math.cos(clock * m.sp * 0.7 + m.ph) * m.drift * 0.35;
      var a = 0.14 + 0.26 * (0.5 + 0.5 * Math.sin(clock * 1.3 + m.ph));
      ctx.fillStyle = 'rgba(255, 246, 210, ' + a.toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(mx, my, m.r, 0, 6.283); ctx.fill();
    }
  }

  function drawHero() {
    var x = hero.x, y = hero.y, d = hero.dir;
    var sp = Math.sqrt(hero.vx * hero.vx + hero.vy * hero.vy);
    var run = Math.min(1, sp / 170);
    var bob = Math.sin(hero.walk * 2) * 1.6 * run;

    // тень
    ctx.fillStyle = 'rgba(30, 23, 18, .2)';
    ctx.beginPath(); ctx.ellipse(x, y + 21, 24, 8, 0, 0, 6.283); ctx.fill();

    ctx.save();
    ctx.translate(x, y + bob);
    ctx.scale(d * 1.08, 1.08);

    // плащ-корзно (развевается)
    var flut = Math.sin(hero.walk * 2 + 0.7) * (4 + run * 5);
    ctx.fillStyle = '#8E1A15';
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 2.2; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, -9);
    ctx.quadraticCurveTo(-20 - flut, -2, -25 - flut, 18);
    ctx.quadraticCurveTo(-16, 16, -8, 12);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // ноги-сапоги (шаг)
    var step = Math.sin(hero.walk) * 5.5 * run;
    ctx.strokeStyle = '#3A2A1C'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-7, 12); ctx.lineTo(-8 + step, 19);
    ctx.moveTo(7, 12); ctx.lineTo(8 - step, 19);
    ctx.stroke();
    ctx.fillStyle = '#2A1C12';
    ctx.beginPath(); ctx.ellipse(-9 + step, 20, 7.5, 4.6, 0, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.ellipse(9 - step, 20, 7.5, 4.6, 0, 0, 6.283); ctx.fill();

    // тело — красный кафтан
    var kg = ctx.createLinearGradient(0, -14, 0, 22);
    kg.addColorStop(0, '#C73028');
    kg.addColorStop(1, '#961A14');
    ctx.fillStyle = kg;
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(0, 3, 16.5, 19.5, 0, 0, 6.283); ctx.fill(); ctx.stroke();

    // кольчуга на плечах
    ctx.fillStyle = '#6B6E72';
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(-11, -7, 7, 5, -0.4, 0, 6.283); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(11, -7, 7, 5, 0.4, 0, 6.283); ctx.fill(); ctx.stroke();

    // золотой пояс и вышивка
    ctx.fillStyle = '#C58B2B';
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.rect(-11, 9, 22, 4.5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#F4E9D2';
    for (var e = -1; e <= 1; e++) {
      ctx.beginPath(); ctx.arc(e * 5, -1, 1.5, 0, 6.283); ctx.fill();
    }
    ctx.fillStyle = '#C58B2B';
    ctx.beginPath(); ctx.arc(0, 11.2, 2.1, 0, 6.283); ctx.fill();

    // щит с коловратом (слева)
    ctx.fillStyle = '#164F6E';
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(-18, 4, 11.5, 0, 6.283); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#E4AE52'; ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.arc(-18, 4, 8.2, 0, 6.283); ctx.stroke();
    for (var a = 0; a < 4; a++) {
      var ang = a * Math.PI / 2 + 0.4;
      ctx.beginPath(); ctx.moveTo(-18, 4); ctx.lineTo(-18 + Math.cos(ang) * 7.5, 4 + Math.sin(ang) * 7.5); ctx.stroke();
    }

    // голова
    ctx.fillStyle = '#E8C39E';
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, -19, 11, 0, 6.283); ctx.fill(); ctx.stroke();

    // борода
    ctx.fillStyle = '#F2E8D5';
    ctx.beginPath();
    ctx.moveTo(-9, -14);
    ctx.quadraticCurveTo(-7, -2, 0, 1);
    ctx.quadraticCurveTo(7, -2, 9, -14);
    ctx.quadraticCurveTo(0, -9, -9, -14);
    ctx.fill();
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 1.4; ctx.stroke();
    // усы
    ctx.beginPath(); ctx.moveTo(-5, -13); ctx.quadraticCurveTo(0, -11, 5, -13); ctx.stroke();

    // глаз
    ctx.fillStyle = '#1E1712';
    ctx.beginPath(); ctx.arc(5, -19.5, 1.7, 0, 6.283); ctx.fill();

    // шлем с красным плюмажем
    ctx.fillStyle = '#C58B2B';
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, -23, 12.2, Math.PI, 0);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -35); ctx.lineTo(0, -25); ctx.stroke();
    ctx.fillStyle = '#B8211A';
    ctx.beginPath();
    ctx.moveTo(0, -35);
    ctx.quadraticCurveTo(-10, -44, -17, -37);
    ctx.quadraticCurveTo(-8, -37, -3, -32);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // блик на шлеме
    ctx.strokeStyle = 'rgba(255, 246, 210, .55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, -23, 8, Math.PI + 0.5, Math.PI + 1.25); ctx.stroke();

    // правая рука и ухват-рогатина
    ctx.strokeStyle = '#B8211A'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(11, -4); ctx.lineTo(17, 4); ctx.stroke();
    ctx.strokeStyle = '#5B4A3C'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(12, 11); ctx.lineTo(31, -27); ctx.stroke();
    ctx.fillStyle = '#D8D2C4';
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(31, -27); ctx.lineTo(25, -40); ctx.lineTo(36, -36);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#B8211A'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(27, -22); ctx.lineTo(22, -18); ctx.moveTo(27, -22); ctx.lineTo(23, -25); ctx.stroke();

    ctx.restore();

    // рывок — золотые дуги и след
    if (hero.dash > 0) {
      var k = 1 - hero.dash / 0.17;
      ctx.strokeStyle = 'rgba(228, 174, 82, ' + (0.85 * (1 - k)).toFixed(3) + ')';
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(x, y, 28 + k * 30, 0, 6.283); ctx.stroke();
      // полосы скорости
      var ang2 = Math.atan2(hero.vy, hero.vx);
      ctx.strokeStyle = 'rgba(244, 233, 210, .55)'; ctx.lineWidth = 2.4;
      for (var s = -1; s <= 1; s++) {
        ctx.beginPath();
        var ox = Math.cos(ang2 + Math.PI + s * 0.35) * 26, oy = Math.sin(ang2 + Math.PI + s * 0.35) * 26;
        ctx.moveTo(x + ox, y + oy);
        ctx.lineTo(x + ox * 1.7, y + oy * 1.7);
        ctx.stroke();
      }
    }
    // кулдаун рывка — кольцо под богатырём
    if (hero.dashCd > 0) {
      var p = 1 - hero.dashCd / 1.05;
      ctx.strokeStyle = 'rgba(30, 23, 18, .35)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y + 30, 12, 0, 6.283); ctx.stroke();
      ctx.strokeStyle = '#C58B2B';
      ctx.beginPath(); ctx.arc(x, y + 30, 12, -Math.PI / 2, -Math.PI / 2 + p * 6.283); ctx.stroke();
    }
  }

  function drawStar(x, y, r, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = i * Math.PI / 4;
      var rr = i % 2 ? r * 0.34 : r;
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawLizard(l) {
    var x = l.x, y = l.y;
    var pal = l.pal || PAL_GREEN[0];
    var spawnT = l.spawn > 0 ? clamp(1 - l.spawn / 0.45, 0.2, 1) : 1;
    var bob = Math.sin(l.phase * 0.9 + l.seed) * 1.2;
    var blink = Math.sin(l.phase * 0.33 + l.seed) > 0.965;
    var tongue = Math.sin(l.phase * 0.8 + l.seed * 1.7) > 0.72;
    var fleeing = dist(l.x, l.y, hero.x, hero.y) < 170;

    // тень
    ctx.fillStyle = 'rgba(30, 23, 18, .18)';
    ctx.beginPath(); ctx.ellipse(x, y + 17, 22, 7, 0, 0, 6.283); ctx.fill();

    ctx.save();
    ctx.translate(x, y + bob);
    ctx.scale(l.flip * spawnT * 1.08, spawnT * 1.08);
    if (l.golden) { ctx.shadowColor = 'rgba(240, 197, 106, .95)'; ctx.shadowBlur = 16; }

    // хвост
    var wag = Math.sin(l.phase * 1.3 + l.seed) * (fleeing ? 6.5 : 4);
    ctx.lineCap = 'round';
    ctx.strokeStyle = pal.dark;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-12, 3);
    ctx.quadraticCurveTo(-25, 6 + wag, -34, 0 + wag * 0.5);
    ctx.quadraticCurveTo(-40, -6 + wag * 0.3, -37, -11 + wag * 0.2);
    ctx.stroke();
    ctx.strokeStyle = pal.body;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(-13, 3);
    ctx.quadraticCurveTo(-25, 6 + wag, -34, 0 + wag * 0.5);
    ctx.stroke();

    // лапы (шаг)
    var lw = Math.sin(l.phase * 1.5 + l.seed) * 2.6;
    ctx.strokeStyle = pal.dark; ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.moveTo(-8, 8); ctx.lineTo(-14 + lw, 16);
    ctx.moveTo(8, 8); ctx.lineTo(14 - lw, 16);
    ctx.moveTo(-3, -2); ctx.lineTo(-10 - lw * 0.5, -6);
    ctx.moveTo(11, -1); ctx.lineTo(17 + lw * 0.4, -4);
    ctx.stroke();

    // тело
    var bg = ctx.createLinearGradient(0, -12, 0, 14);
    bg.addColorStop(0, pal.light);
    bg.addColorStop(0.45, pal.body);
    bg.addColorStop(1, pal.dark);
    ctx.fillStyle = bg;
    ctx.strokeStyle = '#143A1C'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(0, 2, 19, 12.5, -0.1, 0, 6.283); ctx.fill(); ctx.stroke();

    // брюхо
    ctx.fillStyle = pal.belly;
    ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.ellipse(2, 6.5, 11, 5, -0.1, 0, 6.283); ctx.fill();
    ctx.globalAlpha = 1;

    // чешуйки
    ctx.fillStyle = 'rgba(20, 58, 28, .28)';
    var spots = [[-9, -2], [-3, -5], [3, -3], [8, -6], [-1, 1]];
    for (var sp = 0; sp < spots.length; sp++) {
      ctx.beginPath(); ctx.arc(spots[sp][0], spots[sp][1], 1.6, 0, 6.283); ctx.fill();
    }

    // спинные зубцы
    ctx.fillStyle = pal.dark;
    for (var i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 5.2 - 2.2, -6);
      ctx.lineTo(i * 5.2, -12.6);
      ctx.lineTo(i * 5.2 + 2.2, -6);
      ctx.closePath(); ctx.fill();
    }

    // голова
    ctx.fillStyle = pal.body;
    ctx.strokeStyle = '#143A1C'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(18, -4, 11, 8, -0.18, 0, 6.283); ctx.fill(); ctx.stroke();
    // бровь-гребень
    ctx.fillStyle = pal.dark;
    ctx.beginPath(); ctx.ellipse(15, -10, 4.5, 2.4, -0.4, 0, 6.283); ctx.fill();

    // глаз
    if (blink) {
      ctx.strokeStyle = '#143A1C'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(20, -6.5); ctx.lineTo(25, -6.5); ctx.stroke();
    } else {
      ctx.fillStyle = '#F4E9D2';
      ctx.beginPath(); ctx.arc(22.5, -6, 3.2, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#1E1712';
      ctx.beginPath(); ctx.arc(23.4, -6, 1.6, 0, 6.283); ctx.fill();
    }

    // пасть
    ctx.strokeStyle = '#143A1C'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(28, -1); ctx.lineTo(22.5, 1.2); ctx.stroke();
    // язык
    if (tongue) {
      ctx.strokeStyle = '#D24B5A'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(27, -0.5); ctx.lineTo(35, -3);
      ctx.moveTo(35, -3); ctx.lineTo(39, -5.5);
      ctx.moveTo(35, -3); ctx.lineTo(40, -1.6);
      ctx.stroke();
    }

    ctx.restore();

    // искры золотого
    if (l.golden && l.alive) {
      for (var g = 0; g < 3; g++) {
        var ga = clock * 2.4 + g * 2.1 + l.seed;
        var rr = 24 + Math.sin(clock * 3 + g) * 3;
        drawStar(x + Math.cos(ga) * rr, y - 6 + Math.sin(ga) * rr * 0.6, 5, '#F0C56A', 0.55 + 0.3 * Math.sin(clock * 5 + g));
      }
    }

    // появление из воздуха
    if (l.spawn > 0) {
      var t = 1 - l.spawn / 0.45;
      ctx.strokeStyle = 'rgba(244, 233, 210, ' + (0.6 * (1 - t)).toFixed(3) + ')';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(l.x, l.y, 8 + t * 26, 0, 6.283); ctx.stroke();
    }

    // «!» над убегающим
    if (l.alive && fleeing) {
      var wig = Math.sin(clock * 11 + l.seed) * 2;
      var bx = l.x, by = l.y - 33 + wig;
      ctx.fillStyle = '#B8211A';
      ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(bx, by, 9.5, 0, 6.283); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#F4E9D2';
      ctx.font = '900 15px "Russo One", Georgia, serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('!', bx, by + 1);
      ctx.textBaseline = 'alphabetic';
    }
  }

  function drawParticles() {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var a = Math.max(0, p.life / p.max);
      if (p.kind === 'text') {
        var age = 1 - a;
        var sc = age < 0.2 ? 0.6 + (age / 0.2) * 0.5 : 1.1 - (age - 0.2) * 0.12;
        ctx.save();
        ctx.globalAlpha = Math.min(1, a * 2.2);
        ctx.translate(p.x, p.y);
        ctx.scale(sc, sc);
        ctx.font = '900 ' + (p.size || 24) + 'px "Russo One", Georgia, serif';
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#F4E9D2'; ctx.lineWidth = 4.2;
        ctx.strokeText(p.text, 0, 0);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, 0, 0);
        ctx.restore();
      } else if (p.kind === 'ring') {
        ctx.globalAlpha = a * 0.85;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r0, 0, 6.283); ctx.stroke();
      } else if (p.kind === 'star') {
        drawStar(p.x, p.y, p.r, p.color, a);
      } else if (p.kind === 'scale') {
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.ellipse(0, 0, p.r * 1.1, p.r * 0.55, 0, 0, 6.283); ctx.fill();
        ctx.restore();
      } else {
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  var vignette = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.32, W / 2, H * 0.5, W * 0.72);
  vignette.addColorStop(0, 'rgba(20, 16, 12, 0)');
  vignette.addColorStop(1, 'rgba(20, 16, 12, .28)');

  function draw() {
    ctx.fillStyle = '#D8C397';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    if (shake > 0) {
      var sh = shake * 10;
      ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh * 0.8);
    }
    drawSky();
    drawHills();
    drawLake();
    drawLandBase();
    drawDecor();
    drawReeds();
    drawSign();
    drawMotes();

    var drawables = lizards.filter(function (l) { return l.alive; }).slice();
    drawables.push(hero);
    drawables.sort(function (a, b) { return a.y - b.y; });
    for (var i = 0; i < drawables.length; i++) {
      if (drawables[i] === hero) drawHero(); else drawLizard(drawables[i]);
    }
    drawParticles();
    ctx.restore();

    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    if (flash > 0.01) {
      ctx.fillStyle = 'rgba(255, 236, 180, ' + Math.min(0.3, flash).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    if (state === 'menu') {
      ctx.fillStyle = 'rgba(20, 16, 12, .16)';
      ctx.fillRect(0, 0, W, H);
    }
  }

  /* ============================================================
     КАДР
     ============================================================ */
  var lastTs = 0, rafRunning = false;
  function frame(ts) {
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    clock += dt;
    if (state === 'playing') update(dt);
    else { flash = Math.max(0, flash - dt * 1.5); shake = Math.max(0, shake - dt * 1.9); }
    draw();
    window.requestAnimationFrame(frame);
  }

  /* ============================================================
     ВВОД
     ============================================================ */
  document.addEventListener('keydown', function (e) {
    if (e.key === ' ' || e.code === 'Space') {
      if (state === 'playing') { e.preventDefault(); dash(); }
      return;
    }
    if (e.code === 'Enter' && state !== 'playing') { startGame(); return; }
    keys[e.code] = true;
    if (state === 'playing' && /Arrow|KeyW|KeyA|KeyS|KeyD/.test(e.code)) e.preventDefault();
  });
  document.addEventListener('keyup', function (e) { keys[e.code] = false; });
  window.addEventListener('blur', function () { keys = {}; pointer.active = false; });
  document.addEventListener('visibilitychange', function () { if (document.hidden) { keys = {}; pointer.active = false; } });

  function toWorld(e) {
    var r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (state !== 'playing') return;
    if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (err) {} }
    var p = toWorld(e); pointer.active = true; pointer.x = p.x; pointer.y = p.y;
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!pointer.active) return;
    var p = toWorld(e); pointer.x = p.x; pointer.y = p.y;
  });
  function pointerEnd() { pointer.active = false; }
  canvas.addEventListener('pointerup', pointerEnd);
  canvas.addEventListener('pointercancel', pointerEnd);

  if (playBtn) playBtn.addEventListener('click', startGame);
  if (againBtn) againBtn.addEventListener('click', startGame);
  if (dashBtn) dashBtn.addEventListener('click', dash);

  // старт
  resetGame();
  showOverlay('menu');
  if (!rafRunning) { rafRunning = true; window.requestAnimationFrame(frame); }

  // отладочный доступ (для проверок в браузере)
  window.__lizardGame = {
    start: startGame, dash: dash,
    state: function () { return state; },
    score: function () { return score; },
    caught: function () { return caught; },
    time: function () { return timeLeft; },
    getHero: function () { return hero; },
    getLizards: function () { return lizards; },
    soundOn: function () { return soundOn; },
    musicOn: function () { return !!(music && !music.paused); }
  };
})();
