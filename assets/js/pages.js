/* РУСт 0.2 «Байкал» — обвязка подстраниц (Багиров, игра).
   Тема — тот же ключ localStorage, что и в site.js: rust-rus:theme:v1.
   Вкладки: [data-bag-tab] -> панели .bag-panel по id.
   Экзамен: рендерится из массива QUIZ в #quiz. */
(function () {
  'use strict';
  var root = document.documentElement;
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
})();
