/* РУСт 0.2 «Байкал» — живой сайт: вода, Печь, счёт, род, Байкал, летопись, зарубки, бестиарий, Гойда. */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var store = {
    get: function (key, fallback) {
      try { var v = localStorage.getItem(key); return v === null ? fallback : v; } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { localStorage.setItem(key, String(value)); } catch (e) {}
    },
    del: function (key) {
      try { localStorage.removeItem(key); } catch (e) {}
    }
  };

  var KEYS = {
    runs: 'rust-rus:kovano:v1',
    goyda: 'rust-rus:goyda:v1',
    letopis: 'rust-rus:letopis:v1',
    sound: 'rust-rus:sound:v1'
  };

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  /* ── Звук: один переключатель, WebAudio, без файлов ────── */
  var audioCtx = null;
  var audioOn = store.get(KEYS.sound, '0') === '1';
  var soundBtn = $('#soundBtn');

  function ensureAudio() {
    if (audioCtx) return audioCtx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { audioCtx = new AC(); } catch (e) { audioCtx = null; }
    return audioCtx;
  }

  function audioTone(freq, dur, type, level, delay) {
    var ctx = ensureAudio();
    if (!ctx) return;
    if (ctx.state === 'suspended') { try { ctx.resume().catch(function () {}); } catch (e) {} }
    var t0 = ctx.currentTime + (delay || 0.01);
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(level || 0.06, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);
    osc.addEventListener('ended', function () {
      try { osc.disconnect(); gain.disconnect(); } catch (e) {}
    });
  }

  function playGong() {
    if (!audioOn) return;
    audioTone(110, 1.15, 'sine', 0.075, 0.01);
    audioTone(164.8, 0.8, 'triangle', 0.035, 0.015);
    audioTone(220, 0.5, 'sine', 0.025, 0.02);
  }

  function playDrop() {
    if (!audioOn) return;
    audioTone(520, 0.28, 'sine', 0.04, 0.01);
    audioTone(780, 0.2, 'sine', 0.02, 0.04);
  }

  function setSoundUi() {
    if (!soundBtn) return;
    soundBtn.setAttribute('aria-pressed', audioOn ? 'true' : 'false');
    soundBtn.title = audioOn ? 'Звук включён: вода и гонг' : 'Звук выключен';
    document.documentElement.setAttribute('data-sound', audioOn ? 'on' : 'off');
  }

  if (soundBtn) {
    setSoundUi();
    soundBtn.addEventListener('click', function () {
      audioOn = !audioOn;
      store.set(KEYS.sound, audioOn ? '1' : '0');
      if (audioOn) playGong();
      setSoundUi();
    });
  }

  /* ── Меню на мобильном ─────────────────────────────────── */
  var nav = $('#siteNav');
  var menuBtn = $('#menuBtn');

  function setMenu(open) {
    if (!nav || !menuBtn) return;
    nav.classList.toggle('is-open', open);
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    menuBtn.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    document.body.classList.toggle('menu-open', open);
  }

  if (nav && menuBtn) {
    menuBtn.addEventListener('click', function () {
      setMenu(!nav.classList.contains('is-open'));
    });
    nav.addEventListener('click', function (ev) {
      if (ev.target.closest('a')) setMenu(false);
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && nav.classList.contains('is-open')) {
        setMenu(false);
        menuBtn.focus();
      }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 960 && nav.classList.contains('is-open')) setMenu(false);
    });
  }

  /* ── Полоса прогресса чтения ───────────────────────────── */
  var progressBar = $('#progressBar');
  var progressRaf = 0;

  function updateProgress() {
    progressRaf = 0;
    if (!progressBar) return;
    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    var p = max > 0 ? clamp(window.scrollY / max, 0, 1) : 0;
    progressBar.style.width = (p * 100).toFixed(1) + '%';
  }
  function queueProgress() {
    if (!progressRaf) progressRaf = window.requestAnimationFrame(updateProgress);
  }
  window.addEventListener('scroll', queueProgress, { passive: true });
  window.addEventListener('resize', queueProgress);

  /* ── Активный раздел и свиток глав ─────────────────────── */
  var navMap = {};
  $$('.nav a').forEach(function (a) {
    var id = (a.getAttribute('href') || '').replace(/^#/, '');
    if (id) navMap[id] = a;
  });
  var chapterMap = {};
  $$('.chapter').forEach(function (a) {
    var id = a.getAttribute('data-chapter');
    if (id) chapterMap[id] = a;
  });

  function setActive(id) {
    Object.keys(navMap).forEach(function (k) { navMap[k].classList.toggle('is-active', k === id); });
    Object.keys(chapterMap).forEach(function (k) {
      var on = k === id;
      chapterMap[k].classList.toggle('is-active', on);
      if (on) chapterMap[k].setAttribute('aria-current', 'location');
      else chapterMap[k].removeAttribute('aria-current');
    });
  }

  function initSpy() {
    if (!('IntersectionObserver' in window)) return;
    var ids = ['tverd', 'pech', 'schet', 'rod', 'druzhina', 'baikal', 'letopis', 'oboz'];
    var visible = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) visible[en.target.id] = true;
        else delete visible[en.target.id];
      });
      var active = null;
      ids.forEach(function (id) { if (visible[id]) active = id; });
      if (active) setActive(active);
    }, { rootMargin: '-42% 0px -52% 0px', threshold: 0 });
    ids.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) io.observe(el);
    });
  }

  /* ── Появление блоков при скролле ──────────────────────── */
  function initReveal() {
    var els = $$('.reveal');
    if (!els.length) return;
    if (reduceMotion || !('IntersectionObserver' in window)) {
      els.forEach(function (el) { el.classList.add('is-in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('is-in');
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: '0px 0px 8% 0px', threshold: 0.06 });
    els.forEach(function (el) { io.observe(el); });
    window.setTimeout(function () {
      els.forEach(function (el) { el.classList.add('is-in'); });
    }, 1800);
  }

  /* ── Герой: живая вода на canvas ───────────────────────── */
  function initHeroWater() {
    var canvas = $('#waterCanvas');
    var hero = $('#hero');
    if (!canvas || !hero) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var w = 0, h = 0, dpr = 1;
    var raf = 0, running = false, last = 0, t0 = 0;
    var stars = [], rings = [];
    var target = { x: 0, y: 0 }, cur = { x: 0, y: 0 };

    function makeStars() {
      stars = [];
      var count = Math.round(clamp(w / 20, 26, 78));
      var seed = 20261222;
      var rnd = function () {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (var i = 0; i < count; i++) {
        stars.push({
          x: rnd() * w,
          y: rnd() * h * 0.52,
          r: 0.5 + rnd() * 1.35,
          p: rnd() * Math.PI * 2,
          s: 0.5 + rnd() * 1.3
        });
      }
    }

    function ridgeY(frac) {
      var hor = h * 0.6;
      var peak = h * 0.17;
      return hor - frac * peak;
    }

    function draw(now) {
      if (!w || !h) return;
      var t = reduceMotion ? 0 : (now - t0) / 1000;
      ctx.clearRect(0, 0, w, h);
      var hor = h * 0.6;

      var sky = ctx.createLinearGradient(0, 0, 0, hor);
      sky.addColorStop(0, '#031019');
      sky.addColorStop(0.55, '#06212b');
      sky.addColorStop(1, '#0a2c37');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, hor + 2);

      // Звёзды
      for (var i = 0; i < stars.length; i++) {
        var st = stars[i];
        var tw = reduceMotion ? 0.55 : 0.45 + 0.4 * Math.sin(t * st.s + st.p);
        ctx.globalAlpha = Math.max(0.12, tw);
        ctx.fillStyle = '#f2ead8';
        ctx.beginPath();
        ctx.arc(st.x + cur.x * 3, st.y + cur.y * 2, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Медная луна
      var narrow = w < 640;
      var mx = narrow ? w * 0.845 : w * 0.74 + cur.x * 6;
      var my = narrow ? h * 0.12 : h * 0.21 + cur.y * 5;
      var mr = narrow ? Math.max(15, Math.min(21, w * 0.045)) : Math.max(26, Math.min(w, h) * 0.055);
      var glow = ctx.createRadialGradient(mx, my, mr * 0.4, mx, my, mr * 5.2);
      glow.addColorStop(0, 'rgba(231, 173, 106, 0.24)');
      glow.addColorStop(0.45, 'rgba(231, 173, 106, 0.08)');
      glow.addColorStop(1, 'rgba(231, 173, 106, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(mx, my, mr * 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e7ad6a';
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#07212b';
      ctx.beginPath();
      ctx.arc(mx - mr * 0.32, my - mr * 0.26, mr * 0.84, 0, Math.PI * 2);
      ctx.fill();

      // Дальний хребет
      var rx = cur.x * 7.5;
      var ry = cur.y * 3;
      var pts = [
        [0, 0.42], [0.08, 0.58], [0.16, 0.46], [0.26, 0.78], [0.34, 0.56],
        [0.44, 0.82], [0.53, 0.52], [0.62, 0.72], [0.72, 0.44], [0.82, 0.7],
        [0.91, 0.5], [1, 0.64]
      ];
      ctx.fillStyle = '#071c24';
      ctx.beginPath();
      ctx.moveTo(-20 + rx, ridgeY(0) + ry);
      for (var p = 0; p < pts.length; p++) {
        ctx.lineTo(pts[p][0] * w + rx, ridgeY(pts[p][1]) + ry);
      }
      ctx.lineTo(w + 40 + rx, hor + 6);
      ctx.lineTo(-40 + rx, hor + 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(103, 201, 189, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-20 + rx, ridgeY(pts[0][1]) + ry);
      for (var q = 1; q < pts.length; q++) ctx.lineTo(pts[q][0] * w + rx, ridgeY(pts[q][1]) + ry);
      ctx.stroke();

      // Вода
      var water = ctx.createLinearGradient(0, hor, 0, h);
      water.addColorStop(0, '#0a2a33');
      water.addColorStop(0.45, '#061c25');
      water.addColorStop(1, '#030e14');
      ctx.fillStyle = water;
      ctx.fillRect(0, hor, w, h - hor);

      // Лунная дорожка
      var pathLen = h - hor;
      for (var k = 0; k < 9; k++) {
        var fy = hor + (k + 0.6) / 9 * pathLen;
        var wob = Math.sin(t * 0.9 + k * 1.3) * (10 + k * 3);
        var half = mr * (0.7 + k * 0.32) + Math.sin(t * 0.7 + k) * mr * 0.18;
        var cx = mx + wob - cur.x * 3;
        ctx.strokeStyle = 'rgba(231, 173, 106, ' + (0.38 - k * 0.032).toFixed(3) + ')';
        ctx.lineWidth = Math.max(1, 2.6 - k * 0.18);
        ctx.beginPath();
        ctx.moveTo(cx - half, fy);
        ctx.lineTo(cx + half, fy);
        ctx.stroke();
      }

      // Медленные волны
      var wx = cur.x * 3.5;
      var wy = cur.y * 2;
      for (var wv = 0; wv < 6; wv++) {
        var baseY = hor + (wv + 1) / 7 * (h - hor) + 4 + wy;
        var amp = 2.2 + wv * 0.55;
        var speed = 0.35 + wv * 0.07;
        var phase = wv * 1.7;
        ctx.strokeStyle = wv % 2 === 0
          ? 'rgba(103, 201, 189, ' + (0.24 - wv * 0.022).toFixed(3) + ')'
          : 'rgba(231, 173, 106, ' + (0.2 - wv * 0.02).toFixed(3) + ')';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        for (var x = -24; x <= w + 24; x += 12) {
          var y = baseY + Math.sin((x + wx) * 0.016 + t * speed + phase) * amp;
          if (x === -24) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Круги от клика/тапа
      for (var r = 0; r < rings.length; r++) {
        var ring = rings[r];
        var prog = clamp(ring.r / ring.max, 0, 1);
        ctx.strokeStyle = 'rgba(' + ring.hue + ', ' + (0.85 * (1 - prog)).toFixed(3) + ')';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(ring.x, ring.y, ring.r, ring.r * 0.42, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    function frame(now) {
      if (!running) return;
      var dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      cur.x += (target.x - cur.x) * 0.08;
      cur.y += (target.y - cur.y) * 0.08;
      for (var i = rings.length - 1; i >= 0; i--) {
        rings[i].r += rings[i].max * 0.62 * dt;
        if (rings[i].r >= rings[i].max) rings.splice(i, 1);
      }
      draw(now);
      raf = window.requestAnimationFrame(frame);
    }

    function startLoop() {
      if (reduceMotion || running) return;
      running = true;
      t0 = performance.now();
      last = t0;
      raf = window.requestAnimationFrame(frame);
    }

    function resize() {
      var rect = hero.getBoundingClientRect();
      w = Math.max(1, Math.round(rect.width));
      h = Math.max(1, Math.round(rect.height));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      makeStars();
      if (!running) draw(performance.now());
    }

    var resizeTimer = 0;
    window.addEventListener('resize', function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resize, 120);
    });

    hero.addEventListener('pointermove', function (ev) {
      if (reduceMotion) return;
      var rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var nx = clamp(((ev.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
      var ny = clamp(((ev.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
      target.x = clamp(nx * 10, -11, 11);
      target.y = clamp(ny * 8, -9, 9);
    }, { passive: true });
    hero.addEventListener('pointerleave', function () {
      target.x = 0;
      target.y = 0;
    }, { passive: true });

    hero.addEventListener('pointerdown', function (ev) {
      if (reduceMotion) return;
      if (ev.target.closest('a, button, input, textarea, select, label')) return;
      var rect = hero.getBoundingClientRect();
      var x = ev.clientX - rect.left;
      var y = ev.clientY - rect.top;
      if (y < h * 0.24) return;
      rings.push({
        x: x, y: y, r: 3,
        max: 90 + Math.random() * 80,
        hue: Math.random() < 0.62 ? '231, 173, 106' : '103, 201, 189'
      });
      while (rings.length > 3) rings.shift();
      if (!running) startLoop();
    }, { passive: true });

    resize();
    startLoop();
  }

  /* ── Печь: редактор, подсветка, запуск ─────────────────── */
  var LANG = window.RustRus || null;
  var examples = (LANG && Array.isArray(LANG.examples)) ? LANG.examples : [];
  var byId = {};
  examples.forEach(function (ex) { byId[ex.id] = ex; });

  var forge = $('#forge');
  var tabsEl = $('#forgeTabs');
  var codeEl = $('#code');
  var hlCode = $('#hlCode');
  var gutter = $('#gutter');
  var errLineEl = $('#errLine');
  var fileEl = $('#fileName');
  var noteEl = $('#exNote');
  var outEl = $('#out');
  var termEl = $('#terminal');
  var stateEl = $('#termState');
  var runBtn = $('#runBtn');
  var copyBtn = $('#copyBtn');
  var resetBtn = $('#resetBtn');
  var downloadBtn = $('#downloadBtn');
  var checksEl = $('#checks');

  var currentId = null;
  var errLineNo = null;
  var runTimer = 0;
  var runToken = 0;
  var forgeTimer = 0;
  var copyTimer = 0;

  var KW = new Set(['вече', 'род', 'дело', 'твердь', 'отдать', 'гойда', 'дружина', 'молвить',
    'покуда', 'коли', 'отнюдь', 'воздать', 'стоп', 'дальше', 'для', 'и', 'или', 'не', 'правда', 'кривда']);
  var TYPES = new Set(['целина', 'слово', 'розсуд', 'дробь']);
  var NUMS = new Set(['ноль', 'целковый', 'полушка', 'четвертушка', 'осьмушка', 'пудовичок',
    'медячок', 'серебрячок', 'золотничок', 'девятичок', 'десятичок', 'сорок', 'сто']);
  var BUILT = new Set(['испить', 'длина', 'добавить']);

  function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function highlight(src) {
    var re = /(\/\/[^\n]*)|("(?:[^"\\]|\\.)*")|([A-Za-zА-Яа-яЁё_][A-Za-zА-Яа-яЁё0-9_]*)|(\d+)|([{}()\[\];,.:=+\-*\/<>!]+)|(\s+)/g;
    var out = '';
    var m;
    while ((m = re.exec(src)) !== null) {
      if (m[1]) out += '<span class="cm">' + esc(m[1]) + '</span>';
      else if (m[2]) out += '<span class="st">' + esc(m[2]) + '</span>';
      else if (m[3]) {
        var word = m[3];
        var cls = '';
        if (KW.has(word)) cls = 'kw';
        else if (TYPES.has(word)) cls = 'ty';
        else if (NUMS.has(word)) cls = 'num';
        else if (BUILT.has(word)) cls = 'bi';
        out += cls ? '<span class="' + cls + '">' + esc(word) + '</span>' : esc(word);
      } else if (m[4]) out += '<span class="num">' + esc(m[4]) + '</span>';
      else if (m[5]) out += '<span class="op">' + esc(m[5]) + '</span>';
      else out += esc(m[0]);
    }
    return out;
  }

  function editorMetrics() {
    if (!codeEl) return { lh: 27.2, padTop: 14 };
    var cs = getComputedStyle(codeEl);
    var lh = parseFloat(cs.lineHeight);
    if (!isFinite(lh)) lh = (parseFloat(cs.fontSize) || 17) * 1.6;
    var padTop = parseFloat(cs.paddingTop) || 14;
    return { lh: lh, padTop: padTop };
  }

  function positionErrLine() {
    if (!errLineEl || !codeEl) return;
    if (!errLineNo) {
      errLineEl.hidden = true;
      return;
    }
    var m = editorMetrics();
    var top = m.padTop + (errLineNo - 1) * m.lh - codeEl.scrollTop;
    errLineEl.style.height = m.lh + 'px';
    errLineEl.style.top = top + 'px';
    errLineEl.hidden = false;
  }

  function syncEditorScroll() {
    if (!codeEl) return;
    if (hlCode && hlCode.parentNode) {
      hlCode.parentNode.scrollTop = codeEl.scrollTop;
      hlCode.parentNode.scrollLeft = codeEl.scrollLeft;
    }
    if (gutter) gutter.scrollTop = codeEl.scrollTop;
    positionErrLine();
  }

  function updateEditor() {
    if (!codeEl) return;
    var src = codeEl.value;
    if (hlCode) hlCode.innerHTML = highlight(src);
    if (gutter) {
      var count = src.split('\n').length;
      var html = '';
      for (var i = 1; i <= count; i++) {
        html += '<span' + (i === errLineNo ? ' class="is-err"' : '') + '>' + i + '</span>';
      }
      gutter.innerHTML = html;
    }
    syncEditorScroll();
  }

  function setChecks(res) {
    if (!checksEl) return;
    var ok = !!(res && res.ok);
    var checks = (res && res.checks) || {};
    var rodOk = !!checks.rod && !(res && res.line && /род|отдан/i.test(res.error || ''));
    var sovOk = !!checks.sovest;
    var dictOk = checks.lizards === 0;
    var states = { rod: rodOk, sovest: sovOk, slovar: dictOk };
    $$('.check', checksEl).forEach(function (el) {
      var key = el.getAttribute('data-check');
      var val = !!states[key];
      var b = el.querySelector('b');
      if (b) b.textContent = val ? '✓' : '✗';
      el.classList.toggle('is-ok', val);
      el.classList.toggle('is-bad', !val);
    });
    checksEl.setAttribute('data-result', ok ? 'ok' : 'error');
  }

  function resetChecks() {
    if (!checksEl) return;
    $$('.check', checksEl).forEach(function (el) {
      var b = el.querySelector('b');
      if (b) b.textContent = '—';
      el.classList.remove('is-ok', 'is-bad');
    });
    checksEl.removeAttribute('data-result');
  }

  function resetOutput(msg) {
    if (outEl) {
      outEl.innerHTML = '';
      var p = document.createElement('p');
      p.className = 'terminal__hint';
      p.textContent = msg || 'Печь ждёт первой тверди. Нажми «Ковать» или Ctrl+Enter.';
      outEl.appendChild(p);
    }
    if (termEl) termEl.classList.remove('is-error', 'is-ok');
    if (stateEl) stateEl.textContent = 'ждёт';
    resetChecks();
  }

  function renderResult(res) {
    if (!outEl) return;
    outEl.innerHTML = '';
    var lines = (res && res.output) || [];
    lines.forEach(function (line) {
      var d = document.createElement('div');
      d.className = 'out__line' + (line === 'Гойда!' ? ' out__goyda' : '');
      d.textContent = line;
      outEl.appendChild(d);
    });
    if (!res.ok) {
      var err = document.createElement('div');
      err.className = 'out__err';
      err.textContent = 'Кривда' + (res.line ? ' (строка ' + res.line + ')' : '') + ': ' + (res.error || 'непонятно что');
      outEl.appendChild(err);
    } else if (!lines.length) {
      var quiet = document.createElement('div');
      quiet.className = 'out__line';
      quiet.textContent = 'Тишина. Твердь выкована, но сказать пока нечего.';
      outEl.appendChild(quiet);
    }
    if (termEl) {
      termEl.classList.toggle('is-error', !res.ok);
      termEl.classList.toggle('is-ok', !!res.ok);
    }
    if (stateEl) stateEl.textContent = res.ok ? 'твердь выкована' : 'кривда';
    setChecks(res);
    errLineNo = res.ok ? null : (res.line || null);
    updateEditor();
    if (outEl) outEl.scrollTop = 0;
  }

  function runCode() {
    if (!codeEl) return;
    if (!LANG || typeof LANG.run !== 'function') {
      resetOutput('Печь не загрузилась: нет ядра языка. Проверь, что assets/js/rust.js на месте.');
      if (termEl) termEl.classList.add('is-error');
      if (stateEl) stateEl.textContent = 'поломка';
      return;
    }
    var src = codeEl.value;
    var res;
    try {
      res = LANG.run(src);
    } catch (e) {
      res = {
        ok: false, output: [],
        checks: { rod: false, sovest: false, lizards: 1 },
        error: 'Печь задымилась: ' + (e && e.message ? e.message : String(e)),
        line: null
      };
    }
    if (res.ok) {
      kovanoCount += 1;
      store.set(KEYS.runs, String(kovanoCount));
      renderHeroStatus();
    }
    if (stateEl) stateEl.textContent = 'куёт…';
    if (forge) {
      forge.classList.remove('is-forging');
      void forge.offsetWidth;
      forge.classList.add('is-forging');
      window.clearTimeout(forgeTimer);
      forgeTimer = window.setTimeout(function () { forge.classList.remove('is-forging'); }, 460);
    }
    window.clearTimeout(runTimer);
    var token = ++runToken;
    var finish = function () {
      if (token !== runToken) return;
      renderResult(res);
      addLetopis(res);
    };
    if (reduceMotion) finish();
    else runTimer = window.setTimeout(finish, 300);
  }

  function setActiveTab(id) {
    $$('.tab', tabsEl || document).forEach(function (t) {
      var on = t.getAttribute('data-ex') === id;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
  }

  function loadExample(id) {
    var ex = byId[id];
    if (!ex || !codeEl) return;
    currentId = id;
    codeEl.value = ex.code;
    if (fileEl) fileEl.textContent = ex.file;
    if (noteEl) noteEl.textContent = ex.note;
    errLineNo = null;
    setActiveTab(id);
    updateEditor();
    resetOutput();
    if (codeEl.scrollTop) codeEl.scrollTop = 0;
    if (codeEl.scrollLeft) codeEl.scrollLeft = 0;
    syncEditorScroll();
  }

  function buildTabs() {
    if (!tabsEl) return;
    tabsEl.innerHTML = '';
    examples.forEach(function (ex) {
      var b = document.createElement('button');
      b.className = 'tab';
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', 'false');
      b.setAttribute('data-ex', ex.id);
      b.textContent = ex.tab;
      b.addEventListener('click', function () { loadExample(ex.id); });
      tabsEl.appendChild(b);
    });
  }

  function downloadCode() {
    if (!codeEl) return;
    var ex = byId[currentId];
    var name = ex ? ex.file : 'летопись.руст';
    if (ex && codeEl.value.trim() !== ex.code.trim()) name = 'летопись.руст';
    var blob = new Blob([codeEl.value], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
    if (downloadBtn) {
      var old = downloadBtn.textContent;
      downloadBtn.textContent = 'Скачано: ' + name;
      downloadBtn.classList.add('is-done');
      window.setTimeout(function () {
        downloadBtn.textContent = old;
        downloadBtn.classList.remove('is-done');
      }, 1500);
    }
  }

  function copyCode() {
    if (!codeEl || !copyBtn) return;
    var text = codeEl.value;
    var done = function (ok) {
      copyBtn.textContent = ok ? 'Скопировано' : 'Не вышло';
      copyBtn.classList.toggle('is-done', ok);
      window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(function () {
        copyBtn.textContent = 'Скопировать';
        copyBtn.classList.remove('is-done');
      }, 1500);
    };
    var fallback = function () {
      var ok = false;
      try {
        var prev = codeEl.value;
        codeEl.value = text;
        codeEl.focus();
        codeEl.select();
        ok = document.execCommand('copy');
        codeEl.value = prev;
        codeEl.setSelectionRange(0, 0);
        updateEditor();
      } catch (e) { ok = false; }
      done(ok);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    } else {
      fallback();
    }
  }

  if (codeEl) {
    buildTabs();
    codeEl.addEventListener('input', function () {
      errLineNo = null;
      updateEditor();
    });
    codeEl.addEventListener('scroll', syncEditorScroll, { passive: true });
    codeEl.addEventListener('keydown', function (ev) {
      if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
        ev.preventDefault();
        runCode();
      }
    });
    if (runBtn) runBtn.addEventListener('click', runCode);
    if (resetBtn) resetBtn.addEventListener('click', function () {
      if (currentId) loadExample(currentId);
      else if (codeEl) { codeEl.value = ''; updateEditor(); resetOutput(); }
    });
    if (copyBtn) copyBtn.addEventListener('click', copyCode);
    if (downloadBtn) downloadBtn.addEventListener('click', downloadCode);
    if (examples.length) loadExample(examples[0].id);
  }

  /* ── Счёт: 13 монет и живой счётчик ────────────────────── */
  var NUM_NAMES = ['ноль', 'целковый', 'полушка', 'четвертушка', 'осьмушка', 'пудовичок',
    'медячок', 'серебрячок', 'золотничок', 'девятичок', 'десятичок'];
  var COIN_VALS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 40, 100];
  var COIN_JOKES = {
    'ноль': 'Ноль — не пустота, а чистая наковальня. С него начинают и им же сбивают счёт.',
    'целковый': 'Целковый — один. Один молот, одна наковальня, одна верная мысль.',
    'полушка': 'Полушка — два. Два берега у Байкала, два глаза у нерпы, две руки у кузнеца.',
    'четвертушка': 'Четвертушка — три. Три опоры языка: твердь, род и Печь.',
    'осьмушка': 'Осьмушка — четыре. Четыре кружки кваса — и цикл уже пишется сам.',
    'пудовичок': 'Пудовичок — пять. Пять пудов — ноша для доброго кузнеца, а не для ящера.',
    'медячок': 'Медячок — шесть. Звенит звонко, а весит ровно столько, сколько обещал.',
    'серебрячок': 'Серебрячок — семь. Семь вёрст до дома — и ни одной лишней зависимости.',
    'золотничок': 'Золотничок — восемь. Восемь — уже не случайность, а выкованная закономерность.',
    'девятичок': 'Девятичок — девять. Девять витязей в строю — и десятый не нужен.',
    'десятичок': 'Десятичок — десять. Ровно столько пальцев нужно, чтобы показать счёт, и на один меньше, чем у ящера.',
    'сорок': 'Сорок — как у людей. Единственное число, которое не пришлось перековывать.',
    'сто': 'Сто — предел короткой расписки. Дальше начинаются летописи.'
  };

  function coinName(val) {
    if (val <= 10) return NUM_NAMES[val];
    if (val === 40) return 'сорок';
    return 'сто';
  }

  function rustWords(n) {
    n = clamp(Math.floor(Number(n) || 0), 0, 999);
    if (n === 0) return 'ноль';
    var units = [100, 40, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
    var parts = [];
    for (var i = 0; i < units.length; i++) {
      while (n >= units[i]) {
        parts.push(coinName(units[i]));
        n -= units[i];
      }
    }
    return parts.join(' + ');
  }

  function initCoins() {
    var box = $('#coins');
    if (!box) return;
    var wordEl = $('#coinWord');
    var numEl = $('#coinNum');
    var jokeEl = $('#coinJoke');

    function selectCoin(val, animate) {
      var name = coinName(val);
      var btns = $$('.coin', box);
      btns.forEach(function (b) {
        var on = Number(b.getAttribute('data-val')) === val;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on && animate) {
          b.classList.remove('is-clink');
          void b.offsetWidth;
          b.classList.add('is-clink');
          window.setTimeout(function () { b.classList.remove('is-clink'); }, 480);
        }
      });
      if (wordEl) wordEl.textContent = name;
      if (numEl) numEl.textContent = String(val);
      if (jokeEl) jokeEl.textContent = COIN_JOKES[name] || (name + ' — ' + val + '.');
    }

    COIN_VALS.forEach(function (val) {
      var b = document.createElement('button');
      b.className = 'coin';
      b.type = 'button';
      b.setAttribute('data-val', String(val));
      b.setAttribute('data-num', coinName(val));
      b.setAttribute('aria-pressed', 'false');
      var n = document.createElement('span');
      n.className = 'coin__num';
      n.textContent = String(val);
      var nm = document.createElement('span');
      nm.className = 'coin__name';
      nm.textContent = coinName(val);
      b.appendChild(n);
      b.appendChild(nm);
      b.addEventListener('click', function () {
        selectCoin(val, true);
        playDrop();
      });
      box.appendChild(b);
    });

    selectCoin(10, false);
  }

  function initCounter() {
    var input = $('#countInput');
    var expr = $('#countExpr');
    var digits = $('#countDigits');
    if (!input || !expr || !digits) return;

    function current() {
      var n = parseInt(String(input.value).replace(/[^\d]/g, ''), 10);
      return isNaN(n) ? 0 : clamp(n, 0, 999);
    }
    function render(n) {
      expr.textContent = rustWords(n);
      digits.textContent = String(n);
    }
    function set(n) {
      n = clamp(Math.round(Number(n) || 0), 0, 999);
      input.value = String(n);
      render(n);
    }

    input.addEventListener('input', function () {
      var raw = String(input.value).replace(/[^\d]/g, '');
      if (raw === '') { render(0); return; }
      var n = parseInt(raw, 10);
      if (isNaN(n)) n = 0;
      if (n > 999) { n = 999; input.value = '999'; }
      render(n);
    });
    input.addEventListener('change', function () { set(current()); });
    input.addEventListener('blur', function () { set(current()); });

    var plus1 = $('#countPlus1');
    var plus10 = $('#countPlus10');
    var minus1 = $('#countMinus1');
    var zero = $('#countZero');
    if (plus1) plus1.addEventListener('click', function () { set(current() + 1); });
    if (plus10) plus10.addEventListener('click', function () { set(current() + 10); });
    if (minus1) minus1.addEventListener('click', function () { set(current() - 1); });
    if (zero) zero.addEventListener('click', function () { set(0); });

    set(0);
  }

  /* ── Род: Илья → витязь ────────────────────────────────── */
  function initRod() {
    var ilya = $('#rodIlya');
    var ilyaName = $('#rodIlyaName');
    var ilyaSub = $('#rodIlyaSub');
    var vityaz = $('#rodVityaz');
    var vityazName = $('#rodVityazName');
    var vityazSub = $('#rodVityazSub');
    var give = $('#rodGive');
    var reset = $('#rodReset');
    var msg = $('#rodMsg');
    if (!give) return;
    var state = 0;

    function render() {
      if (state === 0) {
        if (ilya) { ilya.classList.add('is-owned'); ilya.classList.remove('is-archive'); }
        if (ilyaName) ilyaName.textContent = 'Илья';
        if (ilyaSub) ilyaSub.textContent = 'владелец · богатырь';
        if (vityaz) vityaz.classList.remove('is-lit');
        if (vityazName) vityazName.textContent = 'витязь';
        if (vityazSub) vityazSub.textContent = 'пусто';
        give.textContent = 'Отдать Илью';
        if (reset) reset.hidden = true;
      } else {
        if (ilya) { ilya.classList.remove('is-owned'); ilya.classList.add('is-archive'); }
        if (ilyaName) ilyaName.textContent = 'Илья (архив)';
        if (ilyaSub) ilyaSub.textContent = 'имя закрыто';
        if (vityaz) vityaz.classList.add('is-lit');
        if (vityazName) vityazName.textContent = 'витязь';
        if (vityazSub) vityazSub.textContent = 'Илья · сила 40';
        give.textContent = 'Прочитать Илью';
        if (reset) reset.hidden = false;
      }
    }

    give.addEventListener('click', function () {
      if (state === 0) {
        state = 1;
        render();
        if (msg) { msg.classList.remove('is-error'); msg.textContent = 'Илья передан по чести: витязь теперь владелец.'; }
      } else {
        if (msg) { msg.classList.add('is-error'); msg.textContent = 'Кривда: уже отдан в другой род. Чужое не берём.'; }
      }
    });
    if (reset) reset.addEventListener('click', function () {
      state = 0;
      if (msg) { msg.classList.remove('is-error'); msg.textContent = ''; }
      render();
    });
    render();
  }

  /* ── Дружина: список, длина, индексы ───────────────────── */
  function initDruzh() {
    var list = $('#druzhList');
    var lenEl = $('#druzhLen');
    var firstEl = $('#druzhFirst');
    var selIdxEl = $('#druzhSelIdx');
    var selValEl = $('#druzhSelVal');
    var toggle = $('#druzhToggle');
    if (!list || !toggle) return;
    var squad = ['Илья', 'Добрыня', 'Алёша'];
    var selected = 0;

    function render() {
      list.innerHTML = '';
      squad.forEach(function (name, i) {
        var li = document.createElement('li');
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'druzh__pick' + (i === selected ? ' is-active' : '');
        b.setAttribute('data-idx', String(i));
        b.setAttribute('aria-pressed', i === selected ? 'true' : 'false');
        var idx = document.createElement('span');
        idx.className = 'druzh__idx';
        idx.textContent = String(i);
        var nm = document.createElement('span');
        nm.textContent = name;
        b.appendChild(idx);
        b.appendChild(nm);
        b.addEventListener('click', function () {
          selected = i;
          render();
        });
        li.appendChild(b);
        list.appendChild(li);
      });
      if (lenEl) lenEl.textContent = String(squad.length);
      if (firstEl) firstEl.textContent = '"' + squad[0] + '"';
      if (selIdxEl) selIdxEl.textContent = selected === 0 ? 'ноль' : String(selected);
      if (selValEl) selValEl.textContent = '"' + squad[selected] + '"';
      toggle.textContent = squad.length > 3 ? 'Убрать Вольгу' : 'Добавить Вольгу';
    }

    toggle.addEventListener('click', function () {
      if (squad.length > 3) {
        squad.pop();
        selected = Math.min(selected, squad.length - 1);
      } else {
        squad.push('Вольга');
        selected = squad.length - 1;
      }
      render();
    });
    render();
  }

  /* ── Байкал: глубина, круги, нерпа ─────────────────────── */
  function initBaikal() {
    var svg = $('#bkSvg');
    var depth = $('#depth');
    var label = $('#depthLabel');
    var stopTop = $('#bkStopTop');
    var stopBot = $('#bkStopBot');
    var ripples = $('#bkRipples');
    var head = $('#nerpaHead');
    if (!svg) return;

    function mix(a, b, t) {
      return 'rgb(' + a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }).join(', ') + ')';
    }

    function setDepth(v) {
      var t = clamp(Number(v) || 0, 0, 100) / 100;
      if (stopTop) stopTop.setAttribute('stop-color', mix([24, 104, 116], [3, 17, 23], t));
      if (stopBot) stopBot.setAttribute('stop-color', mix([7, 36, 44], [2, 8, 12], t));
      if (label) {
        label.textContent = t < 0.33 ? 'светлая вода' : (t < 0.66 ? 'глубина' : 'тёмная глубина');
      }
      $$('.bk-wave', svg).forEach(function (wave, i) {
        wave.style.animationDuration = ((8 + i * 1.5) * (0.6 + t * 0.9)).toFixed(2) + 's';
      });
      svg.setAttribute('data-depth', String(Math.round(t * 100)));
    }

    if (depth) {
      depth.addEventListener('input', function () { setDepth(depth.value); });
      setDepth(depth.value);
    }

    svg.addEventListener('pointerdown', function (ev) {
      var rect = svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var x = ((ev.clientX - rect.left) / rect.width) * 640;
      var y = ((ev.clientY - rect.top) / rect.height) * 420;
      if (y < 276 || !ripples) return;
      var c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      c.setAttribute('cx', x.toFixed(1));
      c.setAttribute('cy', y.toFixed(1));
      c.setAttribute('r', '4');
      c.setAttribute('class', 'bk-ripple');
      ripples.appendChild(c);
      var remove = function () { if (c.parentNode) c.parentNode.removeChild(c); };
      c.addEventListener('animationend', remove);
      window.setTimeout(remove, 1700);
      while (ripples.children.length > 4) ripples.removeChild(ripples.firstChild);
      if (audioOn) playDrop();
    }, { passive: true });

    if (head && !reduceMotion) {
      svg.addEventListener('pointermove', function (ev) {
        var rect = svg.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        var nx = clamp(((ev.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
        var ny = clamp(((ev.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
        var rot = clamp(nx * 8, -8, 8);
        var dy = clamp(ny * 2, -2, 2);
        head.style.transform = 'translateY(' + dy.toFixed(2) + 'px) rotate(' + rot.toFixed(2) + 'deg)';
      }, { passive: true });
      svg.addEventListener('pointerleave', function () {
        head.style.transform = '';
      }, { passive: true });
    }
  }

  /* ── Общие счётчики и летопись ─────────────────────────── */
  var kovanoCount = parseInt(store.get(KEYS.runs, '0'), 10) || 0;
  var goydaCount = parseInt(store.get(KEYS.goyda, '0'), 10) || 0;

  function renderHeroStatus() {
    var kEl = $('#heroKovano');
    var gEl = $('#heroGoyda');
    var fEl = $('#goydaCount');
    if (kEl) kEl.textContent = kovanoCount > 0 ? ('В Печи выковано: ' + kovanoCount) : 'Печь ещё холодна';
    if (gEl) gEl.textContent = 'Гойда сказано: ' + goydaCount;
    if (fEl) fEl.textContent = 'Гойда сказано: ' + goydaCount;
  }

  function loadLetopis() {
    try {
      var arr = JSON.parse(store.get(KEYS.letopis, '[]'));
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (r) { return r && typeof r === 'object'; }).slice(0, 8);
    } catch (e) { return []; }
  }

  function saveLetopis(list) {
    store.set(KEYS.letopis, JSON.stringify(list.slice(0, 8)));
  }

  function renderLetopis() {
    var box = $('#letopisList');
    if (!box) return;
    var list = loadLetopis();
    box.innerHTML = '';
    if (!list.length) {
      var p = document.createElement('p');
      p.className = 'letopis-empty';
      p.textContent = 'Летопись пока пуста. Выкуй первую твердь в Печи — и она появится здесь.';
      box.appendChild(p);
      return;
    }
    list.forEach(function (rec) {
      var item = document.createElement('article');
      item.className = 'letopis__item';
      var time = document.createElement('time');
      time.className = 'letopis__time';
      time.textContent = rec.t || '--:--';
      var file = document.createElement('span');
      file.className = 'letopis__file';
      file.textContent = rec.name || 'твердь.руст';
      var badge = document.createElement('span');
      badge.className = 'letopis__badge ' + (rec.ok ? 'is-ok' : 'is-bad');
      badge.textContent = rec.ok ? 'гойда' : 'кривда';
      var res = document.createElement('span');
      res.className = 'letopis__res';
      res.textContent = rec.result || '';
      item.appendChild(time);
      item.appendChild(file);
      item.appendChild(badge);
      item.appendChild(res);
      box.appendChild(item);
    });
  }

  function addLetopis(res) {
    var d = new Date();
    var stamp = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    var result;
    if (res.ok) {
      var lines = res.output || [];
      var first = null;
      for (var i = 0; i < lines.length; i++) {
        if (lines[i] !== 'Гойда!') { first = lines[i]; break; }
      }
      if (first === null) first = lines[0] || 'Гойда!';
      result = first;
    } else {
      result = 'Кривда: ' + (res.error || 'ошибка');
    }
    var list = loadLetopis();
    list.unshift({
      t: stamp,
      name: (fileEl && fileEl.textContent) || 'твердь.руст',
      result: result,
      ok: !!res.ok
    });
    saveLetopis(list);
    renderLetopis();
  }

  function initLetopis() {
    renderLetopis();
    var clear = $('#letopisClear');
    if (!clear) return;
    var timer = 0;
    clear.addEventListener('click', function () {
      store.del(KEYS.letopis);
      renderLetopis();
      clear.textContent = 'стёрто';
      clear.classList.add('is-done');
      window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        clear.textContent = 'Очистить летопись';
        clear.classList.remove('is-done');
      }, 1500);
    });
  }

  /* ── Зарубки ───────────────────────────────────────────── */
  var ZARUBKI = [
    'Твердь не перековывают. Её либо держат, либо не куют вовсе.',
    'Чужое имя читается один раз. Второй раз Печь уже молчит.',
    'Код — не грамота: грамоту можно переписать, код — только выковать заново.',
    'Дружина славится не числом, а тем, кто стоит первым в списке.',
    'Глубина не спорит с берегом. Она просто глубже.',
    'Молот не просит вдохновения. Он просит замах.',
    'Проверка рода начинается с вопроса: а твоё ли это?',
    'Слово, отданное дважды, уже не слово, а пересказ.',
    'Вода Байкала не помнит обид, но помнит каждый камень.',
    'Гойда — не крик, а подпись под готовой работой.'
  ];

  function initZarubki() {
    var el = $('#zarubkaText');
    var next = $('#zarubkaNext');
    if (!el || !next) return;
    var idx = Math.floor(Math.random() * ZARUBKI.length);
    el.textContent = ZARUBKI[idx];
    next.addEventListener('click', function () {
      var i;
      do { i = Math.floor(Math.random() * ZARUBKI.length); } while (i === idx && ZARUBKI.length > 1);
      idx = i;
      el.textContent = ZARUBKI[idx];
      el.classList.remove('is-pop');
      void el.offsetWidth;
      el.classList.add('is-pop');
    });
  }

  /* ── Бестиарий ─────────────────────────────────────────── */
  var BEASTS = [
    {
      name: 'Змей-петаныч', tag: 'язык · три отступа',
      ico: '<path d="M6 29c5-11 12-12 17-5s10 1 8-7-10-8-14-1"/><circle cx="14" cy="13" r="1.6" fill="currentColor"/>',
      says: 'Четыре пробела — и я уважаю. Два — уже бунт.',
      fears: 'Ровного счёта от целкового до десятичка: тут его таблицы молчат.'
    },
    {
      name: 'Гидрован Ящум', tag: 'вождь · скобки',
      ico: '<path d="M7 27h26M9 24l3-12 8 7 8-7 3 12"/><path d="M20 19v5"/>',
      says: 'Так было всегда. Просто спросите у меня.',
      fears: 'Вопроса «а чьё это?». На нём он заикается.'
    },
    {
      name: 'Белогор Страуструп', tag: 'отец заимствований',
      ico: '<path d="M5 30 15 12l6 10 4-6 10 14Z"/><circle cx="28" cy="10" r="3"/>',
      says: 'Взял чужое — считай, что своё.',
      fears: 'Проверки рода: она возвращает владельцу имя.'
    },
    {
      name: 'Книга Юпитер на Тибуке', tag: 'артефакт · клетки',
      ico: '<path d="M8 8h20a4 4 0 0 1 4 4v22H12a4 4 0 0 1-4-4Z"/><path d="M8 26h24M14 14h12M14 19h9"/>',
      says: 'Всё записано. Всё сохранено. Ничего не забыто.',
      fears: 'Когда русы читают её вслух и закрывают обложку.'
    },
    {
      name: 'Казимир Победоносный', tag: 'полководец · вода',
      ico: '<path d="M20 5v30M12 13h16M10 35h20M16 27h8"/>',
      says: 'Вода — это стратегия, а не напиток.',
      fears: 'Глубины Байкала: на мелководье он ещё хорохорится.'
    },
    {
      name: 'Тихомир Зелёный', tag: 'редкий гость',
      ico: '<path d="M32 7C18 8 9 15 9 24c0 5 4 9 9 9 9 0 15-10 14-26Z"/><path d="M9 33C15 24 22 17 30 10"/>',
      says: 'Я перешёл к русам. Не спрашивайте, почему.',
      fears: 'Что его снова примут за своего и позовут на совет.'
    }
  ];

  function initBestiary() {
    var box = $('#beasts');
    if (!box) return;
    BEASTS.forEach(function (b) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'beast';
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('aria-label', b.name + ': открыть, что говорит и чего боится');
      var front = document.createElement('span');
      front.className = 'beast__face beast__face--front';
      front.innerHTML =
        '<svg class="beast__ico" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + b.ico + '</svg>' +
        '<span class="beast__tag">' + b.tag + '</span>' +
        '<span class="beast__name">' + b.name + '</span>';
      var back = document.createElement('span');
      back.className = 'beast__face beast__face--back';
      back.innerHTML =
        '<span class="beast__label">Говорит</span>' +
        '<span class="beast__txt">«' + b.says + '»</span>' +
        '<span class="beast__label">Боится</span>' +
        '<span class="beast__txt">' + b.fears + '</span>';
      btn.appendChild(front);
      btn.appendChild(back);
      btn.addEventListener('click', function () {
        var on = !btn.classList.contains('is-flipped');
        btn.classList.toggle('is-flipped', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      box.appendChild(btn);
    });
  }

  /* ── Гойда: искры, счётчик, подсветка ──────────────────── */
  var sparksRaf = 0;

  function burstSparks(btn) {
    var canvas = $('#sparks');
    var foot = $('#foot');
    if (!canvas || !foot || !btn) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var rect = foot.getBoundingClientRect();
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var br = btn.getBoundingClientRect();
    var ox = br.left - rect.left + br.width / 2;
    var oy = br.top - rect.top + br.height * 0.42;
    var parts = [];
    for (var i = 0; i < 48; i++) {
      var ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.7;
      parts.push({
        a: ang,
        v: 90 + Math.random() * 230,
        r: 1.2 + Math.random() * 2.6,
        o: 0.55 + Math.random() * 0.45,
        c: Math.random() < 0.72 ? '#e7ad6a' : '#67c9bd'
      });
    }
    var start = performance.now();
    var DUR = 580;
    if (sparksRaf) window.cancelAnimationFrame(sparksRaf);
    function frame(now) {
      var el = now - start;
      var k = clamp(el / DUR, 0, 1);
      var tt = el / 1000;
      ctx.clearRect(0, 0, rect.width, rect.height);
      for (var j = 0; j < parts.length; j++) {
        var p = parts[j];
        var x = ox + Math.cos(p.a) * p.v * tt;
        var y = oy + Math.sin(p.a) * p.v * tt + 140 * tt * tt;
        ctx.globalAlpha = (1 - k) * p.o;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(x, y, p.r * (1 - k * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (el < DUR) sparksRaf = window.requestAnimationFrame(frame);
      else { ctx.clearRect(0, 0, rect.width, rect.height); sparksRaf = 0; }
    }
    sparksRaf = window.requestAnimationFrame(frame);
  }

  function initGoyda() {
    var btn = $('#goydaBtn');
    if (!btn) return;
    var timer = 0;
    btn.addEventListener('click', function () {
      goydaCount += 1;
      store.set(KEYS.goyda, String(goydaCount));
      renderHeroStatus();
      btn.classList.remove('is-lit');
      void btn.offsetWidth;
      btn.classList.add('is-lit');
      window.clearTimeout(timer);
      timer = window.setTimeout(function () { btn.classList.remove('is-lit'); }, 1000);
      playGong();
      if (!reduceMotion) burstSparks(btn);
    });
  }

  /* ── Публичный API для проверок и запуск ───────────────── */
  window.Site = {
    audioState: function () { return { on: audioOn, ctx: !!audioCtx }; },
    state: function () {
      return { kovano: kovanoCount, goyda: goydaCount, letopis: loadLetopis().length, example: currentId };
    },
    openExample: function (id) { loadExample(id); }
  };

  initReveal();
  initSpy();
  initHeroWater();
  initCoins();
  initCounter();
  initRod();
  initDruzh();
  initBaikal();
  initLetopis();
  initZarubki();
  initBestiary();
  initGoyda();
  renderHeroStatus();
  updateProgress();
})();
