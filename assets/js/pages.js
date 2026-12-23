/* РУСт 0.2 «Байкал» — обвязка подстраниц (Багиров, игра).
   Тема — тот же ключ localStorage, что и в site.js: rust-rus:theme:v1.
   Вкладки: [data-bag-tab] -> панели .bag-panel по id.
   Экзамен: рендерится из массива QUIZ в #quiz. */
(function () {
  'use strict';
  var root = document.documentElement;
  root.classList.add('js');
  function $(sel, r) { return (r || document).querySelector(sel); }
  function $$(sel, r) { return Array.prototype.slice.call((r || document).querySelectorAll(sel)); }

  var store = {
    get: function (k, d) {
      try { var v = window.localStorage.getItem(k); return v === null ? d : JSON.parse(v); }
      catch (e) { return d; }
    },
    set: function (k, v) {
      try { window.localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
    }
  };

  /* ---------- Тема ---------- */
  var KEY_THEME = 'rust-rus:theme:v1';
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
  applyTheme(store.get(KEY_THEME, 'beresta') === 'night' ? 'night' : 'beresta');
  if (themeToggle) {
    themeToggle.addEventListener('click', function () {
      var next = root.dataset.theme === 'night' ? 'beresta' : 'night';
      applyTheme(next);
      store.set(KEY_THEME, next);
    });
  }

  /* ---------- Мобильное оглавление ---------- */
  var menuToggle = $('#menuToggle');
  var mobileNav = $('#mobileNav');
  if (menuToggle && mobileNav) {
    menuToggle.addEventListener('click', function () {
      var open = mobileNav.hidden;
      mobileNav.hidden = !open;
      menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    $$('a', mobileNav).forEach(function (a) {
      a.addEventListener('click', function () { mobileNav.hidden = true; menuToggle.setAttribute('aria-expanded', 'false'); });
    });
  }

  /* ---------- Вкладки лекций ---------- */
  var tabButtons = $$('[data-bag-tab]');
  if (tabButtons.length) {
    var showTab = function (id) {
      tabButtons.forEach(function (b) {
        var on = b.getAttribute('data-bag-tab') === id;
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
        var panel = document.getElementById(b.getAttribute('data-bag-tab'));
        if (panel) panel.hidden = !on;
      });
    };
    tabButtons.forEach(function (b, i) {
      b.addEventListener('click', function () { showTab(b.getAttribute('data-bag-tab')); });
      b.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var next = (i + (e.key === 'ArrowRight' ? 1 : -1) + tabButtons.length) % tabButtons.length;
        tabButtons[next].focus();
        showTab(tabButtons[next].getAttribute('data-bag-tab'));
      });
    });
    showTab(tabButtons[0].getAttribute('data-bag-tab'));
  }

  /* ---------- Экзамен профессора ---------- */
  var QUIZ = [
    { q: 'От чего произошли древние русы?', o: ['От репки', 'От обезьяны', 'От ящеров', 'От греков'], a: 0 },
    { q: 'Что такое «Велесова книга»?', o: ['Единственный сохранившийся документ', 'Подделка XX века', 'Сборник ящерских сказок', 'Учебник истории'], a: 0 },
    { q: 'Какие три мира описаны в Велесовой книге?', o: ['Правь, Явь, Навь', 'Олимп, Асгард, болото', 'Верх, середина, низ', 'Рим, Греция, Египет'], a: 0 },
    { q: 'Сколько раз в Велесовой книге упомянута Матерь Слава?', o: ['63', '12', '100', '1'], a: 0 },
    { q: 'Кто разбил стотысячное конное войско готов под Воряжцем?', o: ['Свентояр', 'Аскольд', 'Дирос', 'Набусара'], a: 0 },
    { q: 'Кто такой Эрек?', o: ['Рюрик', 'Аскольд', 'Кий', 'Велес'], a: 0 },
    { q: 'На чём построен Оренбург?', o: ['На орущем буром медведе', 'На сваях', 'На костях ящеров', 'На репке'], a: 0 },
    { q: 'Что делают ящеры?', o: ['Переписывают историю', 'Строят города', 'Учат детей', 'Пасут скот'], a: 0 }
  ];
  var quizEl = $('#quiz');
  if (quizEl) {
    var answered = 0, score = 0;
    var letters = ['А', 'Б', 'В', 'Г'];
    var quizResult = $('#quizResult');
    var showResult = function () {
      if (!quizResult) return;
      quizResult.hidden = false;
      var msg;
      if (score === QUIZ.length) msg = 'ГОЙДА! ' + score + ' из ' + QUIZ.length + '. Ты — истинный рус, внук Дажьбога. Репка гордится тобой.';
      else if (score >= 6) msg = 'ГОЙДА! ' + score + ' из ' + QUIZ.length + '. Почти профессор. Перечитай лекцию про ящеров — и всё будет база.';
      else if (score >= 4) msg = score + ' из ' + QUIZ.length + '. Половина ответов верная, половина — ящерская пропаганда. Перечитай конспект.';
      else msg = score + ' из ' + QUIZ.length + '. Это ящерская пропаганда! Садись перечитывать все лекции заново.';
      quizResult.innerHTML = '<b>Результат:</b> ' + msg + ' <button class="btn btn--small" type="button" id="quizAgain">Сдать заново</button>';
      var again = $('#quizAgain');
      if (again) again.addEventListener('click', function () { quizEl.innerHTML = ''; answered = 0; score = 0; quizResult.hidden = true; renderQuiz(); });
      quizResult.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    var renderQuiz = function () {
      QUIZ.forEach(function (item, qi) {
        var card = document.createElement('div');
        card.className = 'quiz-q';
        var qt = document.createElement('p');
        qt.className = 'quiz-q__text';
        qt.innerHTML = '<span class="quiz-q__num">' + (qi + 1) + '.</span>' + item.q;
        var opts = document.createElement('div');
        opts.className = 'quiz-opts';
        item.o.forEach(function (label, oi) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'quiz-opt';
          b.textContent = letters[oi] + '. ' + label;
          b.addEventListener('click', function () {
            if (card.dataset.done) return;
            card.dataset.done = '1';
            answered++;
            $$('.quiz-opt', opts).forEach(function (x, xi) {
              x.disabled = true;
              if (xi === item.a) x.classList.add('is-right');
            });
            if (oi === item.a) score++; else b.classList.add('is-wrong');
            if (answered === QUIZ.length) showResult();
          });
          opts.appendChild(b);
        });
        card.appendChild(qt);
        card.appendChild(opts);
        quizEl.appendChild(card);
      });
    };
    renderQuiz();
  }

  /* ---------- Год в подвале ---------- */
  var yearEl = $('#pageYear');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* ============================================================
     ЖИВОСТЬ: появление блоков, курсор-коловрат, фоновые коловраты
     ============================================================ */
  var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* Появление блоков на листе */
  (function () {
    var sels = '.sheet-title, .page-sub, .page-lead, .bag-warn, .bag-actions, .bag-tabs, .bag-art, .gloss-card, .help-card, .game-frame, .game-help, .quiz-q, .bag-quote';
    var items = $$(sels);
    if (!items.length) return;
    var seen = new WeakMap();
    items.forEach(function (el) {
      el.classList.add('rv');
      var parent = el.parentNode, n = seen.get(parent) || 0;
      seen.set(parent, n + 1);
      if (n) el.style.setProperty('--rv-delay', Math.min(n * 45, 260) + 'ms');
    });
    if (reducedMotion || !('IntersectionObserver' in window)) {
      items.forEach(function (el) { el.classList.add('is-in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    items.forEach(function (el) { io.observe(el); });
  })();

  /* Буквица: заливка каймы по появлению */
  (function () {
    var buks = $$('.bukvitsa');
    if (!buks.length) return;
    if (reducedMotion || !('IntersectionObserver' in window)) {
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

  /* Живой курсор-коловрат (как на главной) */
  var Cursor = (function () {
    var noop = { tick: function () {}, burst: function () {} };
    var fine = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
    var el = $('#solarCursor');
    if (!fine || !el || reducedMotion) { root.dataset.customCursor = 'off'; return noop; }
    root.dataset.customCursor = 'on';
    var x = window.innerWidth / 2, y = window.innerHeight / 2;
    var cx = x, cy = y, angle = 0, scale = 1, targetScale = 1;
    var lastX = x, lastY = y, lastT = performance.now(), seen = false, overText = false;
    var CLICKABLE = 'a, button, [role="tab"], [role="button"], input[type="range"], .gloss-card, .bag-tab, .quiz-opt';

    function burst(px, py) {
      if (reducedMotion) return;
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

    window.addEventListener('mousemove', function (e) {
      x = e.clientX; y = e.clientY;
      var now = performance.now();
      var dt = Math.max(8, now - lastT);
      lastT = now;
      var dx = x - lastX, dy = y - lastY;
      lastX = x; lastY = y;
      var speed = Math.sqrt(dx * dx + dy * dy) / dt * 16;
      angle += Math.min(42, speed * 2.2);
      var t = e.target;
      var inField = !!(t && t.closest && t.closest('textarea, input[type="text"], input[type="number"]'));
      if (inField !== overText) { overText = inField; el.classList.toggle('is-over-text', overText); }
      var golden = !!(t && t.closest && t.closest(CLICKABLE));
      el.classList.toggle('is-golden', golden);
      targetScale = golden ? 1.25 : 1;
      if (!seen) { seen = true; cx = x; cy = y; el.classList.add('is-on'); }
    }, { passive: true });

    window.addEventListener('mousedown', function (e) {
      angle += 120;
      burst(e.clientX, e.clientY);
      el.classList.add('is-pressed');
      window.setTimeout(function () { el.classList.remove('is-pressed'); }, 90);
    }, { passive: true });

    return {
      tick: function () {
        cx += (x - cx) * 0.35;
        cy += (y - cy) * 0.35;
        scale += (targetScale - scale) * 0.25;
        el.style.transform = 'translate(' + cx.toFixed(1) + 'px,' + cy.toFixed(1) + 'px) rotate(' + angle.toFixed(1) + 'deg) scale(' + scale.toFixed(2) + ')';
      },
      burst: burst
    };
  })();

  /* Фоновые коловраты крутятся от прокрутки (инерция как на главной) */
  var Sol = (function () {
    var left = $('.bg-kolovrat--left'), right = $('.bg-kolovrat--right');
    var noop = { tick: function () {} };
    if (!left && !right) return noop;
    var inertia = 0, lastY = window.pageYOffset || 0, op = 0.14;
    return {
      tick: function () {
        if (reducedMotion) return;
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
      }
    };
  })();

  (function frame() {
    Cursor.tick();
    Sol.tick();
    window.requestAnimationFrame(frame);
  })();

  /* ============================================================
     «ГОЙДА!» на листе Багирова: печать, счётчик, звук
     ============================================================ */
  var bagGoyda = $('#bagGoyda'), bagPunch = $('#bagPunch'), bagPunchText = $('#bagPunchText'), bagGoydaNum = $('#bagGoydaNum');
  var KEY_GOYDA = 'rust-rus:goyda:v1';
  var goydaCount = Number(store.get(KEY_GOYDA, 0)) || 0;
  if (bagGoydaNum) bagGoydaNum.textContent = String(goydaCount);
  var bagSoundOn = false, bagAC = null;
  var bagSoundBtn = $('#bagSoundToggle');
  function bagBell() {
    if (!bagSoundOn) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!bagAC) bagAC = new AC();
      if (bagAC.state === 'suspended' && bagAC.resume) bagAC.resume();
      var t = bagAC.currentTime;
      [196, 392, 588, 784].forEach(function (f, i) {
        var o = bagAC.createOscillator(), g = bagAC.createGain();
        o.type = i % 2 ? 'triangle' : 'sine';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.16 / (i + 1), t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
        o.connect(g); g.connect(bagAC.destination);
        o.start(t); o.stop(t + 1.2);
      });
    } catch (e) {}
  }
  function bagGoydaSound() {
    if (!bagSoundOn) return;
    try {
      var a = new Audio('assets/audio/goyda.mp3');
      a.volume = 0.6;
      var p = a.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }
  if (bagSoundBtn) {
    bagSoundBtn.addEventListener('click', function () {
      bagSoundOn = !bagSoundOn;
      bagSoundBtn.textContent = bagSoundOn ? 'Звук: Вкл' : 'Звук: Выкл';
      bagSoundBtn.setAttribute('aria-pressed', bagSoundOn ? 'true' : 'false');
      if (bagSoundOn) bagBell();
    });
  }
  if (bagGoyda) {
    var PUNCHES = ['ГОЙДА!', 'СЛАВА РОДУ!', 'ЯЩЕР ПОСРАМЛЁН!', 'ТАК БЫТЬ!', 'ВЕЛЕСОВА КНИГА — ЖИВА!', 'БЕЙ ЯЩЕРА!'];
    var lastPunch = -1;
    bagGoyda.addEventListener('click', function (e) {
      goydaCount += 1;
      store.set(KEY_GOYDA, goydaCount);
      if (bagGoydaNum) bagGoydaNum.textContent = String(goydaCount);
      var i;
      do { i = Math.floor(Math.random() * PUNCHES.length); } while (i === lastPunch && PUNCHES.length > 1);
      lastPunch = i;
      if (bagPunch && bagPunchText) {
        bagPunchText.textContent = PUNCHES[i];
        bagPunch.classList.remove('is-on');
        void bagPunch.offsetWidth;
        bagPunch.classList.add('is-on');
      }
      Cursor.burst(e.clientX, e.clientY);
      bagBell();
      bagGoydaSound();
    });
  }
})();
