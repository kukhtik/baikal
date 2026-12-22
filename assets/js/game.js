/* РУСт 0.2 «Байкал» — «Гонять ящеров»: полевая забава.
   Canvas 2D, без библиотек. Богатырь гоняет ящеров по берегу Байкала:
   WASD/стрелки или мышь/палец — бег, Пробел/«Ухват» — рывок.
   Счёт, серия, золотой ящер, рекорд в localStorage (rust-rus:lizards-game:v1). */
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
  var overlay = $('gameOverlay'), overlayTitle = $('gameOverlayTitle'), overlayText = $('gameOverlayText');
  var overlayScore = $('gameOverlayScore'), playBtn = $('gamePlayBtn'), againBtn = $('gameAgainBtn');
  var statusEl = $('gameStatus'), soundBtn = $('soundToggle'), dashBtn = $('dashBtn');

  var KEY_BEST = 'rust-rus:lizards-game:v1';
  var KEY_SITE_LIZARDS = 'rust-rus:lizards:v1';

  function storeGet(k, d) {
    try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
  }
  function storeSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  var best = Number(storeGet(KEY_BEST, 0)) || 0;
  if (hudBest) hudBest.textContent = String(best);

  /* ---------- Звук (WebAudio, только по кнопке) ---------- */
  var ac = null, soundOn = false, master = null;
  soundBtn = soundBtn || document.querySelector('.head-actions #soundToggle');
  function ensureAudio() {
    if (ac) { if (ac.state === 'suspended' && ac.resume) ac.resume(); return ac; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = 0.22;
    master.connect(ac.destination);
    return ac;
  }
  function blip(f0, f1, dur, type, delay) {
    if (!soundOn || !ac) return;
    var t = ac.currentTime + (delay || 0);
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.04);
  }
  function whoosh() {
    if (!soundOn || !ac) return;
    var sr = ac.sampleRate, len = Math.floor(sr * 0.16);
    var buf = ac.createBuffer(1, len, sr), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var s = ac.createBufferSource(); s.buffer = buf;
    var f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.8;
    var g = ac.createGain(); g.gain.value = 0.4;
    s.connect(f); f.connect(g); g.connect(master); s.start();
  }
  function sfxCatch(golden) {
    if (golden) { blip(660, 990, 0.1, 'triangle', 0); blip(990, 1320, 0.12, 'triangle', 0.08); }
    else blip(420 + Math.random() * 80, 760, 0.09, 'square', 0);
  }
  function sfxEnd() { blip(220, 330, 0.25, 'triangle', 0); blip(330, 440, 0.3, 'triangle', 0.14); }

  var soundLabel = function () {
    if (!soundBtn) return;
    soundBtn.textContent = soundOn ? 'Звук: Вкл' : 'Звук: Выкл';
    soundBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
  };
  if (soundBtn) {
    soundBtn.addEventListener('click', function () {
      soundOn = !soundOn;
      if (soundOn) { ensureAudio(); blip(440, 660, 0.08, 'square', 0); }
      soundLabel();
    });
    soundLabel();
  }

  /* ---------- Мир ---------- */
  var hero = { x: W / 2, y: H / 2 + 40, vx: 0, vy: 0, r: 22, dir: 1, dash: 0, dashCd: 0 };
  var lizards = [];
  var particles = [];
  var keys = {};
  var pointer = { active: false, x: 0, y: 0 };
  var state = 'menu'; // menu | playing | over
  var timeLeft = 45, score = 0, caught = 0, streak = 0, lastCatchAt = -10, elapsed = 0;
  var goldenTimer = 8, goldenLizard = null, spawnQueue = 0;

  var LIZ_COLORS = {
    body: '#2B6E38', light: '#49B85E', dark: '#143A1C', belly: '#B9E0A8',
    gold: '#C58B2B', goldLight: '#E4AE52', goldDark: '#7A5316'
  };

  // статичная трава и камушки — детерминированно
  var decor = [];
  (function () {
    var seed = 20261223;
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    for (var i = 0; i < 90; i++) {
      decor.push({ x: 20 + rnd() * (W - 40), y: 20 + rnd() * (H - 40), s: 0.6 + rnd() * 0.8, t: rnd() < 0.75 ? 'grass' : 'stone', a: rnd() });
    }
  })();

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }

  function randomFarPoint(minFromHero, pad) {
    pad = pad || 60;
    for (var i = 0; i < 40; i++) {
      var x = pad + Math.random() * (W - pad * 2);
      var y = pad + Math.random() * (H - pad * 2);
      if (dist(x, y, hero.x, hero.y) > minFromHero) return { x: x, y: y };
    }
    return { x: Math.random() * W, y: Math.random() * H };
  }

  function makeLizard(golden) {
    var p = randomFarPoint(230, 54);
    return {
      x: p.x, y: p.y, vx: 0, vy: 0,
      tx: p.x, ty: p.y, retarget: Math.random() * 1.6,
      r: 17, golden: !!golden, alive: true, spawn: 0, phase: Math.random() * 6.28,
      speed: (golden ? 225 : 148 + Math.random() * 34), flip: 1
    };
  }

  function spawnLizard(golden) {
    var l = makeLizard(golden);
    lizards.push(l);
    if (golden) goldenLizard = l;
    return l;
  }

  function resetGame() {
    hero.x = W / 2; hero.y = H / 2 + 30; hero.vx = 0; hero.vy = 0; hero.dir = 1; hero.dash = 0; hero.dashCd = 0;
    lizards = []; particles = []; goldenLizard = null; spawnQueue = 0;
    timeLeft = 45; score = 0; caught = 0; streak = 0; lastCatchAt = -10; elapsed = 0;
    goldenTimer = 9;
    for (var i = 0; i < 5; i++) spawnLizard(false);
    updateHud();
  }

  function updateHud() {
    if (hudScore) hudScore.textContent = String(score);
    if (hudTime) hudTime.textContent = Math.max(0, Math.ceil(timeLeft)) + ' с';
    if (hudStreak) hudStreak.textContent = String(streak);
    if (hudBest) hudBest.textContent = String(Math.max(best, score));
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
    resetGame();
    state = 'playing';
    if (overlay) overlay.hidden = true;
    if (statusEl) statusEl.textContent = 'Гойда! Ящеры уже в бегах.';
    lastFrame = 0;
    if (!rafRunning) { rafRunning = true; requestAnimationFrame(loop); }
  }

  function endGame() {
    if (state !== 'playing') return;
    state = 'over';
    // засчитать пойманных в общий счётчик сайта
    if (caught > 0) {
      var cur = Number(storeGet(KEY_SITE_LIZARDS, 0)) || 0;
      storeSet(KEY_SITE_LIZARDS, cur + caught);
    }
    sfxEnd();
    showOverlay('over');
    if (statusEl) statusEl.textContent = 'Погоня окончена. Ящеров в своде прибавилось.';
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
    whoosh();
    burst(hero.x, hero.y, '#E4AE52', 8);
  }

  function burst(x, y, color, n) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.283, sp = 60 + Math.random() * 200;
      particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.5 + Math.random() * 0.3, max: 0.8, color: color, r: 2 + Math.random() * 3, kind: 'spark' });
    }
  }
  function floatText(x, y, text, color) {
    particles.push({ x: x, y: y, vx: 0, vy: -46, life: 0.9, max: 0.9, color: color || '#B8211A', text: text, kind: 'text', size: 24 });
  }

  /* ---------- Обновление ---------- */
  var lastFrame = 0, rafRunning = false;

  function update(dt) {
    elapsed += dt;
    timeLeft -= dt;
    if (timeLeft <= 0) { timeLeft = 0; updateHud(); endGame(); return; }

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
      if (Math.random() < 0.5) burst(hero.x - hero.vx * 0.02, hero.y - hero.vy * 0.02, '#C58B2B', 1);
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
    hero.y = clamp(hero.y, hero.r + 8, H - hero.r - 8);
    if (Math.abs(hero.vx) > 12) hero.dir = hero.vx >= 0 ? 1 : -1;

    // --- сложность ---
    var lvl = elapsed / 15;
    var wantCount = Math.min(9, 5 + Math.floor(lvl));

    // --- золотой ящер ---
    goldenTimer -= dt;
    if (goldenTimer <= 0 && !goldenLizard && state === 'playing') {
      goldenTimer = 11 + Math.random() * 3;
      var g = spawnLizard(true);
      g.ttl = 6.5;
    }
    if (goldenLizard) {
      goldenLizard.ttl -= dt;
      if (goldenLizard.ttl <= 0 && goldenLizard.alive) {
        goldenLizard.golden = false; goldenLizard.speed = 170; goldenLizard = null;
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
        // бежим от богатыря + немного вбок, чтобы было интереснее
        var fx = l.x - hero.x, fy = l.y - hero.y;
        var fl = Math.sqrt(fx * fx + fy * fy) || 1;
        var side = (l.phase % 2 < 1 ? 1 : -1) * 0.35;
        wantX = fx / fl - fy / fl * side;
        wantY = fy / fl + fx / fl * side;
      } else if (l.retarget <= 0) {
        l.retarget = 1.1 + Math.random() * 1.6;
        l.tx = 50 + Math.random() * (W - 100);
        l.ty = 50 + Math.random() * (H - 100);
        wantX = l.tx - l.x; wantY = l.ty - l.y;
      } else {
        wantX = l.tx - l.x; wantY = l.ty - l.y;
      }
      // от краёв — в центр
      var edge = 46;
      if (l.x < edge) wantX += (edge - l.x) / edge;
      if (l.x > W - edge) wantX -= (l.x - (W - edge)) / edge;
      if (l.y < edge) wantY += (edge - l.y) / edge;
      if (l.y > H - edge) wantY -= (l.y - (H - edge)) / edge;

      var wl = Math.sqrt(wantX * wantX + wantY * wantY) || 1;
      var sp2 = l.speed * (flee ? 1.12 : 0.75) + lvl * 12;
      var vx2 = wantX / wl * sp2, vy2 = wantY / wl * sp2;
      var lerp = 1 - Math.pow(0.004, dt);
      l.vx += (vx2 - l.vx) * lerp; l.vy += (vy2 - l.vy) * lerp;
      l.x += l.vx * dt; l.y += l.vy * dt;
      l.x = clamp(l.x, 30, W - 30); l.y = clamp(l.y, 30, H - 30);
      if (Math.abs(l.vx) > 8) l.flip = l.vx > 0 ? 1 : -1;

      // --- поимка ---
      if (dh < hero.r + l.r - 3) {
        var golden = l.golden;
        var now = elapsed;
        if (now - lastCatchAt < 1.7) streak += 1; else streak = 0;
        lastCatchAt = now;
        var gain = (golden ? 3 : 1) + Math.min(3, streak);
        score += gain; caught += 1;
        burst(l.x, l.y, golden ? '#E4AE52' : '#49B85E', golden ? 16 : 9);
        floatText(l.x, l.y - 14, (streak >= 1 ? '×' + (streak + 1) + ' ' : '') + 'ГОЙДА! +' + gain, golden ? '#C58B2B' : '#B8211A');
        sfxCatch(golden);
        if (golden) { goldenLizard = null; l.golden = false; l.speed = 168; }
        l.alive = false; l.spawn = 0.45;
        spawnQueue = 0.45;
        updateHud();
      }
    }
    // добираем до нужного количества
    var aliveCount = 0;
    for (var k = 0; k < lizards.length; k++) if (lizards[k].alive) aliveCount++;
    if (aliveCount < wantCount) { spawnLizard(false); aliveCount++; }
    // убираем лишних мёртвых, если слишком много
    if (lizards.length > 12) {
      lizards = lizards.filter(function (x) { return x.alive || x.golden; });
    }

    // --- частицы ---
    for (var p = particles.length - 1; p >= 0; p--) {
      var pt = particles[p];
      pt.life -= dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      if (pt.kind === 'spark') { pt.vy += 180 * dt; pt.vx *= 0.98; }
      if (pt.life <= 0) particles.splice(p, 1);
    }
    updateHud();
  }

  function respawnLizard(l) {
    var p = randomFarPoint(230, 54);
    l.x = p.x; l.y = p.y; l.vx = 0; l.vy = 0; l.alive = true; l.spawn = 0;
    l.tx = p.x; l.ty = p.y; l.retarget = Math.random() * 1.4;
    l.phase = Math.random() * 6.28;
    if (!l.golden) l.speed = 148 + Math.random() * 34;
  }

  /* ---------- Рисование ---------- */
  function drawBackground() {
    // пергаментное поле
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#F0E1C0');
    g.addColorStop(1, '#E4CFA6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Байкал — полоса воды внизу
    ctx.fillStyle = '#164F6E';
    ctx.beginPath();
    ctx.moveTo(0, H - 64);
    for (var x = 0; x <= W; x += 40) {
      var y = H - 64 + Math.sin(x * 0.012 + 1.2) * 10 + Math.sin(x * 0.031) * 4;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
    // волны
    ctx.strokeStyle = 'rgba(244,233,210,.5)';
    ctx.lineWidth = 2;
    for (var w = 0; w < 3; w++) {
      ctx.beginPath();
      for (var xw = 0; xw <= W; xw += 18) {
        var yw = H - 44 + w * 14 + Math.sin(xw * 0.03 + w * 1.7 + elapsed * 1.5) * 3;
        if (xw === 0) ctx.moveTo(xw, yw); else ctx.lineTo(xw, yw);
      }
      ctx.stroke();
    }
    // берег
    ctx.strokeStyle = '#C58B2B'; ctx.lineWidth = 3;
    ctx.beginPath();
    for (var xb = 0; xb <= W; xb += 40) {
      var yb = H - 64 + Math.sin(xb * 0.012 + 1.2) * 10 + Math.sin(xb * 0.031) * 4;
      if (xb === 0) ctx.moveTo(xb, yb); else ctx.lineTo(xb, yb);
    }
    ctx.stroke();

    // трава и камушки
    for (var i = 0; i < decor.length; i++) {
      var d = decor[i];
      if (d.y > H - 72) continue;
      if (d.t === 'stone') {
        ctx.fillStyle = 'rgba(91,74,60,.25)';
        ctx.beginPath(); ctx.ellipse(d.x, d.y, 5 * d.s, 3 * d.s, d.a, 0, 6.283); ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(45,122,70,.34)';
        ctx.lineWidth = 1.6 * d.s;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - 4 * d.s, d.y - 7 * d.s);
        ctx.moveTo(d.x, d.y); ctx.lineTo(d.x + 1 * d.s, d.y - 9 * d.s);
        ctx.moveTo(d.x, d.y); ctx.lineTo(d.x + 5 * d.s, d.y - 6 * d.s);
        ctx.stroke();
      }
    }
    // рамка-лубок
    ctx.strokeStyle = 'rgba(30,23,18,.55)';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, W - 6, H - 6);
  }

  function drawHero() {
    var x = hero.x, y = hero.y, d = hero.dir;
    // тень
    ctx.fillStyle = 'rgba(30,23,18,.18)';
    ctx.beginPath(); ctx.ellipse(x, y + 20, 24, 9, 0, 0, 6.283); ctx.fill();

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(d, 1);

    // ноги-сапоги
    ctx.fillStyle = '#3A2A1C';
    ctx.beginPath(); ctx.ellipse(-9, 16, 8, 5, 0, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.ellipse(9, 16, 8, 5, 0, 0, 6.283); ctx.fill();

    // тело — красная рубаха
    ctx.fillStyle = '#B8211A';
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(0, 4, 16, 19, 0, 0, 6.283); ctx.fill(); ctx.stroke();
    // вышивка
    ctx.strokeStyle = '#F4E9D2'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-6, 15); ctx.lineTo(6, 15); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-6, 10); ctx.lineTo(6, 10); ctx.stroke();

    // голова
    ctx.fillStyle = '#E8C39E';
    ctx.beginPath(); ctx.arc(0, -17, 11, 0, 6.283); ctx.fill(); ctx.stroke();
    // борода
    ctx.fillStyle = '#F2E8D5';
    ctx.beginPath(); ctx.moveTo(-9, -12); ctx.quadraticCurveTo(0, 2, 9, -12); ctx.quadraticCurveTo(0, -6, -9, -12); ctx.fill();
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 1.4; ctx.stroke();
    // шлем
    ctx.fillStyle = '#C58B2B';
    ctx.beginPath(); ctx.arc(0, -21, 12, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -33); ctx.lineTo(0, -43); ctx.stroke();
    ctx.fillStyle = '#C58B2B';
    ctx.beginPath(); ctx.arc(0, -43, 3, 0, 6.283); ctx.fill();
    // глаз
    ctx.fillStyle = '#1E1712';
    ctx.beginPath(); ctx.arc(5, -18, 1.7, 0, 6.283); ctx.fill();

    // щит с коловратом
    ctx.fillStyle = '#164F6E';
    ctx.strokeStyle = '#1E1712'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(-15, 4, 11, 0, 6.283); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#E4AE52'; ctx.lineWidth = 1.8;
    for (var a = 0; a < 4; a++) {
      var ang = a * Math.PI / 2 + 0.4;
      ctx.beginPath(); ctx.moveTo(-15, 4); ctx.lineTo(-15 + Math.cos(ang) * 8, 4 + Math.sin(ang) * 8); ctx.stroke();
    }

    // ухват (палка с рогатиной) в правой руке
    ctx.strokeStyle = '#5B4A3C'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(16, 6); ctx.lineTo(28, -20); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(28, -20); ctx.lineTo(24, -27); ctx.moveTo(28, -20); ctx.lineTo(33, -25); ctx.stroke();

    ctx.restore();

    // рывок — дуга
    if (hero.dash > 0) {
      ctx.strokeStyle = 'rgba(228,174,82,.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 30 + (0.17 - hero.dash) * 120, 0, 6.283); ctx.stroke();
    }
    // кулдаун рывка — индикатор под героем
    if (hero.dashCd > 0) {
      var p = 1 - hero.dashCd / 1.05;
      ctx.strokeStyle = '#C58B2B'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y + 27, 12, -Math.PI / 2, -Math.PI / 2 + p * 6.283); ctx.stroke();
    }
  }

  function drawLizard(l) {
    var x = l.x, y = l.y;
    var spawnScale = l.spawn > 0 ? clamp(1 - l.spawn / 0.45, 0.2, 1) : 1;
    var col = l.golden ? LIZ_COLORS.gold : LIZ_COLORS.body;
    var colL = l.golden ? LIZ_COLORS.goldLight : LIZ_COLORS.light;
    var colD = l.golden ? LIZ_COLORS.goldDark : LIZ_COLORS.dark;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(l.flip * spawnScale, spawnScale);
    if (l.golden) {
      ctx.shadowColor = 'rgba(228,174,82,.9)';
      ctx.shadowBlur = 14;
    }
    // тень
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(30,23,18,.16)';
    ctx.beginPath(); ctx.ellipse(0, 16, 20, 7, 0, 0, 6.283); ctx.fill();

    // хвост — волна
    ctx.strokeStyle = colD; ctx.lineWidth = 6; ctx.lineCap = 'round';
    var wag = Math.sin(l.phase) * 4;
    ctx.beginPath();
    ctx.moveTo(-12, 4);
    ctx.quadraticCurveTo(-26, 6 + wag, -34, -2 + wag * 0.6);
    ctx.quadraticCurveTo(-40, -8, -36, -12);
    ctx.stroke();

    // лапы
    ctx.strokeStyle = colD; ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-6, 9); ctx.lineTo(-12, 17);
    ctx.moveTo(8, 9); ctx.lineTo(14, 17);
    ctx.moveTo(10, -5); ctx.lineTo(18, -2);
    ctx.stroke();

    // тело
    ctx.fillStyle = col;
    ctx.strokeStyle = '#143A1C'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(0, 2, 18, 12, -0.12, 0, 6.283); ctx.fill(); ctx.stroke();
    // брюхо
    ctx.fillStyle = colL;
    ctx.beginPath(); ctx.ellipse(2, 6, 11, 5, -0.1, 0, 6.283); ctx.fill();
    // спинные зубцы
    ctx.fillStyle = colD;
    for (var i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 5 - 2, -6); ctx.lineTo(i * 5, -12); ctx.lineTo(i * 5 + 2, -6); ctx.closePath(); ctx.fill();
    }
    // голова
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.ellipse(17, -4, 10, 7, -0.2, 0, 6.283); ctx.fill(); ctx.stroke();
    // глаз
    ctx.fillStyle = '#F4E9D2';
    ctx.beginPath(); ctx.arc(21, -6, 3, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#1E1712';
    ctx.beginPath(); ctx.arc(22, -6, 1.5, 0, 6.283); ctx.fill();
    // пасть
    ctx.strokeStyle = '#143A1C'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(25, -2); ctx.lineTo(21, 0); ctx.stroke();

    ctx.restore();

    // «!» над убегающим ящером
    if (l.alive && dist(l.x, l.y, hero.x, hero.y) < 170) {
      ctx.fillStyle = '#B8211A';
      ctx.font = '900 18px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', l.x, l.y - 30);
    }
  }

  function drawParticles() {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var alpha = Math.max(0, p.life / p.max);
      if (p.kind === 'text') {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.font = '900 ' + (p.size || 22) + 'px "Russo One", Georgia, serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#F4E9D2'; ctx.lineWidth = 4;
        ctx.strokeText(p.text, p.x, p.y);
        ctx.fillText(p.text, p.x, p.y);
      } else {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    drawBackground();
    // сортируем по y, чтобы ящеры и богатырь перекрывались естественно
    var drawables = lizards.filter(function (l) { return l.alive; }).slice();
    drawables.push(hero);
    drawables.sort(function (a, b) { return a.y - b.y; });
    for (var i = 0; i < drawables.length; i++) {
      if (drawables[i] === hero) drawHero(); else drawLizard(drawables[i]);
    }
    drawParticles();

    if (state === 'menu') {
      // лёгкая подсказка на поле
      ctx.fillStyle = 'rgba(30,23,18,.1)';
      ctx.fillRect(0, 0, W, H);
    }
  }

  function loop(ts) {
    if (state === 'playing') {
      if (!lastFrame) lastFrame = ts;
      var dt = Math.min(0.05, (ts - lastFrame) / 1000);
      lastFrame = ts;
      update(dt);
      draw();
      requestAnimationFrame(loop);
    } else {
      rafRunning = false;
      draw();
    }
  }

  /* ---------- Ввод ---------- */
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

  function toWorld(e) {
    var r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (state !== 'playing') return;
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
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
  draw();

  // отладочный доступ (для проверок в браузере)
  window.__lizardGame = {
    start: startGame, dash: dash,
    state: function () { return state; },
    score: function () { return score; },
    caught: function () { return caught; },
    time: function () { return timeLeft; },
    getHero: function () { return hero; },
    getLizards: function () { return lizards; }
  };
})();
