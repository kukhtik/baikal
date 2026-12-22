/* РУСт 0.2 «Байкал» — живой Лицевой Летописный Свод.
   Интерпретатор живёт в rust.js (window.RustRus); здесь — вся обвязка:
   Печь, звук, физика коловратов, курсор, Род, Палата, Байкал, Бестиарий, Летопись, ГОЙДА. */
(function () {
  'use strict';

  var RR = window.RustRus || null;
  var root = document.documentElement;

  function $(sel, r) { return (r || document).querySelector(sel); }
  function $$(sel, r) { return Array.prototype.slice.call((r || document).querySelectorAll(sel)); }

  var store = {
    get: function (k, d) {
      try {
        var v = window.localStorage.getItem(k);
        return v === null ? d : JSON.parse(v);
      } catch (e) { return d; }
    },
    set: function (k, v) {
      try { window.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* привате не страшно */ }
    }
  };

  var mqReduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = !!(mqReduced && mqReduced.matches);
  if (mqReduced) {
    var onReducedChange = function (e) { reduced = e.matches; };
    if (mqReduced.addEventListener) mqReduced.addEventListener('change', onReducedChange);
    else if (mqReduced.addListener) mqReduced.addListener(onReducedChange);
  }

  var KEY = {
    theme: 'rust-rus:theme:v1',
    forge: 'rust-rus:forge:v1',
    lizards: 'rust-rus:lizards:v1',
    goyda: 'rust-rus:goyda:v1',
    letopis: 'rust-rus:letopis:v1'
  };

  function escHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ============================================================
     ЗВУК: WebAudio-эффекты + ленивый MP3-рейв + дрон-подстраховка
     ============================================================ */
  var Sound = (function () {
    var MASTER = 0.24, DUCK = 0.07;
    var ctx = null, master = null;
    var musicEl = null, musicBase = MASTER, musicDuckTimer = null, musicDucked = false;
    var drone = null, droneGain = null, droneDucked = false;
    var on = false;

    function ensureCtx() {
      if (ctx) { if (ctx.state === 'suspended' && ctx.resume) ctx.resume(); return ctx; }
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      return ctx;
    }

    function ramp(param, to, t) {
      var now = ctx.currentTime;
      try { param.cancelScheduledValues(now); param.setValueAtTime(param.value, now); param.linearRampToValueAtTime(to, now + t); }
      catch (e) { param.value = to; }
    }

    function noiseBuffer(dur) {
      var sr = ctx.sampleRate;
      var buf = ctx.createBuffer(1, Math.max(1, Math.floor(sr * dur)), sr);
      var d = buf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return buf;
    }

    function envGain(peak, dur, t0) {
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      return g;
    }

    function tone(type, f0, f1, dur, peak, delay) {
      var t = ctx.currentTime + (delay || 0);
      var o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      var g = envGain(peak, dur, t);
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + dur + 0.05);
    }

    function noise(dur, type, freq, q, peak, delay, freqEnd) {
      var t = ctx.currentTime + (delay || 0);
      var src = ctx.createBufferSource();
      src.buffer = noiseBuffer(dur + 0.05);
      var f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.setValueAtTime(freq, t);
      if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
      f.Q.value = q || 1;
      var g = envGain(peak, dur, t);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t); src.stop(t + dur + 0.06);
    }

    function startDrone() {
      if (drone || !ctx) return;
      droneGain = ctx.createGain();
      droneGain.gain.value = 0.5;
      droneGain.connect(master);
      drone = { gain: droneGain, stop: function () {} };
      var filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 620;
      filt.Q.value = 0.7;
      filt.connect(droneGain);
      var freqs = [98, 146.8, 196, 293.7];
      for (var i = 0; i < freqs.length; i++) {
        var o = ctx.createOscillator();
        o.type = i % 2 ? 'triangle' : 'sawtooth';
        o.frequency.value = freqs[i];
        var g = ctx.createGain();
        g.gain.value = i === 3 ? 0.05 : 0.12;
        o.connect(g); g.connect(filt);
        o.start();
        var lfo = ctx.createOscillator();
        lfo.frequency.value = 0.11 + i * 0.07;
        var lg = ctx.createGain();
        lg.gain.value = 0.03;
        lfo.connect(lg); lg.connect(g.gain);
        lfo.start();
      }
    }

    function startMusic() {
      if (musicEl) {
        var p0 = musicEl.play();
        if (p0 && p0.catch) p0.catch(function () {});
        return;
      }
      var el;
      try { el = document.getElementById('bgMusic') || new Audio(); } catch (e) { startDrone(); return; }
      el.loop = true;
      el.volume = 0;
      el.addEventListener('error', function () {
        if (musicEl === el) musicEl = null;
        startDrone();
      }, { once: true });
      el.src = 'assets/audio/slavic-bg.mp3';
      musicEl = el;
      var p = el.play();
      if (p && p.catch) {
        p.catch(function () { if (musicEl === el && el.error) { musicEl = null; startDrone(); } });
      }
      // плавный fade-in 500 мс до 0.24
      var v = 0;
      var iv = window.setInterval(function () {
        if (musicEl !== el) { window.clearInterval(iv); return; }
        v = Math.min(musicBase, v + musicBase / 25);
        try { el.volume = musicDucked ? Math.min(v, DUCK) : v; } catch (e) {}
        if (v >= musicBase) window.clearInterval(iv);
      }, 20);
    }

    function duck() {
      if (!on) return;
      var hasMusic = musicEl && !musicEl.paused;
      if (hasMusic) {
        musicDucked = true;
        try { musicEl.volume = DUCK; } catch (e) {}
        window.clearTimeout(musicDuckTimer);
        musicDuckTimer = window.setTimeout(function () {
          musicDucked = false;
          if (musicEl) { try { musicEl.volume = musicBase; } catch (e) {} }
        }, 600);
      } else if (drone && droneGain) {
        droneDucked = true;
        ramp(droneGain.gain, 0.14, 0.08);
        window.clearTimeout(musicDuckTimer);
        musicDuckTimer = window.setTimeout(function () {
          droneDucked = false;
          if (droneGain) ramp(droneGain.gain, 0.5, 0.2);
        }, 600);
      }
    }

    function ready() {
      if (!on) return false;
      return !!ensureCtx();
    }

    function playHammer() {
      if (!ready()) return;
      duck();
      var t = ctx.currentTime;
      tone('sine', 170, 52, 0.16, 0.5, 0);
      [1870, 2510, 3190, 4230].forEach(function (f, i) {
        tone(i % 2 ? 'triangle' : 'square', f * (1 + (Math.random() - 0.5) * 0.02), f, 0.34 + i * 0.05, 0.065 / (i + 1), 0);
      });
      noise(0.08, 'bandpass', 2800, 1.1, 0.24, 0, 1800);
      void t;
    }

    function playCoin() {
      if (!ready()) return;
      tone('sine', 2637, 2637, 0.22, 0.16, 0);
      tone('triangle', 3520, 3520, 0.16, 0.08, 0.01);
      tone('sine', 1319, 1319, 0.26, 0.1, 0.02);
    }

    function playWater() {
      if (!ready()) return;
      noise(0.4, 'bandpass', 620, 0.9, 0.3, 0, 1500);
      tone('sine', 420, 260, 0.2, 0.05, 0.02);
    }

    function playBell() {
      if (!ready()) return;
      tone('sine', 196, 196, 1.5, 0.3, 0);
      tone('sine', 392, 392, 1.2, 0.15, 0.01);
      tone('triangle', 588, 588, 0.9, 0.09, 0.015);
      tone('sine', 784, 784, 0.7, 0.05, 0.02);
    }

    function playHiss() {
      if (!ready()) return;
      noise(0.36, 'highpass', 3000, 0.8, 0.16, 0, 4200);
      noise(0.3, 'bandpass', 4800, 2.5, 0.1, 0.02, 3600);
    }

    function playRaid() {
      if (!ready()) return;
      duck();
      var a;
      try { a = new Audio('assets/audio/lizard-raid.mp3'); } catch (e) { playHiss(); return; }
      a.volume = 0.55;
      var p = a.play();
      if (p && p.catch) p.catch(function () { playHiss(); });
    }

    function toggle() {
      on = !on;
      var btn = $('#soundToggle');
      if (btn) {
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.textContent = on ? 'Рейв: Вкл' : 'Звук: Выкл';
      }
      if (on) {
        if (!ensureCtx()) return;
        ramp(master.gain, MASTER, 0.5);
        startMusic();
        playCoin();
      } else {
        if (master) ramp(master.gain, 0, 0.2);
        if (musicEl) { try { musicEl.pause(); } catch (e) {} }
        if (droneGain) ramp(droneGain.gain, 0.0001, 0.15);
      }
    }

    return {
      toggle: toggle, isOn: function () { return on; },
      playHammer: playHammer, playCoin: playCoin, playWater: playWater,
      playBell: playBell, playHiss: playHiss, playRaid: playRaid, duck: duck
    };
  })();

  /* ============================================================
     ТЕМА
     ============================================================ */
  var themeToggle = $('#themeToggle');
  function applyTheme(t) {
    var night = t === 'night';
    root.dataset.theme = night ? 'night' : 'beresta';
    if (themeToggle) {
      themeToggle.textContent = night ? 'Ночь' : 'Береста';
      themeToggle.setAttribute('aria-pressed', night ? 'true' : 'false');
      themeToggle.setAttribute('aria-label', night ? 'Тема: Ночь. Переключить на Бересту' : 'Тема: Береста. Переключить на Ночь');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', night ? '#08171F' : '#F4E9D2');
  }
  applyTheme(store.get(KEY.theme, 'beresta') === 'night' ? 'night' : 'beresta');
  if (themeToggle) {
    themeToggle.addEventListener('click', function () {
      var next = root.dataset.theme === 'night' ? 'beresta' : 'night';
      applyTheme(next);
      store.set(KEY.theme, next);
      if (window.__baikalDirty) window.__baikalDirty();
    });
  }

  /* ============================================================
     КУРСОР-КОЛОВРАТ (живой оверлей поверх нативного CSS-курсора)
     ============================================================ */
  var Cursor = (function () {
    var noop = { tick: function () {}, active: false };
    var fine = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
    var el = $('#solarCursor');
    if (!fine || !el) { root.dataset.customCursor = 'off'; return noop; }
    root.dataset.customCursor = 'on';
    var x = window.innerWidth / 2, y = window.innerHeight / 2;
    var cx = x, cy = y, angle = 0, scale = 1, targetScale = 1;
    var lastX = x, lastY = y, lastT = performance.now(), seen = false, overText = false;
    var CLICKABLE = 'a, button, [role="tab"], [role="button"], input[type="range"], .coin, .bestiary-card';

    window.addEventListener('mousemove', function (e) {
      x = e.clientX; y = e.clientY;
      var now = performance.now();
      var dt = Math.max(8, now - lastT);
      lastT = now;
      var dx = x - lastX, dy = y - lastY;
      lastX = x; lastY = y;
      var speed = Math.sqrt(dx * dx + dy * dy) / dt * 16;
      if (!reduced) angle += Math.min(42, speed * 2.2);
      var t = e.target;
      var inField = !!(t && t.closest && t.closest('textarea, input[type="text"], input[type="number"]'));
      if (inField !== overText) { overText = inField; el.classList.toggle('is-over-text', overText); }
      var golden = !!(t && t.closest && t.closest(CLICKABLE));
      el.classList.toggle('is-golden', golden);
      targetScale = golden ? 1.25 : 1;
      if (!seen) { seen = true; cx = x; cy = y; el.classList.add('is-on'); }
    }, { passive: true });

    window.addEventListener('mousedown', function (e) {
      if (reduced) return;
      angle += 120;
      burst(e.clientX, e.clientY);
      el.classList.add('is-pressed');
      window.setTimeout(function () { el.classList.remove('is-pressed'); }, 90);
    }, { passive: true });

    function burst(px, py) {
      for (var i = 0; i < 4; i++) {
        var s = document.createElement('span');
        s.className = 'cursor-spark';
        var a = (Math.PI * 2 * i) / 4 + Math.random() * 0.6;
        var dist = 18 + Math.random() * 16;
        s.style.left = (px - 3) + 'px';
        s.style.top = (py - 3) + 'px';
        s.style.setProperty('--dx', (Math.cos(a) * dist).toFixed(1) + 'px');
        s.style.setProperty('--dy', (Math.sin(a) * dist).toFixed(1) + 'px');
        document.body.appendChild(s);
        (function (node) { window.setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 560); })(s);
      }
    }

    return {
      active: true,
      tick: function () {
        if (reduced) return;
        cx += (x - cx) * 0.35;
        cy += (y - cy) * 0.35;
        scale += (targetScale - scale) * 0.25;
        el.style.transform = 'translate(' + cx.toFixed(1) + 'px,' + cy.toFixed(1) + 'px) rotate(' + angle.toFixed(1) + 'deg) scale(' + scale.toFixed(2) + ')';
      }
    };
  })();

  /* ============================================================
     СОЛЯРНАЯ ФИЗИКА: коловраты, обереги Печи, индикатор скролла
     ============================================================ */
  var Solar = (function () {
    var left = $('.bg-kolovrat--left'), right = $('.bg-kolovrat--right');
    var corners = $$('.pech-corner-sun');
    var indicator = $('#scrollKolovrat');
    var inertia = 0, lastY = window.pageYOffset || 0, cornerAngle = 0;
    var turbineUntil = 0, jamUntil = 0, jammed = false, turbined = false;
    var op = 0.14, inited = false;

    function turbine() { if (reduced) return; turbineUntil = performance.now() + 600; }
    function jam() { if (reduced) return; jamUntil = performance.now() + 500; }

    function tick(now) {
      if (reduced) return;
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;
      var dy = y - lastY;
      lastY = y;
      inertia = inertia * 0.92 + dy * 1.1;
      var angle = y * 0.18 + inertia;
      if (left) left.style.transform = 'rotate(' + angle.toFixed(2) + 'deg)';
      if (right) right.style.transform = 'rotate(' + (-angle).toFixed(2) + 'deg)';
      var target = Math.min(0.26, 0.14 + Math.abs(inertia) * 0.0016);
      op += (target - op) * 0.12;
      if (left) left.style.opacity = op.toFixed(3);
      if (right) right.style.opacity = op.toFixed(3);
      if (indicator) {
        var max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        var prog = Math.max(0, Math.min(1, y / max));
        indicator.style.transform = 'rotate(' + (prog * 1080).toFixed(1) + 'deg)';
      }
      var step = 0.25;
      if (jamUntil > now) {
        step = -18;
        if (!jammed) { jammed = true; corners.forEach(function (c) { c.classList.add('is-jammed'); }); }
      } else {
        if (jammed) { jammed = false; corners.forEach(function (c) { c.classList.remove('is-jammed'); }); turbineUntil = now + 320; }
        if (turbineUntil > now) {
          step = 12;
          if (!turbined) { turbined = true; corners.forEach(function (c) { c.classList.add('is-turbine'); }); }
        } else if (turbined) {
          turbined = false;
          corners.forEach(function (c) { c.classList.remove('is-turbine'); });
        }
      }
      cornerAngle += step;
      var tr = 'rotate(' + cornerAngle.toFixed(1) + 'deg)';
      for (var i = 0; i < corners.length; i++) corners[i].style.transform = tr;
      if (!inited) inited = true;
    }

    return { tick: tick, turbine: turbine, jam: jam, isJammed: function () { return jammed; } };
  })();

  /* ============================================================
     ИСКРЫ КУЗНИ
     ============================================================ */
  var ForgeFx = (function () {
    var forge = $('#pech'), canvas = $('#pechSparks');
    var c2d = null, W = 0, H = 0, parts = [];

    function resize() {
      if (!canvas || !forge) return;
      var r = forge.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(10, Math.round(r.width));
      H = Math.max(10, Math.round(r.height));
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      c2d = canvas.getContext('2d');
      if (c2d) c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function spawn(n, cx, cy) {
      for (var i = 0; i < n; i++) {
        var a = Math.random() * Math.PI * 2;
        var v = 1.4 + Math.random() * 4.6;
        parts.push({
          x: cx, y: cy,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - 1.6,
          life: 26 + Math.random() * 26,
          max: 52,
          r: 1 + Math.random() * 2.2,
          gold: Math.random() > 0.35
        });
      }
    }

    function kick() {
      if (forge) {
        forge.classList.add('is-kovka');
        window.setTimeout(function () { forge.classList.remove('is-kovka'); }, 130);
      }
      Solar.turbine();
      if (reduced) return;
      spawn(20, W * 0.52, H * 0.5);
    }

    function jam() { Solar.jam(); }

    function tick() {
      if (!c2d) return;
      if (!parts.length) {
        if (canvas.__drawn) { c2d.clearRect(0, 0, W, H); canvas.__drawn = false; }
        return;
      }
      canvas.__drawn = true;
      c2d.clearRect(0, 0, W, H);
      for (var i = parts.length - 1; i >= 0; i--) {
        var p = parts[i];
        p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.vx *= 0.985; p.life -= 1;
        if (p.life <= 0 || p.y > H + 8) { parts.splice(i, 1); continue; }
        var alpha = Math.max(0, p.life / p.max);
        c2d.globalAlpha = Math.min(1, alpha * 1.4);
        c2d.fillStyle = p.gold ? '#E4AE52' : '#FF7A3D';
        c2d.beginPath();
        c2d.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        c2d.fill();
      }
      c2d.globalAlpha = 1;
    }

    if (forge && canvas) {
      resize();
      window.addEventListener('resize', resize);
    }
    return { tick: tick, kick: kick, jam: jam, resize: resize };
  })();

  /* ============================================================
     ЯЩЕР-ВРЕДИТЕЛЬ
     ============================================================ */
  var Lizard = (function () {
    var mob = $('#lizardMob'), bubble = $('#lizardBubble'), cnt = $('#lizardCount');
    var count = Number(store.get(KEY.lizards, 0)) || 0;
    if (cnt) cnt.textContent = count;
    var PHRASES = ['Ссс-отступы поставь!', 'Закинь import на 4 ГБ!', 'А где let и var?', 'Переключи раскладку!'];
    var phraseIdx = 0, lastShow = 0, visible = false, everShown = false, timer = null;
    if (!mob) return { show: function () {}, banish: function () {}, isVisible: function () { return false; } };

    function show(force) {
      if (visible) return;
      var now = Date.now();
      if (!force && now - lastShow < 8000) return;
      lastShow = now; visible = true; everShown = true;
      bubble.textContent = PHRASES[phraseIdx % PHRASES.length];
      phraseIdx++;
      bubble.classList.remove('is-flash');
      mob.classList.remove('is-banished');
      mob.classList.add('is-visible');
      mob.setAttribute('aria-hidden', 'false');
      Sound.playHiss();
    }

    function banish() {
      if (!visible) return;
      visible = false;
      mob.classList.remove('is-visible');
      mob.classList.add('is-banished');
      mob.setAttribute('aria-hidden', 'true');
      bubble.textContent = 'ИЗГНАН!';
      bubble.classList.add('is-flash');
      count += 1;
      store.set(KEY.lizards, count);
      if (cnt) cnt.textContent = count;
      Sound.playCoin();
      window.clearTimeout(timer);
      timer = window.setTimeout(function () { mob.classList.remove('is-banished'); }, 650);
    }

    mob.addEventListener('click', banish);
    window.setTimeout(function () { if (!everShown && !visible) show(true); }, 45000);
    return { show: show, banish: banish, isVisible: function () { return visible; } };
  })();

  /* ============================================================
     ПЕЧЬ: табы, редактор, радар латиницы, ковка
     ============================================================ */
  var EXAMPLES = (RR && RR.examples) ? RR.examples : [];
  var YASHCHER = {
    id: 'yashcher', tab: 'Ящерская повадка', file: 'ящерская_повадка.руст',
    note: 'Так пишут ящеры. Словарь латиницу зарубил, Печь не согласна.',
    code: 'вече {\n    print("привет");\n}'
  };
  var TAB_IDS = ['slava', 'schet', 'koli', 'bogatyr', 'druzhina', 'tverd', 'krivda', 'yashcher'];
  var currentTab = 'slava';

  function exampleById(id) {
    if (id === 'yashcher') return YASHCHER;
    for (var i = 0; i < EXAMPLES.length; i++) if (EXAMPLES[i].id === id) return EXAMPLES[i];
    return EXAMPLES[0] || YASHCHER;
  }

  var codeInput = $('#codeInput'), codeHighlight = $('#codeHighlight'), lineNumbers = $('#lineNumbers');
  var pechOutput = $('#pechOutput'), verdictEl = $('#pechVerdict'), stampEl = $('#pechStamp');
  var latinRadar = $('#latinRadar');
  var forgeCount = Number(store.get(KEY.forge, 0)) || 0;
  var forgeCountEl = $('#forgeCount');
  if (forgeCountEl) forgeCountEl.textContent = forgeCount;

  var KEYWORDS = {
    'вече': 1, 'род': 1, 'твердь': 1, 'целина': 1, 'дружина': 1, 'слово': 1,
    'коли': 1, 'отнюдь': 1, 'покуда': 1, 'для': 1, 'от': 1, 'до': 1, 'шаг': 1,
    'стоп': 1, 'дальше': 1, 'вернуть': 1, 'правда': 1, 'кривда': 1, 'не': 1,
    'и': 1, 'или': 1, 'ничто': 1
  };
  var BUILTINS = { 'молвить': 1, 'гойда': 1, 'отдать': 1, 'длина': 1, 'добавить': 1, 'испить': 1 };
  var TOKEN_RE = /(\/\/[^\n]*|"[^"\n]*"|'[^'\n]*'|[A-Za-zА-Яа-яЁё_][A-Za-zА-Яа-яЁё0-9_]*|\d+(?:\.\d+)?)/g;

  function highlight(code) {
    var out = '', last = 0, m;
    TOKEN_RE.lastIndex = 0;
    while ((m = TOKEN_RE.exec(code))) {
      if (m.index > last) out += escHtml(code.slice(last, m.index));
      var tok = m[0], cls = '';
      if (tok.slice(0, 2) === '//') cls = 'tok-com';
      else if (tok.charAt(0) === '"' || tok.charAt(0) === "'") cls = 'tok-str';
      else if (/^\d/.test(tok)) cls = 'tok-num';
      else if (/[A-Za-z]/.test(tok)) cls = 'tok-latin';
      else if (BUILTINS[tok]) cls = 'tok-builtin';
      else if (KEYWORDS[tok]) cls = 'tok-kw';
      out += cls ? '<span class="' + cls + '">' + escHtml(tok) + '</span>' : escHtml(tok);
      last = m.index + tok.length;
    }
    if (last < code.length) out += escHtml(code.slice(last));
    if (/\n$/.test(code)) out += ' ';
    return out;
  }

  function syncScroll() {
    if (!codeInput) return;
    if (codeHighlight) { codeHighlight.scrollTop = codeInput.scrollTop; codeHighlight.scrollLeft = codeInput.scrollLeft; }
    if (lineNumbers) lineNumbers.scrollTop = codeInput.scrollTop;
  }

  function syncEditor() {
    if (!codeInput) return;
    var code = codeInput.value;
    if (codeHighlight) codeHighlight.innerHTML = highlight(code);
    if (lineNumbers) {
      var lines = code.split('\n').length, nums = '';
      for (var i = 1; i <= lines; i++) nums += i + (i < lines ? '\n' : '');
      lineNumbers.textContent = nums;
    }
    syncScroll();
  }

  function checkLatin() {
    if (!codeInput) return;
    var has = /[A-Za-z]/.test(codeInput.value);
    if (latinRadar) latinRadar.hidden = !has;
    if (has) Lizard.show(false);
  }

  function setChecks(res) {
    var c = (res && res.checks) || { rod: true, sovest: false, lizards: 0 };
    var rod = $('#chkRod'), sov = $('#chkSovest'), slov = $('#chkSlovar');
    if (rod) rod.dataset.state = c.rod ? 'ok' : 'bad';
    if (sov) sov.dataset.state = c.sovest ? 'ok' : 'bad';
    if (slov) slov.dataset.state = (c.lizards === 0) ? 'ok' : 'bad';
  }

  function clearPechMarks() {
    if (stampEl) stampEl.innerHTML = '';
    if (verdictEl) verdictEl.hidden = true;
  }

  function setTab(id) {
    var ex = exampleById(id);
    currentTab = id;
    $$('.pech-tabs .tab').forEach(function (t) {
      var on = t.dataset.tab === id;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) t.setAttribute('tabindex', '0'); else t.setAttribute('tabindex', '-1');
    });
    var pane = $('#pechEditorPane');
    if (pane && $('#tab-' + id)) pane.setAttribute('aria-labelledby', 'tab-' + id);
    if (codeInput) {
      codeInput.value = ex.code;
      codeInput.scrollTop = 0; codeInput.scrollLeft = 0;
      syncEditor();
    }
    clearPechMarks();
    if (pechOutput) {
      pechOutput.className = '';
      pechOutput.textContent = ex.note || 'Печь ждёт.';
    }
    if (id === 'yashcher') Lizard.show(true);
    checkLatin();
  }

  function addLetopis(okFlag, line) {
    if (!window.Letopis) return;
    var ex = exampleById(currentTab);
    var lines = codeInput ? codeInput.value.split('\n').length : 0;
    window.Letopis.add(okFlag ? 'гойда' : 'кривда', ex.file, okFlag ? ('строк: ' + lines) : ('строка ' + (line || '?')));
  }

  function runCurrent() {
    if (!codeInput) return;
    var code = codeInput.value;
    var res;
    if (!RR) {
      res = { ok: false, output: [], error: 'Интерпретатор не загрузился: Печь остыла.', line: null, checks: { rod: true, sovest: false, lizards: 0 } };
    } else {
      try { res = RR.run(code); }
      catch (e) {
        res = { ok: false, output: [], error: 'Печь задымила: ' + (e && e.message ? e.message : String(e)), line: null, checks: { rod: true, sovest: false, lizards: 0 } };
      }
    }
    setChecks(res);
    var yash = !!(res.checks && res.checks.lizards > 0) || /Ящерская повадка/.test(String(res.error || ''));
    var html = '';
    var lines = (res.output || []).slice();

    if (res.ok) {
      html = lines.map(function (l) {
        return l === 'Гойда!' ? '<span class="out-hoyda">Гойда!</span>' : escHtml(l);
      }).join('\n');
      if (pechOutput) { pechOutput.className = 'is-ok'; pechOutput.innerHTML = html; }
      if (stampEl) stampEl.innerHTML = '';
      if (verdictEl) { verdictEl.hidden = false; verdictEl.textContent = 'Печь согласна. Ящеры против, но их не спрашивали.'; }
      forgeCount += 1;
      store.set(KEY.forge, forgeCount);
      if (forgeCountEl) forgeCountEl.textContent = forgeCount;
      Sound.playHammer();
      ForgeFx.kick();
      addLetopis(true, null);
    } else {
      var where = res.line ? ' (строка ' + res.line + ')' : '';
      lines.forEach(function (l) { html += escHtml(l) + '\n'; });
      html += '<span class="out-err">' + (yash ? '' : 'Кривда') + where + ': ' + escHtml(String(res.error || 'Печь не согласна')) + '</span>';
      if (pechOutput) { pechOutput.className = 'is-bad'; pechOutput.innerHTML = html; }
      if (verdictEl) verdictEl.hidden = true;
      if (yash) {
        if (stampEl) stampEl.innerHTML = '<img class="stamp-img stamp-yashcher" src="assets/img/stamp-yashcher.svg" alt="Ящерская повадка — словарь зарубил латиницу" width="320" height="96">';
        Sound.playHiss();
        ForgeFx.jam();
        Lizard.show(true);
      } else {
        if (stampEl) stampEl.innerHTML = '<img class="stamp-img stamp-krivda" src="assets/img/stamp-krivda.svg" alt="Кривда — Печь не согласна" width="280" height="96">';
        Sound.playHiss();
      }
      addLetopis(false, res.line);
    }
  }

  if (codeInput) {
    $$('.pech-tabs .tab').forEach(function (t) {
      t.addEventListener('click', function () { setTab(t.dataset.tab); });
      t.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var idx = TAB_IDS.indexOf(t.dataset.tab);
        var next = (idx + (e.key === 'ArrowRight' ? 1 : -1) + TAB_IDS.length) % TAB_IDS.length;
        var nt = $('#tab-' + TAB_IDS[next]);
        if (nt) { nt.focus(); setTab(TAB_IDS[next]); }
      });
    });

    codeInput.addEventListener('input', function () { syncEditor(); checkLatin(); });
    codeInput.addEventListener('scroll', syncScroll);
    codeInput.addEventListener('keydown', function (e) {
      if (e.key === 'Tab' && !e.shiftKey) {
        e.preventDefault();
        var s = codeInput.selectionStart, en = codeInput.selectionEnd;
        codeInput.value = codeInput.value.slice(0, s) + '    ' + codeInput.value.slice(en);
        codeInput.selectionStart = codeInput.selectionEnd = s + 4;
        syncEditor();
        checkLatin();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); runCurrent(); }
    });

    var runBtn = $('#runBtn');
    if (runBtn) runBtn.addEventListener('click', runCurrent);

    var ignite = $('#heroIgnite');
    if (ignite) ignite.addEventListener('click', function () {
      codeInput.focus();
      runCurrent();
    });

    var resetBtn = $('#resetBtn');
    if (resetBtn) resetBtn.addEventListener('click', function () {
      var ex = exampleById(currentTab);
      codeInput.value = ex.code;
      codeInput.scrollTop = 0; codeInput.scrollLeft = 0;
      syncEditor();
      clearPechMarks();
      if (latinRadar) latinRadar.hidden = !/[A-Za-z]/.test(codeInput.value);
    });

    var copyBtn = $('#copyBtn');
    if (copyBtn) copyBtn.addEventListener('click', function () {
      var text = codeInput.value, done = false;
      var finish = function (ok) {
        copyBtn.textContent = ok ? 'Скопировано' : 'Выдели и скопируй';
        window.setTimeout(function () { copyBtn.textContent = 'Скопировать'; }, 1500);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { finish(true); }, function () {
          try { codeInput.select(); done = document.execCommand('copy'); } catch (e) { done = false; }
          finish(!!done);
        });
      } else {
        try { codeInput.select(); done = document.execCommand('copy'); } catch (e) { done = false; }
        finish(!!done);
      }
    });

    var downloadBtn = $('#downloadBtn');
    if (downloadBtn) downloadBtn.addEventListener('click', function () {
      var ex = exampleById(currentTab);
      try {
        var blob = new Blob([codeInput.value], { type: 'text/plain;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = ex.file || 'твердь.руст';
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
      } catch (e) { /* старый браузер — не страшно */ }
    });

    var insertLizardBtn = $('#insertLizardBtn');
    if (insertLizardBtn) insertLizardBtn.addEventListener('click', function () {
      var s = codeInput.selectionStart, en = codeInput.selectionEnd;
      var add = '\nprint("привет");';
      codeInput.value = codeInput.value.slice(0, s) + add + codeInput.value.slice(en);
      codeInput.selectionStart = codeInput.selectionEnd = s + add.length;
      codeInput.focus();
      syncEditor();
      checkLatin();
      if (latinRadar) latinRadar.hidden = false;
      Lizard.show(true);
    });
  }

  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && document.activeElement !== codeInput) {
      e.preventDefault();
      runCurrent();
    }
  });

  syncEditor();

  /* ============================================================
     ДУЭЛЬ: Отступы · Память · Раскладка
     ============================================================ */
  (function () {
    var DUEL = {
      otstupy: ['IndentationError из-за пробела', 'Честные скобки вече { ... }'],
      pamyat: ['Сборщик мусора вешает прод', 'Закон Рода: отдать и забыть'],
      raskladka: ['140 нажатий Alt+Shift в час', 'Ноль латиницы. Чистая кириллица.']
    };
    var liz = $('#duelLizard'), rus = $('#duelRus'), arena = $('#duelArena');
    var tabs = $$('.duel__tab');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var key = tab.dataset.duel;
        var pair = DUEL[key];
        if (!pair || !liz || !rus) return;
        tabs.forEach(function (t) {
          var on = t === tab;
          t.classList.toggle('is-active', on);
          t.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        liz.textContent = pair[0];
        rus.textContent = pair[1];
        if (arena) {
          arena.classList.remove('is-swapping');
          void arena.offsetWidth;
          arena.classList.add('is-swapping');
        }
      });
    });
  })();

  /* ============================================================
     РОД: полигон, Сборщик Мусора
     ============================================================ */
  (function () {
    var slotIlya = $('#slotIlya'), slotVityaz = $('#slotVityaz'), out = $('#rodOutput');
    if (!slotIlya || !slotVityaz || !out) return;
    var overlay = $('#gcOverlay'), stamp = $('#gcStamp');
    var ILYA_HTML = slotIlya.innerHTML;
    var VITYAZ_HTML = slotVityaz.innerHTML;
    var given = false, gcTimers = [];

    var CODE_GIVE = 'род Богатырь {\n    имя: слово,\n    сила: целина\n}\n\nвече {\n    Илья := Богатырь { имя: "Илья", сила: сорок };\n    отдать Илья -> витязь;\n    молвить("{} перешёл под руку витязя. Сила: {}.", витязь.имя, витязь.сила);\n    гойда;\n}';
    var CODE_CALL = 'род Богатырь {\n    имя: слово,\n    сила: целина\n}\n\nвече {\n    Илья := Богатырь { имя: "Илья", сила: сорок };\n    отдать Илья -> витязь;\n    молвить("Зову по старой памяти: {}.", Илья.имя);\n}';

    function show(code) {
      var res;
      if (!RR) res = { ok: false, output: [], error: 'Интерпретатор не загрузился.', line: null };
      else {
        try { res = RR.run(code); }
        catch (e) { res = { ok: false, output: [], error: String(e), line: null }; }
      }
      if (res.ok) {
        out.className = 'rod-output is-ok';
        out.textContent = (res.output || []).join('\n');
      } else {
        out.className = 'rod-output is-bad';
        var lines = (res.output || []).slice();
        lines.push('Кривда' + (res.line ? ' (строка ' + res.line + ')' : '') + ': ' + res.error);
        out.textContent = lines.join('\n');
      }
      return res;
    }

    var giveBtn = $('#giveIlyaBtn');
    if (giveBtn) giveBtn.addEventListener('click', function () {
      if (given) {
        out.className = 'rod-output';
        out.textContent = 'Илья уже под рукой витязя. Нажми «Перековать», коли хочешь сызнова.';
        return;
      }
      given = true;
      var shield = slotIlya.querySelector('img');
      slotIlya.classList.add('rod-slot--empty', 'is-gone');
      slotIlya.innerHTML = '<p class="rod-slot__name">Илья</p><p class="rod-slot__meta">отдано</p><p class="rod-slot__tag">ПУСТО</p>';
      slotVityaz.classList.remove('rod-slot--empty');
      slotVityaz.innerHTML = '';
      if (shield) { shield.alt = 'Щит Ильи у витязя'; slotVityaz.appendChild(shield); }
      var n = document.createElement('p'); n.className = 'rod-slot__name'; n.textContent = 'Илья'; slotVityaz.appendChild(n);
      var m = document.createElement('p'); m.className = 'rod-slot__meta'; m.textContent = 'Сила: сорок'; slotVityaz.appendChild(m);
      var tag = document.createElement('p'); tag.className = 'rod-slot__tag'; tag.textContent = 'У ВИТЯЗЯ'; slotVityaz.appendChild(tag);
      slotVityaz.classList.add('is-arrived');
      window.setTimeout(function () {
        slotVityaz.classList.remove('is-arrived');
        slotIlya.classList.remove('is-gone');
      }, 720);
      var res = show(CODE_GIVE);
      if (res.ok) Sound.playCoin();
    });

    var callBtn = $('#callIlyaBtn');
    if (callBtn) callBtn.addEventListener('click', function () {
      var res = show(CODE_CALL);
      if (!res.ok) Sound.playHiss();
    });

    var resetBtn = $('#resetIlyaBtn');
    if (resetBtn) resetBtn.addEventListener('click', function () {
      given = false;
      slotIlya.className = 'rod-slot';
      slotIlya.innerHTML = ILYA_HTML;
      slotVityaz.className = 'rod-slot rod-slot--empty';
      slotVityaz.innerHTML = VITYAZ_HTML;
      out.className = 'rod-output';
      out.textContent = 'Печь ждёт: отдай Илью витязю — и попробуй позвать его по старой памяти.';
    });

    var gcBtn = $('#gcPauseBtn');
    if (gcBtn && overlay && stamp) gcBtn.addEventListener('click', function () {
      gcTimers.forEach(function (t) { window.clearTimeout(t); });
      gcTimers = [];
      stamp.hidden = true;
      overlay.hidden = false;
      Sound.playHiss();
      gcTimers.push(window.setTimeout(function () {
        overlay.hidden = true;
        stamp.hidden = false;
        Sound.playBell();
        gcTimers.push(window.setTimeout(function () { stamp.hidden = true; }, 2400));
      }, 1800));
    });
  })();

  /* ============================================================
     СЧЁТНАЯ ПАЛАТА: монеты, число словами, ловушки
     ============================================================ */
  (function () {
    var WORDS = ['ноль', 'целковый', 'полушка', 'четвертушка', 'осьмушка', 'пудовичок', 'медячок', 'серебрячок', 'золотничок', 'девятичок'];
    var CARD = ['ноль', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
    var NOTES = {
      0: 'Ноль — тоже число. Ящеры зовут его «ничто» и вечно путаются.',
      1: 'Целковый — один. Меньше некуда, а уже деньги.',
      2: 'Полушка — два. Полушка к полушке — и вот уже горсть.',
      3: 'Четвертушка — три. Не «три с половиной», а ровно три.',
      4: 'Осьмушка — четыре. Помни: в 0.1 + 0.2 ящеры как раз осьмушку и украли.',
      5: 'Пудовичок — пять. Вся пятерня на ладони.',
      6: 'Медячок — шесть. Медяк медяку рознь, а счёт один.',
      7: 'Серебрячок — семь. Семь вёрст до небес — и всё лесом.',
      8: 'Золотничок — восемь. Не золотой, зато в счёте твёрдый.',
      9: 'Девятичок — девять. До десятичка — целковый недобор.',
      10: 'Десятичок — десять. Десять целковых — десятичок.',
      40: 'Сорок — сорок. Дальше сорок + десятичок, и никаких «пятьдесят».',
      100: 'Сто — сотня. Выше — считай сотнями да десятичками.'
    };

    function numberWords(n) {
      n = Math.max(0, Math.min(999, Math.floor(Number(n) || 0)));
      if (n === 0) return 'ноль';
      var parts = [];
      var h = Math.floor(n / 100), t = Math.floor(n / 10) % 10, u = n % 10;
      if (h) parts.push(h === 1 ? 'сто' : CARD[h] + ' ' + (h <= 4 ? 'сотни' : 'сотен'));
      if (t >= 4) {
        parts.push('сорок');
        var k = t - 4;
        if (k === 1) parts.push('десятичок');
        else if (k > 1) parts.push(CARD[k] + ' ' + (k <= 4 ? 'десятичка' : 'десятичков'));
      } else if (t > 0) {
        parts.push(t === 1 ? 'десятичок' : CARD[t] + ' десятичка');
      }
      if (u) parts.push(WORDS[u]);
      return parts.join(' + ');
    }

    var coinNote = $('#coinNote');
    $$('.coin').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var val = Number(btn.dataset.val), word = btn.dataset.word;
        btn.classList.add('is-spinning');
        window.setTimeout(function () { btn.classList.remove('is-spinning'); }, 480);
        $$('.coin.is-picked').forEach(function (c) { c.classList.remove('is-picked'); });
        btn.classList.add('is-picked');
        if (coinNote) coinNote.textContent = word + ' — ' + val + '. ' + (NOTES[val] || '');
        Sound.playCoin();
      });
    });

    var numInput = $('#numInput'), numWords = $('#numWords');
    if (numInput && numWords) {
      var setNum = function (v) {
        v = Math.max(0, Math.min(999, Math.floor(Number(v) || 0)));
        numInput.value = String(v);
        numWords.textContent = numberWords(v);
      };
      numInput.addEventListener('input', function () {
        var v = Math.max(0, Math.min(999, Math.floor(Number(numInput.value) || 0)));
        numWords.textContent = numberWords(v);
      });
      numInput.addEventListener('blur', function () { setNum(numInput.value); });
      var bind = function (sel, d) {
        var b = $(sel);
        if (b) b.addEventListener('click', function () { setNum((Number(numInput.value) || 0) + d); });
      };
      bind('#numMinus', -1); bind('#numPlus', 1); bind('#numPlus10', 10);
      var zero = $('#numZero');
      if (zero) zero.addEventListener('click', function () { setNum(0); });
      setNum(numInput.value || 53);
    }

    var trapOut = $('#trapOutput'), trapStamp = $('#trapStamp');
    var floatBtn = $('#floatTrapBtn');
    if (floatBtn && trapOut) floatBtn.addEventListener('click', function () {
      trapOut.className = 'trap-output is-snake';
      trapOut.textContent = '0.1 + 0.2 = 0.30000000000000004';
      if (trapStamp) { trapStamp.hidden = false; }
      Sound.playHiss();
    });
    var rybBtn = $('#rybnikovTrapBtn');
    if (rybBtn && trapOut) rybBtn.addEventListener('click', function () {
      trapOut.className = 'trap-output is-ok';
      trapOut.textContent = '5⁵ = 3125 · А в школе тебе 25 насчитали и 3100 присвоили!';
      if (trapStamp) trapStamp.hidden = true;
      Sound.playCoin();
    });
  })();

  /* ============================================================
     БАЙКАЛ + ДРУЖИНА
     ============================================================ */
  var Baikal = (function () {
    var canvas = $('#baikalCanvas');
    if (!canvas) return { tick: function () {}, dirty: function () {} };
    var c2d = canvas.getContext('2d');
    var scene = canvas.parentElement;
    var W = 760, H = 440, depth = 40, ripples = [], t0 = performance.now(), dirty = true, ram = 0;

    var depthSlider = $('#depthSlider'), depthLabel = $('#depthLabel');
    var ramEl = $('#ramStrength');

    function resize() {
      var r = scene.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(120, Math.round(r.width || 760));
      H = Math.max(100, Math.round(r.height || 252));
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      c2d = canvas.getContext('2d');
      if (c2d) c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      dirty = true;
    }

    function waveColor(d, a) {
      var m = d / 100;
      var r = Math.round(86 + (16 - 86) * m),
          g = Math.round(158 + (52 - 158) * m),
          b = Math.round(186 + (74 - 186) * m);
      return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
    }

    function draw(now) {
      if (!c2d) return;
      var tt = (now - t0) / 1000;
      var m = depth / 100;
      var g = c2d.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, m > 0.5 ? '#12405A' : '#1F6784');
      g.addColorStop(1, m > 0.5 ? '#06202F' : '#0C2F44');
      c2d.fillStyle = g;
      c2d.fillRect(0, 0, W, H);
      var speed = 0.5 + m * 1.5, amp = 10 - m * 5;
      for (var layer = 0; layer < 4; layer++) {
        var baseY = H * (0.4 + layer * 0.15);
        var k = 0.011 + layer * 0.004;
        c2d.beginPath();
        c2d.moveTo(0, H);
        for (var x = 0; x <= W; x += 6) {
          var y = baseY + Math.sin(x * k + tt * speed * (1 + layer * 0.22) + layer * 1.7) * amp;
          c2d.lineTo(x, y);
        }
        c2d.lineTo(W, H);
        c2d.closePath();
        c2d.fillStyle = waveColor(depth, 0.16 + layer * 0.13);
        c2d.fill();
      }
      ripples = ripples.filter(function (rp) { return now - rp.t < 1800; });
      for (var i = 0; i < ripples.length; i++) {
        var rp = ripples[i];
        var age = (now - rp.t) / 1800;
        c2d.beginPath();
        c2d.arc(rp.x, rp.y, 8 + age * 92, 0, Math.PI * 2);
        c2d.strokeStyle = 'rgba(233,220,195,' + ((1 - age) * 0.75).toFixed(3) + ')';
        c2d.lineWidth = 2;
        c2d.stroke();
      }
    }

    function setLabel() {
      if (!depthLabel) return;
      if (depth <= 30) depthLabel.textContent = 'Мелководье…';
      else if (depth <= 70) depthLabel.textContent = 'Толща Байкала…';
      else depthLabel.textContent = 'Дно Байкала — абсолютный ноль утечек';
    }

    canvas.addEventListener('click', function (e) {
      var r = canvas.getBoundingClientRect();
      ripples.push({ x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() });
      Sound.playWater();
      dirty = true;
      if (reduced) draw(performance.now());
    });

    if (depthSlider) depthSlider.addEventListener('input', function () {
      depth = Number(depthSlider.value) || 0;
      setLabel();
      dirty = true;
      if (reduced) draw(performance.now());
    });

    var ispitBtn = $('#ispitBtn');
    if (ispitBtn) ispitBtn.addEventListener('click', function () {
      ram += 10;
      if (ramEl) ramEl.textContent = String(ram);
      ripples.push({ x: W * 0.5, y: H * 0.58, t: performance.now() });
      Sound.playWater();
      dirty = true;
      if (reduced) draw(performance.now());
    });

    // Дружина
    var CODE_DRUZHINA = 'вече {\n    дружина рать = ["Илья", "Добрыня", "Алёша"];\n    добавить(рать, "Вольга");\n    молвить("В дружине {} витязей.", длина(рать));\n    молвить("Первый: {}, последний: {}.", рать[ноль], рать[длина(рать) - целковый]);\n    гойда;\n}';
    var addVolgaBtn = $('#addVolgaBtn');
    if (addVolgaBtn) addVolgaBtn.addEventListener('click', function () {
      var list = $('#druzhinaList');
      if (list && !list.querySelector('[data-idx="3"]')) {
        var li = document.createElement('li');
        li.className = 'shield-chip is-new';
        li.dataset.idx = '3';
        var ic = document.createElement('span');
        ic.className = 'shield-chip__icon';
        ic.setAttribute('aria-hidden', 'true');
        li.appendChild(ic);
        li.appendChild(document.createTextNode('3 · Вольга'));
        list.appendChild(li);
      }
      var len = 3, first = 'Илья';
      if (RR) {
        try {
          var res = RR.run(CODE_DRUZHINA);
          if (res && res.output) {
            var m1 = /В дружине (\d+)/.exec(res.output.join(' '));
            if (m1) len = Number(m1[1]);
            var m2 = /Первый: ([^,]+),/.exec(res.output.join(' '));
            if (m2) first = m2[1].trim();
          }
        } catch (e) { /* оставляем проверенные числа */ }
      }
      var lenEl = $('#druzhinaLen'), firstEl = $('#druzhinaFirst');
      if (lenEl) lenEl.textContent = 'длина(рать) = ' + (len || 4);
      if (firstEl) firstEl.textContent = 'рать[ноль] = ' + (first || 'Илья');
      Sound.playCoin();
    });

    resize();
    setLabel();
    window.addEventListener('resize', function () { resize(); if (reduced) draw(performance.now()); });
    window.__baikalDirty = function () { dirty = true; if (reduced) draw(performance.now()); };

    return {
      tick: function (now) {
        if (reduced && !dirty) return;
        draw(now);
        dirty = false;
      },
      dirty: function () { dirty = true; }
    };
  })();

  /* ============================================================
     БЕСТИАРИЙ: перевёртыши и набег ящеров
     ============================================================ */
  (function () {
    $$('.bestiary-card').forEach(function (card) {
      var flip = function () {
        var on = card.classList.toggle('is-flipped');
        card.setAttribute('aria-pressed', on ? 'true' : 'false');
      };
      card.addEventListener('click', flip);
      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); flip(); }
      });
    });

    var bestiary = $('#bestiary'), raidBtn = $('#lizardRaidBtn'), stamp = $('#raidStamp');
    var raidTimer = null, stampTimer = null;
    if (raidBtn && bestiary) raidBtn.addEventListener('click', function () {
      if (bestiary.classList.contains('lizard-raid-active')) return;
      bestiary.classList.add('lizard-raid-active');
      if (stamp) stamp.hidden = true;
      Sound.playRaid();
      Lizard.show(true);
      window.clearTimeout(raidTimer);
      window.clearTimeout(stampTimer);
      raidTimer = window.setTimeout(function () {
        bestiary.classList.remove('lizard-raid-active');
        if (stamp) {
          stamp.hidden = false;
          Sound.playBell();
          stampTimer = window.setTimeout(function () { stamp.hidden = true; }, 2200);
        }
      }, 3000);
    });
  })();

  /* ============================================================
     ЛЕТОПИСЬ + ЗАРУБКИ
     ============================================================ */
  var Letopis = (function () {
    var list = $('#letopisList');
    var EMPTY = 'Летопись пуста. Растопи Печь наверху и выкуй первую твердь — иначе зачем ты свиток открыл?';
    var items = store.get(KEY.letopis, []);
    if (!Array.isArray(items)) items = [];

    function fmt(it) {
      return 'Лето 7535 · ' + it.time + ' · ' + it.name + ' · ' + it.verdict + ' · ' + it.tail;
    }

    function render() {
      if (!list) return;
      list.innerHTML = '';
      if (!items.length) {
        var em = document.createElement('li');
        em.className = 'letopis-empty';
        em.textContent = EMPTY;
        list.appendChild(em);
        return;
      }
      items.slice(0, 8).forEach(function (it) {
        var li = document.createElement('li');
        li.className = 'letopis-item ' + (it.verdict === 'гойда' ? 'is-ok' : 'is-bad');
        var tx = document.createElement('span');
        tx.className = 'letopis-item__text';
        tx.textContent = fmt(it);
        li.appendChild(tx);
        list.appendChild(li);
      });
    }

    function add(verdict, name, tail) {
      var d = new Date();
      var time = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
      items.unshift({ time: time, name: name, verdict: verdict, tail: tail });
      items = items.slice(0, 8);
      store.set(KEY.letopis, items);
      render();
    }

    var clearBtn = $('#clearLetopisBtn');
    if (clearBtn) clearBtn.addEventListener('click', function () {
      items = [];
      store.set(KEY.letopis, items);
      render();
    });

    render();
    return { add: add, render: render };
  })();
  window.Letopis = Letopis;

  (function () {
    var ZARUBKI = [
      '«Не тот богатырь, кто памятью сорит, а тот, кто её по роду передаёт.»',
      '«Отступы — басурманская привычка: вече на то и вече, чтобы скобками говорило.»',
      '«Сказал „твердь“ — держи. Перековать язык не даст.»',
      '«Чужое не берём: отдал богатыря — не зови его по старой памяти.»',
      '«Сорока нет, есть сорок. Дальше считай десятичками, не срамись.»',
      '«Раскладка съехала — ящер радуется. Жми, пока Печь не взяла ухват.»',
      '«Сборщик мусора встаёт в пик нагрузки. Закон Рода — и веник не нужен.»',
      '«Один файл, ноль зависимостей: в поле воин, а в браузере — Печь.»',
      '«Коли код пахнет ящером — ищи латинскую букву и не бойся словаря.»',
      '«Память чиста, как Байкал: утекла — так ищи, где отдал лишнее.»'
    ];
    var el = $('#zarubkaText'), btn = $('#nextZarubkaBtn');
    var last = 0;
    if (btn && el) btn.addEventListener('click', function () {
      var i = last;
      while (i === last) i = Math.floor(Math.random() * ZARUBKI.length);
      last = i;
      el.textContent = ZARUBKI[i];
      el.classList.remove('is-swapping');
      void el.offsetWidth;
      el.classList.add('is-swapping');
    });
  })();

  /* ============================================================
     КНЯЖЕСКАЯ ПЕЧАТЬ «ГОЙДА!»
     ============================================================ */
  var Goyda = (function () {
    var btn = $('#goydaBtn'), cnt = $('#goydaCount'), head = $('#goydaHeaderCount'), punch = $('#goydaPunch');
    var canvas = $('#goydaSparks');
    if (!btn) return { tick: function () {} };
    var count = Number(store.get(KEY.goyda, 0)) || 0;
    var PUNCHES = [
      'Гойда! Печь одобряет.',
      'Гойда! Где-то у ящера съехал отступ.',
      'Гойда! Сборщик мусора остался без работы.',
      'Гойда! Память чиста, как Байкал.'
    ];
    var lastPunch = 0; // на старте показана добивка №0 — с неё и не повторяем
    var LETTERS = ['Г', 'О', 'Й', 'Д', 'А', 'А', 'А', 'Ж', 'Б', 'И'];
    var c2d = null, W = 520, H = 420, parts = [], running = false;

    function paintCount() {
      if (cnt) cnt.textContent = String(count);
      if (head) head.textContent = String(count);
    }
    paintCount();

    function resize() {
      if (!canvas) return;
      var r = canvas.getBoundingClientRect();
      W = Math.max(120, Math.round(r.width || 520));
      H = Math.max(120, Math.round(r.height || 420));
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      c2d = canvas.getContext('2d');
      if (c2d) c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function burst() {
      if (reduced) return;
      if (!c2d) resize();
      if (!c2d) return;
      var cx = W / 2, cy = H * 0.46;
      for (var i = 0; i < 26; i++) {
        var a = Math.random() * Math.PI * 2;
        var v = 2 + Math.random() * 6;
        parts.push({
          kind: 'spark', x: cx, y: cy,
          vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.2,
          life: 30 + Math.random() * 30, max: 60,
          r: 1.4 + Math.random() * 2.6,
          color: Math.random() > 0.5 ? '#E4AE52' : '#C58B2B'
        });
      }
      for (var j = 0; j < 10; j++) {
        var a2 = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
        var v2 = 2.4 + Math.random() * 3.4;
        parts.push({
          kind: 'letter', x: cx + (Math.random() - 0.5) * 90, y: cy,
          vx: Math.cos(a2) * v2, vy: Math.sin(a2) * v2,
          life: 46 + Math.random() * 22, max: 68,
          ch: LETTERS[j % LETTERS.length],
          size: 16 + Math.random() * 12,
          rot: (Math.random() - 0.5) * 0.6,
          color: j % 3 === 0 ? '#B8211A' : '#C58B2B'
        });
      }
      if (!running && !reduced) { running = true; window.requestAnimationFrame(step); }
    }

    function step() {
      if (!c2d) { running = false; return; }
      c2d.clearRect(0, 0, W, H);
      for (var i = parts.length - 1; i >= 0; i--) {
        var p = parts[i];
        p.x += p.vx; p.y += p.vy;
        if (p.kind === 'spark') { p.vy += 0.14; p.vx *= 0.985; }
        else { p.vy += 0.07; p.vx *= 0.99; }
        p.life -= 1;
        if (p.life <= 0) { parts.splice(i, 1); continue; }
        var al = Math.max(0, Math.min(1, p.life / p.max * 1.5));
        c2d.globalAlpha = al;
        if (p.kind === 'spark') {
          c2d.fillStyle = p.color;
          c2d.beginPath();
          c2d.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          c2d.fill();
        } else {
          c2d.save();
          c2d.translate(p.x, p.y);
          c2d.rotate(p.rot * (1 - p.life / p.max) * 2);
          c2d.fillStyle = p.color;
          c2d.font = '700 ' + p.size.toFixed(0) + 'px Georgia, serif';
          c2d.textAlign = 'center';
          c2d.textBaseline = 'middle';
          c2d.fillText(p.ch, 0, 0);
          c2d.restore();
        }
      }
      c2d.globalAlpha = 1;
      if (parts.length) window.requestAnimationFrame(step);
      else { running = false; if (c2d) c2d.clearRect(0, 0, W, H); }
    }

    btn.addEventListener('click', function () {
      count += 1;
      store.set(KEY.goyda, count);
      paintCount();
      btn.classList.add('is-pressed');
      window.setTimeout(function () { btn.classList.remove('is-pressed'); }, 140);
      var i;
      do { i = Math.floor(Math.random() * PUNCHES.length); } while (i === lastPunch && PUNCHES.length > 1);
      lastPunch = i;
      if (punch) punch.textContent = PUNCHES[i];
      Sound.playBell();
      Sound.duck();
      Solar.turbine();
      burst();
    });

    if (canvas) {
      resize();
      window.addEventListener('resize', resize);
    }
    return { tick: function () {} };
  })();

  /* ============================================================
     БУКВИЦЫ: заливка каймы по IntersectionObserver
     ============================================================ */
  (function () {
    var buks = $$('.bukvitsa');
    if (!buks.length) return;
    if (reduced || !('IntersectionObserver' in window)) {
      buks.forEach(function (b) { b.classList.add('is-lit'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-lit'); io.unobserve(en.target); }
      });
    }, { threshold: 0.15 });
    buks.forEach(function (b) { io.observe(b); });
  })();

  /* ============================================================
     МОБИЛЬНОЕ ОГЛАВЛЕНИЕ
     ============================================================ */
  (function () {
    var toggle = $('#menuToggle'), nav = $('#mobileNav');
    if (!toggle || !nav) return;
    var close = function () { nav.hidden = true; toggle.setAttribute('aria-expanded', 'false'); };
    toggle.addEventListener('click', function () {
      var open = nav.hidden;
      nav.hidden = !open;
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    nav.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a')) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !nav.hidden) close(); });
  })();

  /* ============================================================
     ЗВУК: кнопка
     ============================================================ */
  (function () {
    var btn = $('#soundToggle');
    if (btn) btn.addEventListener('click', function () { Sound.toggle(); });
  })();

  /* ============================================================
     ОБЩИЙ ДВИЖОК КАДРА
     ============================================================ */
  function mainLoop(now) {
    Solar.tick(now);
    ForgeFx.tick(now);
    Baikal.tick(now);
    if (Cursor.active) Cursor.tick(now);
    window.requestAnimationFrame(mainLoop);
  }
  window.requestAnimationFrame(mainLoop);
})();
