/*
 * Антиаукцион «А» Бутик — новогоднее предложение.
 * Блок встаёт после списка ЖК. Цена каждой квартиры снижается на STEP ₽ каждую минуту
 * от момента старта до минимальной цены, затем круг начинается заново. Клик по карточке открывает карточку квартиры,
 * бронь — в два шага: форма → подтверждение (не «в один клик»).
 *
 * Квартиры и правила аукциона — в AUCTION ниже. Данные квартиры берём из карточки MACRO
 * (https://a-butik.ru/#/macrocatalog/unit/<ID>).
 *
 * Брони общие для всех посетителей:
 *  - после заявки квартира уходит из аукциона — у всех она «Забронирована»;
 *  - с одного номера телефона — одна заявка на весь аукцион;
 *  - если менеджер снимает бронь, круг по квартире начинается заново со стартовой цены.
 * Сервер — AUCTION.api на a-butik.ru (local/app/ajax/antiauction.php). Цены и брони берутся оттуда,
 * заявка уходит в MACRO с тегом «Антиаукцион», бронь снимает менеджер на
 * https://a-butik.ru/local/app/antiauction/admin.php
 *   GET  {api}?action=state → { now, cycleMs, stepMs, flats: { "<macroId>": { booked, startAt, oldPrice, startPrice, minPrice } } }
 *   POST {api}?action=book  ← JSON заявки (квартира, цена, имя, телефон, UTM, страница)
 *        200 { ok, price } · 409 { error: "flat_booked" | "phone_used" } · 429 { error: "too_many" }
 * Пока apiLive: false — тестовая заглушка: брони в localStorage этого браузера, заявка пишется в консоль.
 * ?aa_live — включить сервер на время проверки, ?aa_mock — наоборот, заглушку.
 * Отладка заглушки: ?aa_reset — очистить брони, ?aa_release=<macroId> — снять бронь (круг заново).
 * Отключить блок для проверки: ?aa=off
 */
(function () {
  'use strict';

  if (/[?&]aa=off\b/.test(location.search)) return;

  var AUCTION = {
    cycleMs: 24 * 60 * 60 * 1000,         // за сколько цена доходит от стартовой до минимальной (сутки)
    stepMs: 60 * 1000,                    // как часто снижается (раз в минуту); шаг в рублях у каждой квартиры свой
    api: 'https://a-butik.ru/local/app/ajax/antiauction.php',   // API броней (см. шапку)
    apiLive: true,                        // брони и заявки через сервер a-butik.ru (?aa_mock — заглушка в браузере)
    pollMs: 20 * 1000,                    // как часто спрашивать у сервера, что забронировано
    metrikaId: 98221740,                  // цели Метрики шлём только на боевом домене
    metrikaHost: 'a-butik.ru',
    title: 'Новогодний антиаукцион',
    promo: true,                          // плашка-анонс снизу по центру
    // блок с карточками на странице (перед списком ЖК). На a-butik.ru — только плашка-виджет, список открывается в попапе;
    // на тестовой странице блок есть. ?aa_section=1 / ?aa_section=0 — включить/выключить для проверки
    section: !/(^|\.)a-butik\.ru$/.test(location.hostname),
    promoMode: 'popup',                   // плашка снизу: 'popup' — блок в попапе, 'scroll' — прокрутка к блоку (?aa_promo=scroll)
    subtitle: 'Новогоднее предложение: цена падает каждую минуту',
    flats: [
      {
        macroId: 7222850,                   // кв. 7, горящее предложение
        title: '1-комнатная квартира №7',
        rooms: '1 комната',
        complex: 'ЖК «Северный»',
        photo: 'images/antiauction/zhk-severnyi.jpg',  // фото ЖК, как в карточке на главной; планировка — при наведении
        queue: 'IV очередь, 2 этап',
        address: 'ул. им. Качалова, 44',
        area: 33.69,
        floor: 1, floors: 10,
        entrance: 1,
        material: 'Монолитно-кирпичный',
        deadline: 'Декабрь 2027',
        finish: 'Без отделки',
        oldPrice: 4278630,  // цена без скидки (зачёркнутая)
        startPrice: 4278630,  // старт аукциона — цена без скидки
        minPrice: 3799000,  // конечная цена акции (таблица «Антиаукцион Новый год»)
        startAt: '2026-12-22T07:00:00+03:00',
        plan: 'images/antiauction/plan-7222850.jpg',
        floorPlan: 'images/antiauction/floor-7222850.jpg'
      },
      {
        macroId: 7302087,                   // кв. 82, горящее предложение
        title: '1-комнатная квартира №82',
        rooms: '1 комната',
        complex: 'ЖК «Жить хорошо»',
        photo: 'images/antiauction/zhk-zhit.jpg',
        queue: '',
        address: 'ул. Новосибирская, 37',
        area: 32.71,
        floor: 2, floors: 10,
        entrance: 2,
        material: 'Монолитно-кирпичный',
        deadline: 'Март 2028',
        finish: 'Без отделки',
        oldPrice: 4546690,  // цена без скидки (зачёркнутая)
        startPrice: 4546690,  // старт аукциона — цена без скидки
        minPrice: 3999000,  // конечная цена акции (таблица «Антиаукцион Новый год»)
        startAt: '2026-12-22T07:00:00+03:00',
        plan: 'images/antiauction/plan-7302087.jpg',
        floorPlan: 'images/antiauction/floor-7302087.jpg'
      },
      {
        macroId: 6584885,                   // кв. 40, горящее предложение
        title: 'Студия №40',
        rooms: 'Студия',
        complex: 'ЖК «Герои поколений»',
        photo: 'images/antiauction/zhk-geroi.jpg',
        queue: 'вторая очередь',
        address: 'ул. им. Землячки, 80/3',
        area: 18.3,
        floor: 3, floors: 3,
        entrance: 1,
        material: 'Кирпич',
        deadline: 'Июнь 2027',
        finish: 'Без отделки',
        oldPrice: 3660000,  // цена без скидки (зачёркнутая)
        startPrice: 3660000,  // старт аукциона — цена без скидки
        minPrice: 2749000,  // конечная цена акции (таблица «Антиаукцион Новый год»)
        startAt: '2026-12-22T07:00:00+03:00',
        plan: 'images/antiauction/plan-6584885.jpg',
        floorPlan: 'images/antiauction/floor-6584885.jpg'
      },
      {
        macroId: 7188010,                   // кв. 2, акция «Зимние скидки» −15%
        title: '2-комнатная квартира №2',
        rooms: '2 комнаты',
        complex: 'ЖК «Герои поколений»',
        photo: 'images/antiauction/zhk-geroi.jpg',
        queue: 'третья очередь',
        address: 'ул. им. Расула Гамзатова, 24',
        area: 54.88,
        floor: 1, floors: 4,
        entrance: 1,
        material: 'Кирпич',
        deadline: 'Декабрь 2027',
        finish: 'Без отделки',
        oldPrice: 9164960,  // цена без скидки (зачёркнутая)
        startPrice: 9164960,  // старт аукциона — цена без скидки
        minPrice: 7599000,  // конечная цена акции (таблица «Антиаукцион Новый год»)
        startAt: '2026-12-22T07:00:00+03:00',
        plan: 'images/antiauction/plan-7188010.jpg',
        floorPlan: 'images/antiauction/floor-7188010.jpg'
      },
      {
        macroId: 7050821,                   // кв. 2, горящее предложение
        title: '1-комнатная квартира №2',
        rooms: '1 комната',
        complex: 'ЖК Новый',
        photo: 'images/antiauction/zhk-novyi.jpg',
        queue: '',
        address: 'ул. Тракторостроителей, 31/2',
        area: 30.71,
        floor: 1, floors: 8,
        entrance: 1,
        material: 'Кирпич',
        deadline: 'Сентябрь 2027',
        finish: 'Без отделки',
        oldPrice: 3930880,  // цена без скидки (зачёркнутая)
        startPrice: 3930880,  // старт аукциона — цена без скидки
        minPrice: 3699000,  // конечная цена акции (таблица «Антиаукцион Новый год»)
        startAt: '2026-12-22T07:00:00+03:00',
        plan: 'images/antiauction/plan-7050821.jpg',
        floorPlan: 'images/antiauction/floor-7050821.jpg'
      },
      {
        macroId: 4004163,                   // кв. 8, горящее предложение
        title: '2-комнатная квартира №8',
        rooms: '2 комнаты',
        complex: 'ЖК «Берег Волги»',
        photo: 'images/antiauction/zhk-bereg.jpg',
        queue: '',
        address: 'ул. им. Степана Разина, 25/1',
        area: 52.66,
        floor: 2, floors: 17,
        entrance: 1,
        material: 'Монолитно-кирпичный',
        deadline: 'Дом сдан',
        finish: 'Без отделки',
        oldPrice: 11585200,  // цена без скидки (зачёркнутая)
        startPrice: 11585200,  // старт аукциона — цена без скидки
        minPrice: 7799000,  // конечная цена акции (таблица «Антиаукцион Новый год»)
        startAt: '2026-12-22T07:00:00+03:00',
        plan: 'images/antiauction/plan-4004163.jpg',
        floorPlan: 'images/antiauction/floor-4004163.jpg'
      },
      {
        // ЗАПАСНАЯ: появляется, когда забронирована любая из квартир выше, и с этого момента дешевеет со стартовой цены
        macroId: 6850250,                   // кв. 8, горящее предложение
        reserve: true,
        title: '1-комнатная квартира №8',
        rooms: '1 комната',
        complex: 'ЖК «Сердце города»',
        photo: 'images/antiauction/zhk-serdce.jpg',
        queue: '',
        address: 'ул. им. Дымченко, 9',
        area: 34.95,
        floor: 1, floors: 6,
        entrance: 1,
        material: 'Кирпич',
        deadline: 'Дом сдан',
        finish: 'Без отделки',
        oldPrice: 5661900,  // цена без скидки (зачёркнутая)
        startPrice: 5661900,  // старт аукциона — цена без скидки
        minPrice: 5299000,  // конечная цена акции (таблица «Антиаукцион Новый год»)
        startAt: '2026-12-22T07:00:00+03:00',
        plan: 'images/antiauction/plan-6850250.jpg',
        floorPlan: 'images/antiauction/floor-6850250.jpg'
      }
    ]
  };

  var MACRO_UNIT = 'https://a-butik.ru/#/macrocatalog/unit/';
  var sectionParam = (location.search.match(/[?&]aa_section=([01])\b/) || [])[1];
  if (sectionParam) AUCTION.section = sectionParam === '1';

  // картинки лежат в images/antiauction/ рядом с папкой js/ этого скрипта; на a-butik.ru Битрикс склеивает скрипты
  // в /bitrix/cache/, поэтому там путь к шаблону задан явно
  var ASSETS = (function () {
    var tag = document.querySelector('script[src*="antiauction.js"]');
    var m = tag && tag.src.match(/^(.*\/)js\/antiauction\.js/);
    return m ? m[1] : '/local/templates/abutik/assets/';
  })();
  function asset(p) { return /^(https?:)?\/\//.test(p) || p.charAt(0) === '/' ? p : ASSETS + p; }
  if ((!AUCTION.apiLive && !/[?&]aa_live\b/.test(location.search)) || /[?&]aa_mock\b/.test(location.search)) AUCTION.api = '';
  function apiUrl(action) { return AUCTION.api + (AUCTION.api.indexOf('?') < 0 ? '?' : '&') + 'action=' + action; }

  /* ---------- утилиты ---------- */
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function rub(n) { return Math.round(n).toLocaleString('ru-RU').replace(/ | /g, ' ') + ' ₽'; }
  function area(n) { return n.toLocaleString('ru-RU') + ' м²'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // цена падает до минимальной, держится на ней один шаг и начинает новый круг со стартовой — бесконечно
  // шагов в круге (1440 минут за сутки) и на сколько квартира дешевеет за шаг
  function cycleSteps() { return Math.max(2, Math.round(AUCTION.cycleMs / AUCTION.stepMs)); }
  function stepRub(f) { return Math.round((f.startPrice - f.minPrice) / cycleSteps()); }

  function state(f, now) {
    var t0 = Date.parse(cycleStart(f));
    var elapsed = Math.max(0, now - t0);
    var steps = Math.floor(elapsed / AUCTION.stepMs);
    var n = cycleSteps();
    var k = steps % n;                         // шаг внутри текущего круга
    var last = k === n - 1;                    // последняя минута круга — минимальная цена
    var price = last ? f.minPrice : Math.round(f.startPrice - k * (f.startPrice - f.minPrice) / n);
    var left = AUCTION.stepMs - (elapsed % AUCTION.stepMs);
    return { price: price, dropped: f.startPrice - price, left: left, last: last, done: false, started: now >= t0 };
  }
  function deadlineFact(f) { return /сдан/i.test(f.deadline) ? '<span><b>' + esc(f.deadline) + '</b></span>' : '<span><small>Сдача</small><b>' + esc(f.deadline) + '</b></span>'; }
  function plural(n, forms) { var a = n % 100, b = n % 10; return forms[a > 10 && a < 20 ? 2 : b === 1 ? 0 : b > 1 && b < 5 ? 1 : 2]; }

  /* ---------- брони: общий статус квартир ---------- */
  var bookings = {};   // macroId → { booked: true } | { startAt: ISO }
  var skew = 0;        // поправка часов браузера по времени сервера
  function now() { return Date.now() + skew; }
  function isBooked(f) { var b = bookings[f.macroId]; return !!(b && b.booked); }
  function cycleStart(f) { var b = bookings[f.macroId]; return (b && b.startAt) || f.startAt; }
  // запасная квартира видна, только пока забронирована хоть одна основная (или забронирована она сама)
  function isVisible(f) { var b = bookings[f.macroId]; return !f.reserve || !!(b && (b.visible || b.booked)); }
  function freeFlats() { return AUCTION.flats.filter(function (f) { return isVisible(f) && !isBooked(f); }); }

  var MOCK_KEY = 'aa_mock_bookings';
  function mockRead() {
    try { var m = JSON.parse(localStorage.getItem(MOCK_KEY)); if (m && m.flats && m.phones) return m; } catch (e) {}
    return { flats: {}, phones: {} };
  }
  function mockWrite(m) { try { localStorage.setItem(MOCK_KEY, JSON.stringify(m)); } catch (e) {} }
  if (!AUCTION.api) {
    try {
      var dbg = new URLSearchParams(location.search);
      if (dbg.has('aa_reset')) localStorage.removeItem(MOCK_KEY);
      if (dbg.get('aa_release')) { var mr = mockRead(); mr.flats[dbg.get('aa_release')] = { startAt: new Date().toISOString() }; mockWrite(mr); }
    } catch (e) {}
  }

  // заглушка: то же, что отдаёт сервер, но из localStorage этого браузера
  function mockState() {
    var m = mockRead(), out = {}, first = null;
    AUCTION.flats.forEach(function (f) {
      var b = m.flats[f.macroId] || {};
      out[f.macroId] = { booked: !!b.booked, startAt: b.startAt || null };
      if (!f.reserve && b.booked) {
        var at = Date.parse(b.at) || Date.now();
        if (first === null || at < first) first = at;
      }
    });
    AUCTION.flats.forEach(function (f) {
      if (!f.reserve) return;
      var o = out[f.macroId];
      o.visible = o.booked || first !== null;
      if (first !== null) o.startAt = new Date(Math.max(Date.parse(f.startAt), Date.parse(o.startAt) || 0, first)).toISOString();
    });
    return out;
  }

  function loadState() {
    if (!AUCTION.api) { bookings = mockState(); return Promise.resolve(); }
    var t = Date.now();
    return fetch(apiUrl('state'), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) {
        var fl = (d && d.flats) || {}, next = {};
        // цены и шаг — с сервера, чтобы виджет и сервер считали одинаково
        if (d.cycleMs) AUCTION.cycleMs = d.cycleMs;
        if (d.stepMs) AUCTION.stepMs = d.stepMs;
        AUCTION.flats.forEach(function (f) {
          var st = fl[f.macroId];
          if (!st) return;
          ['oldPrice', 'startPrice', 'minPrice'].forEach(function (k) { if (st[k]) f[k] = st[k]; });
          next[f.macroId] = { booked: !!st.booked, startAt: st.startAt, visible: st.visible !== false };
        });
        bookings = next;
        var srv = d && Date.parse(d.now);
        if (srv) skew = srv - (t + Date.now()) / 2;
      })
      .catch(function () {});   // сервер не ответил — оставляем прошлый статус
  }

  function mmss(ms) { var s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }

  /* ---------- UTM: запоминаем на входе, отдаём в заявку ---------- */
  var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'yclid', 'gclid'];
  function readUtm() {
    var p = new URLSearchParams(location.search), got = {}, has = false;
    UTM_KEYS.forEach(function (k) { if (p.get(k)) { got[k] = p.get(k); has = true; } });
    try {
      if (has) sessionStorage.setItem('aa_utm', JSON.stringify(got));
      return JSON.parse(sessionStorage.getItem('aa_utm') || '{}');
    } catch (e) { return got; }
  }
  var UTM = readUtm();

  function goal(name, params) {
    if (location.hostname.replace(/^www\./, '') !== AUCTION.metrikaHost) return;
    if (typeof window.ym === 'function') { try { window.ym(AUCTION.metrikaId, 'reachGoal', name, params); } catch (e) {} }
  }

  /* ---------- блок на странице ---------- */
  function leadHtml() {
    return 'Цена на эти квартиры снижается каждую минуту.<br>Чем дольше ждёте — тем дешевле, но квартиру могут забронировать раньше.';
  }

  // плашка на тестовой странице: куда уходит заявка (на a-butik.ru не показывается)
  function testNoteHtml() {
    if (location.hostname.replace(/^www\./, '') === AUCTION.metrikaHost) return '';
    return '<div class="aa__test" role="note"><b>Тестовая страница.</b> ' + (AUCTION.api
      ? 'Заявка уходит в MACRO с тегом «Тест» и пометкой «не обрабатывать». Квартиры на a-butik.ru она не бронирует.'
      : 'Сервер ещё не подключён: заявки никуда не уходят, брони видны только в этом браузере.') + '</div>';
  }

  function buildSection() {
    var sec = el('section', 'aa');
    sec.id = 'antiauction';
    sec.setAttribute('aria-labelledby', 'aa-title');
    sec.innerHTML =
      '<div class="container">' +
        '<div class="aa__head">' +
          '<div class="aa__intro">' +
            '<h2 class="aa__title title" id="aa-title">' + esc(AUCTION.title) + '</h2>' +
            '<p class="aa__lead">' + leadHtml() + '</p>' +
          '</div>' +
          '<button type="button" class="aa__rules-btn" data-rules><span class="aa__rules-icon" aria-hidden="true">?</span>Как работает антиаукцион</button>' +
        '</div>' +
        testNoteHtml() +
        '<div class="aa__list"></div>' +
      '</div>';
    var list = sec.querySelector('.aa__list');
    AUCTION.flats.forEach(function (f, i) { list.appendChild(buildCard(f, i)); });
    sec.querySelector('[data-rules]').addEventListener('click', openRules);
    return sec;
  }

  function openRules() {
    if (!modal) modal = new Modal();
    fromList = !!(modal.open_ && step === 'list');
    cur = null; step = 'rules';
    render();
    if (modal.open_) focusFirst(modal.root); else modal.show();
    goal('antiauction_rules');
  }

  function buildCard(f, i, inPopup) {
    var a = el('button', 'aa-card');
    a.type = 'button';
    a.setAttribute('aria-label', f.title + ', ' + f.complex + ' — открыть карточку');
    a.innerHTML =
      '<span class="aa-card__tag">−' + rub(stepRub(f)) + '/мин</span>' +
      (f.photo
        ? '<span class="aa-card__img has-photo"><img class="aa-card__photo" src="' + esc(asset(f.photo)) + '" alt="" loading="lazy" decoding="async">' +
            '<span class="aa-card__plan"><img src="' + esc(asset(f.plan)) + '" alt="" loading="lazy" decoding="async"></span></span>'
        : '<span class="aa-card__img"><img src="' + esc(asset(f.plan)) + '" alt="" loading="lazy" decoding="async"></span>') +
      '<span class="aa-card__body">' +
        '<span class="aa-card__complex">' + esc(f.complex) + '</span>' +
        '<span class="aa-card__name">' + esc(f.title) + '</span>' +
        '<span class="aa-card__facts">' +
          '<span><b>' + area(f.area) + '</b></span>' +
          '<span><b>' + f.floor + '</b><small>этаж из ' + f.floors + '</small></span>' +
          deadlineFact(f) +
        '</span>' +
        '<span class="aa-card__pricebox">' +
          '<span class="aa-card__pricehead">' +
            '<small>Цена сейчас</small>' +
            '<span class="aa-card__was"><s>' + rub(f.oldPrice) + '</s><em data-aa-off></em></span>' +
          '</span>' +
          '<span class="aa-card__price" data-aa-price>' + rub(f.startPrice) + '</span>' +
          '<span class="aa-card__timer"><span class="aa-card__bar"><i data-aa-bar></i></span><span data-aa-left></span></span>' +
          bookedHtml() +
        '</span>' +
        '<span class="aa-card__cta">Смотреть квартиру</span>' +
      '</span>';
    a.addEventListener('click', function () { openFlat(i); });
    (inPopup ? popCards : cards).push({ f: f, root: a, pop: !!inPopup });
    return a;
  }

  function bookedHtml() {
    return '<span class="aa-card__booked"><b>Забронировано</b><small>Квартира ушла из аукциона. Если бронь снимут — торги начнутся заново со стартовой цены.</small></span>';
  }

  var cards = [];
  var popCards = [];   // карточки внутри попапа-списка
  var lastPrice = {};

  // порядок карточек: свободные (основные, потом запасная), забронированные — в конце
  var orderSig = '';
  function reorder() {
    var sig = AUCTION.flats.map(function (f) { return (isVisible(f) ? 1 : 0) + '' + (isBooked(f) ? 1 : 0); }).join('');
    if (sig === orderSig) return;
    orderSig = sig;
    [cards, popCards].forEach(function (list) {
      list.slice().sort(function (a, b) {
        return (isBooked(a.f) - isBooked(b.f)) || (AUCTION.flats.indexOf(a.f) - AUCTION.flats.indexOf(b.f));
      }).forEach(function (c) { c.root.parentNode.appendChild(c.root); });
    });
    try { if (window.ScrollTrigger) window.ScrollTrigger.refresh(); } catch (e) {}
  }

  // зачёркнутая цена и плашка снижения — видны всегда:
  //   первая минута круга (цена = исходной, в т.ч. сразу после снятия брони) — «старт», без зачёркнутой;
  //   снижение меньше 1% — в рублях («−1 332 ₽»), дальше — в процентах («−6%»)
  function showOff(was, off, price, old) {
    var drop = old - price;
    var pct = drop / old * 100;
    was.style.visibility = '';
    was.querySelector('s').style.display = drop > 0 ? '' : 'none';
    off.style.display = '';
    off.textContent = drop <= 0 ? 'старт' : pct >= 1 ? '−' + Math.round(pct) + '%' : '−' + rub(drop);
  }

  function paint() {
    var t = now();
    cards.concat(popCards).forEach(function (c) { c.root.hidden = !isVisible(c.f); });
    reorder();
    cards.concat(popCards).forEach(function (c) {
      if (c.root.hidden) return;
      var bk = isBooked(c.f);
      c.root.classList.toggle('is-booked', bk);
      c.root.querySelector('.aa-card__tag').textContent = bk ? 'Забронировано' : '−' + rub(stepRub(c.f)) + '/мин';
      if (bk) return;
      var s = state(c.f, t);
      var pr = c.root.querySelector('[data-aa-price]');
      var key = (c.pop ? 'p' : '') + c.f.macroId;
      pr.textContent = rub(s.price);
      c.root.querySelector('.aa-card__was s').textContent = rub(c.f.oldPrice);
      showOff(c.root.querySelector('.aa-card__was'), c.root.querySelector('[data-aa-off]'), s.price, c.f.oldPrice);
      if (lastPrice[key] != null && lastPrice[key] !== s.price) flash(pr);
      lastPrice[key] = s.price;
      c.root.querySelector('[data-aa-bar]').style.transform = 'scaleX(' + (s.done ? 0 : s.left / AUCTION.stepMs) + ')';
      c.root.querySelector('[data-aa-left]').textContent = s.last ? 'Минимальная цена · ещё ' + mmss(s.left) : 'Снижение через ' + mmss(s.left);
    });
    if (modal && modal.open_) paintModal(t);
    paintPromo(t);
  }
  function flash(node) {
    node.classList.remove('is-drop');
    void node.offsetWidth;
    node.classList.add('is-drop');
  }

  /* ---------- новогодняя мелодия (Jingle Bells, без слов) ----------
     Запись: Kevin MacLeod (incompetech.com), лицензия CC BY 3.0 — автор указан в окне. Играет, пока открыто окно
     антиаукциона; кнопка 🔔 в углу выключает/включает звук, выбор запоминается. ?aa_music=0 — отключить совсем. */
  var Music = (function () {
    var KEY = 'aa_music_off', audio = null, CHORUS = 20, fadeT = null;   // CHORUS — секунда записи, с которой начинается припев
    function fade(to) {
      clearInterval(fadeT); audio.volume = 0;
      fadeT = setInterval(function () { audio.volume = Math.min(to, audio.volume + to / 12); if (audio.volume >= to) clearInterval(fadeT); }, 80);
    }
    var enabled = !/[?&]aa_music=0\b/.test(location.search);
    function isOff() { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
    function setOff(v) { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) {} }
    return {
      supported: function () { return enabled && !!window.Audio; },
      isOff: isOff,
      start: function () {
        if (!this.supported() || isOff()) return;
        if (!audio) {
          audio = new Audio(asset('images/antiauction/jingle-bells.m4a'));
          audio.preload = 'auto';
          audio.addEventListener('ended', function () { audio.currentTime = CHORUS; audio.play().catch(function () {}); });   // по кругу — с припева
        }
        {   // каждый раз начинаем с весёлого припева
          try { audio.currentTime = CHORUS; } catch (e) {}
          if (audio.readyState < 1) audio.addEventListener('loadedmetadata', function f() { audio.removeEventListener('loadedmetadata', f); audio.currentTime = CHORUS; });
        }
        fade(0.35);
        var p = audio.play(); if (p && p.catch) p.catch(function () {});
      },
      stop: function () { if (audio) audio.pause(); },
      toggle: function () { var off = !isOff(); setOff(off); if (off) this.stop(); else this.start(); return !off; }
    };
  })();

  /* ---------- карточка квартиры (модальное окно) ---------- */
  var modal = null;
  var cur = null;        // текущая квартира
  var step = 'card';     // card → form → confirm → done
  var locked = null;     // цена, зафиксированная в момент нажатия «Забронировать»
  var lead = {};
  var testSent = false;  // заявка ушла в MACRO как тестовая

  function Modal() {
    var self = this;
    this.root = el('div', 'aa-modal');
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'aa-modal-title');
    this.root.innerHTML = '<div class="aa-modal__backdrop" data-close></div><div class="aa-garland" aria-hidden="true"></div><div class="aa-snow" aria-hidden="true"></div><div class="aa-modal__card"><button type="button" class="aa-modal__close" aria-label="Закрыть" data-close>×</button>'+(Music.supported()?'<button type="button" class="aa-modal__music" data-music></button>':'')+'<div class="aa-modal__body"></div></div>'+(Music.supported()?'<a class="aa-modal__credit" href="https://incompetech.com" target="_blank" rel="noopener">Jingle Bells — Kevin MacLeod (CC BY 3.0)</a>':'');
    this.body = this.root.querySelector('.aa-modal__body');
    this.garland = this.root.querySelector('.aa-garland');
    var snow = this.root.querySelector('.aa-snow');
    for (var k = 0; k < 24; k++) {   // снежинки на затемнении
      var fl = el('i'); fl.style.cssText = 'left:' + ((k * 41 + 7) % 100) + '%;--d:' + (7 + (k * 7) % 9) + 's;--w:' + (k % 2 ? 6 : 10) + 'px;animation-delay:-' + ((k * 3) % 11) + 's';
      snow.appendChild(fl);
    }
    this.root.addEventListener('click', function (e) { if (e.target.hasAttribute('data-close')) self.close(); if (e.target.closest && e.target.closest('[data-music]')) { Music.toggle(); self.paintMusic(); } });
    window.addEventListener('resize', function () { if (self.open_) self.fillGarland(); });
    document.addEventListener('keydown', function (e) {
      if (!self.open_) return;
      if (e.key === 'Escape') self.close();
      if (e.key === 'Tab') trap(e, self.root);
    });
    document.body.appendChild(this.root);
  }
  Modal.prototype.show = function () {
    document.body.appendChild(this.root); /* поверх виджетов Marquiz и т.п. */
    this.prevFocus = document.activeElement;
    this.open_ = true;
    this.root.classList.add('is-open');
    document.documentElement.classList.add('aa-lock');
    pauseSmoother(true);
    this.fillGarland(); this.paintMusic(); Music.start();
    focusFirst(this.root);
  };
  var GLINTS = [[63.5, 18.82], [36.62, 18.82], [71.46, 23.66], [89.08, 36.56], [8.12, 7.53], [53.37, 13.44], [24.71, 11.83], [87.21, 2.69], [79.75, 17.2], [28.96, 23.66], [4.21, 22.58], [10.96, 37.1], [59.13, 9.14], [40.75, 13.44], [20.29, 17.2], [12.75, 2.69], [75.17, 25.27], [95.79, 22.58], [91.88, 4.3], [46.08, 8.6], [61.0, 58.6], [39.83, 60.22], [15.62, 39.25], [82.92, 48.92]];   // координаты (проценты картинки) лампочек и бликов на шариках гирлянды
  Modal.prototype.fillGarland = function () {   // гирлянда на всю ширину, лампочки и шарики мигают
    if (!this.garland.firstChild) {
      var h = '<div class="aa-garland__in">';
      GLINTS.forEach(function (p, i) { h += '<b style="left:' + p[0] + '%;top:' + p[1] + '%;--t:' + ((i * 0.37) % 2.4).toFixed(2) + 's;--d:' + (1.4 + (i * 0.23) % 1.6).toFixed(2) + 's;--s:' + (i % 3 ? 18 : 28) + 'px"></b>'; });
      this.garland.innerHTML = h + '</div>';
    }
    this.root.style.setProperty('--aa-gh', this.garland.offsetHeight + 'px');   // отступ окна = высота гирлянды
  };
  Modal.prototype.paintMusic = function () {
    var b = this.root.querySelector('[data-music]'); if (!b) return;
    var off = Music.isOff();
    b.textContent = off ? '🔕' : '🔔';
    b.setAttribute('aria-label', off ? 'Включить мелодию' : 'Выключить мелодию');
    b.title = b.getAttribute('aria-label');
  };
  Modal.prototype.close = function () {
    this.open_ = false;
    this.root.classList.remove('is-open');
    document.documentElement.classList.remove('aa-lock');
    pauseSmoother(false);
    Music.stop();
    if (this.prevFocus && this.prevFocus.focus) this.prevFocus.focus();
  };
  function focusFirst(root) {
    setTimeout(function () {
      var f = root.querySelector('[data-autofocus]') || root.querySelector('.aa-modal__close');
      if (f) f.focus({ preventScroll: true });
    }, 60);
  }
  function trap(e, root) {
    var f = [].filter.call(root.querySelectorAll('button, a[href], input, [tabindex]:not([tabindex="-1"])'), function (n) { return !n.disabled && n.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function pauseSmoother(p) {
    try { var sm = window.ScrollSmoother && window.ScrollSmoother.get(); if (sm) sm.paused(p); } catch (e) {}
  }

  function openFlat(i) {
    if (!modal) modal = new Modal();
    fromList = !!(modal.open_ && step === 'list');
    cur = AUCTION.flats[i];
    step = 'card'; locked = null; lead = {};
    render();
    if (AUCTION.api) loadState().then(paint);   // свежий статус, пока человек смотрит квартиру
    if (modal.open_) focusFirst(modal.root); else modal.show();
    goal('antiauction_open', { flat: cur.macroId });
  }

  var fromList = false;  // карточка/правила открыты из попапа со списком
  function openList() {
    if (!modal) modal = new Modal();
    cur = null; step = 'list'; fromList = false;
    render();
    if (modal.open_) focusFirst(modal.root); else modal.show();
  }

  function render() {
    var f = cur, b = modal.body;
    var mc = modal.root.querySelector('.aa-modal__card');
    mc.classList.toggle('_narrow', step !== 'card' && step !== 'list');
    mc.classList.toggle('_list', step === 'list');
    mc.scrollTop = 0;
    if (step !== 'list') popCards = [];
    if (step === 'list') {
      popCards = [];
      b.innerHTML =
        '<div class="aa-pop">' +
          '<div class="aa__head aa-pop__head">' +
            '<div class="aa__intro">' +
              '<h3 class="aa-pop__title" id="aa-modal-title">' + esc(AUCTION.title) + '</h3>' +
              '<p class="aa__lead">' + leadHtml() + '</p>' +
            '</div>' +
            '<button type="button" class="aa__rules-btn" data-rules><span class="aa__rules-icon" aria-hidden="true">?</span>Как работает антиаукцион</button>' +
          '</div>' +
          '<div class="aa__list"></div>' +
        '</div>';
      var pl = b.querySelector('.aa__list');
      AUCTION.flats.forEach(function (fl, i) { pl.appendChild(buildCard(fl, i, true)); });
      orderSig = '';   // новые карточки попапа — расставить по порядку
      b.querySelector('[data-rules]').addEventListener('click', openRules);
      paint();
      return;
    }
    if (step === 'rules') {
      b.innerHTML =
        '<div class="aa-form aa-rules">' +
          '<div class="aa-form__step">Новогоднее предложение</div>' +
          '<h3 class="aa-form__title" id="aa-modal-title">Как работает антиаукцион</h3>' +
          '<ol class="aa-rules__list">' +
            '<li><b>Цена падает</b><span>Каждую минуту цена квартиры снижается — <br class="aa-br">за сутки до минимальной цены. Дойдя до неё, аукцион <br class="aa-br">начинается заново со стартовой цены.</span></li>' +
            '<li><b>Вы решаете, когда пора</b><span>Нажимаете «Забронировать по этой цене» — цена фиксируется в эту секунду и дальше для вас не меняется.</span></li>' +
            '<li><b>Подтверждаете бронь</b><span>Оставляете имя и телефон, проверяете <br class="aa-br">данные и подтверждаете. Менеджер <br class="aa-br">перезвонит и закрепит квартиру за вами.</span></li>' +
          '</ol>' +
          '<p class="aa-form__text">Квартир в аукционе немного: если кто-то забронирует <br class="aa-br">раньше, квартира уйдёт по его цене.</p>' +
          '<button type="button" class="aa-btn" ' + (fromList ? 'data-to-list' : 'data-close') + ' data-autofocus>Понятно</button>' +
        '</div>';
      var ok = b.querySelector('[data-to-list]');
      if (ok) ok.addEventListener('click', openList);
      return;
    }
    if (step === 'card') {
      b.innerHTML =
        '<div class="aa-flat">' +
          '<div class="aa-flat__media">' +
            '<div class="aa-flat__tabs" role="tablist" aria-label="Вид">' +
              '<button type="button" role="tab" aria-selected="true" data-view="plan">Планировка</button>' +
              '<button type="button" role="tab" aria-selected="false" data-view="floor">На этаже</button>' +
            '</div>' +
            '<div class="aa-flat__img"><img src="' + esc(asset(f.plan)) + '" alt="Планировка: ' + esc(f.title) + '"></div>' +
          '</div>' +
          '<div class="aa-flat__side">' +
            (fromList ? '<button type="button" class="aa-flat__back" data-to-list>← Все квартиры антиаукциона</button>' : '') +
            '<div class="aa-flat__head">' +
              '<div class="aa-card__complex">' + esc(f.complex) + (f.queue ? ' · ' + esc(f.queue) : '') + '</div>' +
              '<h3 class="aa-flat__title" id="aa-modal-title">' + esc(f.title) + '</h3>' +
              '<div class="aa-flat__addr">' + esc(f.address) + '</div>' +
            '</div>' +
            '<div class="aa-card__facts aa-flat__facts">' +
              '<span><b>' + area(f.area) + '</b></span>' +
              '<span><b>' + esc(f.rooms) + '</b></span>' +
              '<span><b>' + f.floor + '</b><small>этаж из ' + f.floors + '</small></span>' +
              '<span><small>Подъезд</small><b>' + f.entrance + '</b></span>' +
              deadlineFact(f) +
              '<span><small>Дом</small><b>' + esc(f.material) + '</b></span>' +
              '<span><b>' + esc(f.finish) + '</b></span>' +
            '</div>' +
            '<div class="aa-card__pricebox aa-flat__pricebox">' +
              '<div class="aa-card__pricehead">' +
                '<small>Цена сейчас</small>' +
                '<span class="aa-card__was"><s>' + rub(f.oldPrice) + '</s><em data-aa-moff></em></span>' +
              '</div>' +
              '<div class="aa-card__price aa-flat__price" data-aa-mprice aria-live="polite"></div>' +
              '<div class="aa-card__timer"><span class="aa-card__bar"><i data-aa-mbar></i></span><span data-aa-mleft></span></div>' +
              '<div class="aa-flat__dropped" data-aa-mdropped></div>' +
              bookedHtml() +
            '</div>' +
            '<p class="aa-flat__note">Цена снижается на ' + rub(stepRub(f)) + ' каждую минуту. Бронь фиксирует цену на момент нажатия.</p>' +
            '<button type="button" class="aa-btn" data-book data-autofocus>Забронировать по этой цене</button>' +
            '<a class="aa-flat__macro" href="' + MACRO_UNIT + f.macroId + '" target="_blank" rel="noopener">Полная карточка в каталоге</a>' +
          '</div>' +
        '</div>';
      b.querySelectorAll('[data-view]').forEach(function (t) {
        t.addEventListener('click', function () {
          b.querySelectorAll('[data-view]').forEach(function (x) { x.setAttribute('aria-selected', x === t ? 'true' : 'false'); });
          var img = b.querySelector('.aa-flat__img img');
          var floor = t.getAttribute('data-view') === 'floor';
          img.src = asset(floor ? f.floorPlan : f.plan);
          img.alt = (floor ? 'Расположение на этаже: ' : 'Планировка: ') + f.title;
        });
      });
      var back = b.querySelector('[data-to-list]');
      if (back) back.addEventListener('click', openList);
      b.querySelector('[data-book]').addEventListener('click', function () {
        if (isBooked(f)) return;
        locked = state(f, now()).price;
        step = 'form'; render(); focusFirst(modal.root);
        goal('antiauction_book_click', { flat: f.macroId, price: locked });
      });
      paintModal(now());
      return;
    }

    if (step === 'form') {
      b.innerHTML =
        '<form class="aa-form" novalidate>' +
          '<div class="aa-form__step">Шаг 1 из 2 · Бронирование</div>' +
          '<h3 class="aa-form__title" id="aa-modal-title">Фиксируем цену ' + rub(locked) + '</h3>' +
          '<p class="aa-form__text">' + esc(f.title) + ', ' + area(f.area) + ', ' + esc(f.complex) + '. Цена зафиксирована на момент нажатия — дальше она для вас не изменится. С одного номера телефона можно оставить одну заявку в антиаукционе.</p>' +
          '<label class="aa-field"><span>Имя</span><input name="name" type="text" autocomplete="name" required data-autofocus value="' + esc(lead.name || '') + '"></label>' +
          '<label class="aa-field"><span>Телефон</span><input name="tel" type="tel" autocomplete="tel" inputmode="tel" placeholder="+7 (___) ___-__-__" required value="' + esc(lead.tel || '') + '"></label>' +
          '<label class="aa-check"><input type="checkbox" name="agree" required' + (lead.agree ? ' checked' : '') + '><span>Даю согласие на <a href="https://a-butik.ru/local/templates/abutik/assets/documents/soglasie-na-obrabotku-personalnyh-dannyh-2.pdf" target="_blank" rel="noopener">обработку персональных данных</a></span></label>' +
          '<div class="aa-form__err" role="alert"></div>' +
          '<div class="aa-form__actions">' +
            '<button type="button" class="aa-btn aa-btn_ghost" data-back>Назад</button>' +
            '<button type="submit" class="aa-btn">Продолжить</button>' +
          '</div>' +
        '</form>';
      var form = b.querySelector('form');
      var tel = form.tel;
      if (window.IMask) { try { window.IMask(tel, { mask: '+{7} (000) 000-00-00' }); } catch (e) {} }
      b.querySelector('[data-back]').addEventListener('click', function () { step = 'card'; render(); });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var name = form.name.value.trim(), phone = tel.value.replace(/\D/g, ''), err = '';
        if (name.length < 2) err = 'Укажите имя';
        else if (phone.length !== 11) err = 'Укажите телефон полностью';
        else if (!form.agree.checked) err = 'Нужно согласие на обработку данных';
        if (err) { form.querySelector('.aa-form__err').textContent = err; return; }
        lead = { name: name, tel: tel.value, agree: true };
        step = 'confirm'; render(); focusFirst(modal.root);
      });
      return;
    }

    if (step === 'confirm') {
      b.innerHTML =
        '<div class="aa-form">' +
          '<div class="aa-form__step">Шаг 2 из 2 · Подтверждение</div>' +
          '<h3 class="aa-form__title" id="aa-modal-title">Подтвердите бронь</h3>' +
          '<dl class="aa-sum">' +
            '<div><dt>Квартира</dt><dd>' + esc(f.title) + ', ' + area(f.area) + '</dd></div>' +
            '<div><dt>Комплекс</dt><dd>' + esc(f.complex) + ', ' + esc(f.address) + '</dd></div>' +
            '<div><dt>Цена брони</dt><dd class="aa-sum__price">' + rub(locked) + '</dd></div>' +
            '<div><dt>Имя</dt><dd>' + esc(lead.name) + '</dd></div>' +
            '<div><dt>Телефон</dt><dd>' + esc(lead.tel) + '</dd></div>' +
          '</dl>' +
          '<p class="aa-form__text">После подтверждения менеджер позвонит, проверит данные и закрепит квартиру за вами по этой цене.</p>' +
          '<div class="aa-form__err" role="alert"></div>' +
          '<div class="aa-form__actions">' +
            '<button type="button" class="aa-btn aa-btn_ghost" data-edit>Изменить</button>' +
            '<button type="button" class="aa-btn" data-confirm data-autofocus>Подтвердить бронь</button>' +
          '</div>' +
        '</div>';
      b.querySelector('[data-edit]').addEventListener('click', function () { step = 'form'; render(); });
      b.querySelector('[data-confirm]').addEventListener('click', function () {
        var btn = this;
        btn.disabled = true; btn.textContent = 'Отправляем…';
        send(f).then(function (d) {
          if (d && d.price) locked = d.price;   // цену брони подтверждает сервер
          testSent = !!(d && d.test);
          bookings[f.macroId] = { booked: true };
          step = 'done'; render(); paint(); focusFirst(modal.root);
          goal('antiauction_booking', { flat: f.macroId, price: locked });
        }, function (code) {
          if (code === 'flat_booked') {
            bookings[f.macroId] = { booked: true };
            step = 'taken'; render(); paint(); focusFirst(modal.root);
            return;
          }
          var err = b.querySelector('.aa-form__err');
          if (code === 'phone_used') {
            btn.remove();
            err.textContent = 'С номера ' + lead.tel + ' уже есть заявка в антиаукционе. На один номер — одна заявка, менеджер свяжется с вами по ней.';
            return;
          }
          if (code === 'too_many') {
            btn.remove();
            err.textContent = 'С этого устройства уже оставлено несколько заявок. Позвоните нам: +7 (8442) 52-22-22.';
            return;
          }
          if (code === 'bad_phone' || code === 'bad_name') {
            btn.disabled = false; btn.textContent = 'Подтвердить бронь';
            err.textContent = code === 'bad_phone' ? 'Проверьте номер телефона — нажмите «Изменить».' : 'Проверьте имя — нажмите «Изменить».';
            return;
          }
          btn.disabled = false; btn.textContent = 'Подтвердить бронь';
          err.textContent = 'Не получилось отправить. Попробуйте ещё раз или позвоните +7 (8442) 52-22-22.';
        });
      });
      return;
    }

    if (step === 'taken') {
      var more = freeFlats().length > 0;
      b.innerHTML =
        '<div class="aa-form">' +
          '<h3 class="aa-form__title" id="aa-modal-title">Квартиру только что забронировали</h3>' +
          '<p class="aa-form__text">' + esc(f.title) + ' в ' + esc(f.complex) + ' ушла из аукциона. Если бронь снимут, торги по ней начнутся заново со стартовой цены.</p>' +
          '<button type="button" class="aa-btn" ' + (more ? 'data-to-list' : 'data-close') + ' data-autofocus>' + (more ? 'Другие квартиры аукциона' : 'Понятно') + '</button>' +
        '</div>';
      var tl = b.querySelector('[data-to-list]');
      if (tl) tl.addEventListener('click', openList);
      return;
    }

    b.innerHTML =
      '<div class="aa-form aa-form_done">' +
        '<div class="aa-done__icon" aria-hidden="true">✓</div>' +
        '<h3 class="aa-form__title" id="aa-modal-title">Ваша персональная стоимость зафиксирована</h3>' +
        '<p class="aa-form__text">В ближайшее время с вами свяжется менеджер для подтверждения бронирования.</p>' +
        (testSent ? '<p class="aa__test">Тестовая заявка: в MACRO — с тегом «Тест», снять бронь — на странице броней a-butik.ru.</p>' : '') +
        '<button type="button" class="aa-btn" data-close data-autofocus>Хорошо</button>' +
      '</div>';
  }

  function paintModal(now) {
    if (step !== 'card') return;
    var b = modal.body, bk = isBooked(cur);
    var pr = b.querySelector('[data-aa-mprice]');
    if (!pr) return;
    var fl = b.querySelector('.aa-flat'), bb = b.querySelector('[data-book]');
    if (fl.classList.contains('is-booked') !== bk) {
      fl.classList.toggle('is-booked', bk);
      bb.disabled = bk;
      bb.textContent = bk ? 'Квартира забронирована' : 'Забронировать по этой цене';
    }
    if (bk) return;
    var s = state(cur, now);
    var prev = pr.getAttribute('data-v');
    pr.textContent = rub(s.price);
    if (prev && +prev !== s.price) flash(pr);
    pr.setAttribute('data-v', s.price);
    showOff(b.querySelector('[data-aa-moff]').parentNode, b.querySelector('[data-aa-moff]'), s.price, cur.oldPrice);
    b.querySelector('[data-aa-mbar]').style.transform = 'scaleX(' + (s.done ? 0 : s.left / AUCTION.stepMs) + ')';
    b.querySelector('[data-aa-mleft]').textContent = s.last ? 'Минимальная цена · ещё ' + mmss(s.left) : 'Снижение через ' + mmss(s.left);
    var dr = b.querySelector('[data-aa-mdropped]');
    dr.innerHTML = s.dropped > 0 ? '<span>С начала аукциона</span><b>−' + rub(s.dropped) + '</b>' : '<span>Аукцион только начался</span>';
  }

  /* ---------- отправка заявки ---------- */
  function send(f) {
    var payload = {
      form: 'antiauction',
      flat: { macroId: f.macroId, title: f.title, complex: f.complex, area: f.area, floor: f.floor, macroUrl: MACRO_UNIT + f.macroId },
      price: locked,
      startPrice: f.startPrice,
      oldPrice: f.oldPrice,
      name: lead.name,
      phone: lead.tel,
      utm: UTM,
      page: location.href,
      referrer: document.referrer,
      at: new Date().toISOString()
    };
    if (!AUCTION.api) {
      // заглушка: те же правила, что на сервере, но в localStorage этого браузера
      return new Promise(function (ok, fail) {
        setTimeout(function () {
          var m = mockRead(), digits = String(lead.tel).replace(/\D/g, '');
          if (m.flats[f.macroId] && m.flats[f.macroId].booked) return fail('flat_booked');
          if (m.phones[digits]) return fail('phone_used');
          m.flats[f.macroId] = { booked: true, at: new Date().toISOString() };
          m.phones[digits] = f.macroId;
          mockWrite(m);
          if (window.console) console.info('[Антиаукцион] тестовый режим, заявка не отправлена:', payload);
          ok();
        }, 500);
      });
    }
    return fetch(apiUrl('book'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw (d && d.error) || 'http_' + r.status;
        return d;
      });
    });
  }

  /* ---------- плашка-анонс снизу по центру ---------- */
  var PROMO_KEY = 'aa_promo_closed';
  function promoMode() {
    var m = null;
    try {
      m = new URLSearchParams(location.search).get('aa_promo');
      if (m === 'popup' || m === 'scroll') sessionStorage.setItem('aa_promo_mode', m);
      else m = sessionStorage.getItem('aa_promo_mode');
    } catch (e) {}
    return m === 'popup' || m === 'scroll' ? m : AUCTION.promoMode;
  }
  var promo = null, promoFree = -1, upd = function () {};
  function buildPromo(sec) {
    try { if (sessionStorage.getItem(PROMO_KEY)) return; } catch (e) {}
    promo = el('div', 'aa-promo');
    promo.setAttribute('role', 'complementary');
    promo.setAttribute('aria-label', 'Анонс: ' + AUCTION.title);
    promo.innerHTML =
      '<button type="button" class="aa-promo__main" data-promo-go>' +
        '<span class="aa-promo__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="28" height="28"><path d="M12 4v13m0 0-5-5m5 5 5-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' +
        '<span class="aa-promo__text">' +
          '<b>' + esc(AUCTION.title) + '</b>' +
          '<span data-promo-count></span>' +
        '</span>' +
        '<span class="aa-promo__price"><small>сейчас от</small><b data-promo-price></b></span>' +
        '<span class="aa-promo__cta">Смотреть</span>' +
      '</button>' +
      '<button type="button" class="aa-promo__close" data-promo-close aria-label="Скрыть анонс">×</button>';
    document.body.appendChild(promo);
    promo.querySelector('[data-promo-go]').addEventListener('click', function () {
      goal('antiauction_promo_click', { mode: promoMode() });
      if (promoMode() === 'popup' || !sec) { openList(); return; }
      var sm = null;
      try { sm = window.ScrollSmoother && window.ScrollSmoother.get(); } catch (e) {}
      if (sm) sm.scrollTo(sec, true, 'top 40px');
      else sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    promo.querySelector('[data-promo-close]').addEventListener('click', function () {
      try { sessionStorage.setItem(PROMO_KEY, '1'); } catch (e) {}
      promo.classList.remove('is-shown');
      var p = promo; promo = null;
      setTimeout(function () { p.remove(); }, 400);
    });
    // прячем, пока сам блок или подвал на экране
    var seen = { sec: false, foot: false }, ready = false;
    upd = function () { if (promo) promo.classList.toggle('is-shown', ready && !seen.sec && !seen.foot && freeFlats().length > 0); };
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { seen[e.target === sec ? 'sec' : 'foot'] = e.isIntersecting; });
        upd();
      }, { threshold: 0.12 });
      if (sec) io.observe(sec);
      var foot = document.querySelector('.footer, footer');
      if (foot) io.observe(foot);
    }
    setTimeout(function () { ready = true; upd(); }, 2500);
    paintPromo(now());
  }
  function paintPromo(now) {
    if (!promo) return;
    var free = freeFlats(), min = Infinity;
    free.forEach(function (f) { min = Math.min(min, state(f, now).price); });
    if (free.length !== promoFree) {
      promoFree = free.length;
      promo.querySelector('[data-promo-count]').textContent = 'Снижение цен на квартиры каждую минуту';
      upd();
    }
    if (free.length) promo.querySelector('[data-promo-price]').textContent = rub(min);
    var mq = document.querySelector('.marquiz-widget__container_left');
    var mr = mq && getComputedStyle(mq).display !== 'none' && mq.getBoundingClientRect();
    promo.classList.toggle('_shift', !!(mr && mr.width > 0 && mr.height > 0 && mr.bottom > innerHeight - 140));
  }

  /* ---------- запуск ---------- */
  function mount() {
    var sec = null;
    if (AUCTION.section) {
      var list = document.querySelector('[data-project-container]');
      var anchor = list && list.closest('.white-block');
      if (!anchor) return;
      sec = buildSection();
      anchor.parentNode.insertBefore(sec, anchor);
    } else if (!AUCTION.promo) return;
    if (AUCTION.promo) buildPromo(sec);
    paint();
    loadState().then(paint);
    setInterval(paint, 1000);
    setInterval(loadState, AUCTION.api ? AUCTION.pollMs : 2000);
    try { if (window.ScrollTrigger) window.ScrollTrigger.refresh(); } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
