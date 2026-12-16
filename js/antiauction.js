/*
 * Антиаукцион «А» Бутик — новогоднее предложение.
 * Блок встаёт после списка ЖК. Цена каждой квартиры снижается на STEP ₽ каждую минуту
 * от момента старта до минимальной цены, затем круг начинается заново. Клик по карточке открывает карточку квартиры,
 * бронь — в два шага: форма → подтверждение (не «в один клик»).
 *
 * Квартиры и правила аукциона — в AUCTION ниже. Данные квартиры берём из карточки MACRO
 * (https://a-butik.ru/#/macrocatalog/unit/<ID>).
 *
 * Заявка уходит на AUCTION.endpoint (POST JSON). Пока endpoint пустой — тестовый режим:
 * заявка не отправляется, её содержимое пишется в консоль браузера.
 * В заявке: квартира, цена в момент брони, имя, телефон, UTM-метки, страница, источник.
 * Отключить блок для проверки: ?aa=off
 */
(function () {
  'use strict';

  if (/[?&]aa=off\b/.test(location.search)) return;

  var AUCTION = {
    stepRub: 350,                         // на сколько снижается цена
    stepMs: 60 * 1000,                    // как часто (раз в минуту)
    endpoint: '',                         // куда отправлять заявку (POST JSON); пусто — тестовый режим
    metrikaId: 98221740,                  // цели Метрики шлём только на боевом домене
    metrikaHost: 'a-butik.ru',
    title: 'Новогодний антиаукцион',
    promo: false,                         // плашка-анонс снизу по центру (выключена)
    promoMode: 'popup',                   // плашка снизу: 'popup' — блок в попапе, 'scroll' — прокрутка к блоку (?aa_promo=scroll)
    subtitle: 'Новогоднее предложение: цена падает каждую минуту',
    flats: [
      {
        macroId: 7188009,
        title: '1-комнатная квартира №1',
        rooms: '1 комната',
        complex: 'ЖК «Герои поколений»',
        queue: 'третья очередь',
        address: 'ул. им. Расула Гамзатова, 24',
        area: 34.63,
        floor: 1, floors: 4,
        entrance: 1,
        material: 'Кирпич',
        deadline: 'Декабрь 2027',
        finish: 'Без отделки',
        oldPrice: 5713950,
        startPrice: 4759000,
        minPrice: 4200000,
        startAt: '2026-12-09T12:00:00+03:00',
        plan: 'images/antiauction/plan-7188009.jpg',
        floorPlan: 'images/antiauction/floor-7188011.jpg'   // тот же 1 этаж 1 подъезда
      },
      {
        macroId: 7188011,
        title: '2-комнатная квартира №3',
        rooms: '2 комнаты',
        complex: 'ЖК «Герои поколений»',
        queue: 'третья очередь',
        address: 'ул. им. Расула Гамзатова, 24',
        area: 58.29,
        floor: 1, floors: 4,
        entrance: 1,
        material: 'Кирпич',
        deadline: 'Декабрь 2027',
        finish: 'Без отделки',
        oldPrice: 9734430,                // цена без скидок (зачёркнутая)
        startPrice: 8274266,              // цена на старте аукциона
        minPrice: 7500000,                // ниже не опускается
        startAt: '2026-12-09T12:00:00+03:00',
        plan: 'images/antiauction/plan-7188011.jpg',
        floorPlan: 'images/antiauction/floor-7188011.jpg'
      },
      {
        macroId: 7188057,
        title: '3-комнатная квартира №49',
        rooms: '3 комнаты',
        complex: 'ЖК «Герои поколений»',
        queue: 'третья очередь',
        address: 'ул. им. Расула Гамзатова, 24',
        area: 88.77,
        floor: 4, floors: 4,
        entrance: 1,
        material: 'Кирпич',
        deadline: 'Декабрь 2027',
        finish: 'Без отделки',
        oldPrice: 14647050,
        startPrice: 12449993,
        minPrice: 11500000,
        startAt: '2026-12-09T12:00:00+03:00',
        plan: 'images/antiauction/plan-7188057.jpg',
        floorPlan: 'images/antiauction/floor-7188057.jpg'
      }
    ]
  };

  var MACRO_UNIT = 'https://a-butik.ru/#/macrocatalog/unit/';

  /* ---------- утилиты ---------- */
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function rub(n) { return Math.round(n).toLocaleString('ru-RU').replace(/ | /g, ' ') + ' ₽'; }
  function area(n) { return n.toLocaleString('ru-RU') + ' м²'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // цена падает до минимальной, держится на ней один шаг и начинает новый круг со стартовой — бесконечно
  function state(f, now) {
    var t0 = Date.parse(f.startAt);
    var elapsed = Math.max(0, now - t0);
    var steps = Math.floor(elapsed / AUCTION.stepMs);
    var maxSteps = Math.max(1, Math.floor((f.startPrice - f.minPrice) / AUCTION.stepRub));
    var k = steps % (maxSteps + 1);            // шаг внутри текущего круга
    var last = k === maxSteps;                 // последний шаг круга — минимальная цена
    var price = last ? f.minPrice : f.startPrice - k * AUCTION.stepRub;
    var left = AUCTION.stepMs - (elapsed % AUCTION.stepMs);
    return { price: price, dropped: f.startPrice - price, left: left, last: last, done: false, started: now >= t0 };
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
    return 'Цена на эти квартиры снижается на ' + rub(AUCTION.stepRub) + ' каждую минуту.<br>Чем дольше ждёте — тем дешевле, но квартиру могут забрать раньше.';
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
      '<span class="aa-card__tag">−' + rub(AUCTION.stepRub) + '/мин</span>' +
      '<span class="aa-card__img"><img src="' + esc(f.plan) + '" alt="" loading="lazy" decoding="async"></span>' +
      '<span class="aa-card__body">' +
        '<span class="aa-card__complex">' + esc(f.complex) + '</span>' +
        '<span class="aa-card__name">' + esc(f.title) + '</span>' +
        '<span class="aa-card__facts">' +
          '<span><b>' + area(f.area) + '</b></span>' +
          '<span><b>' + f.floor + '</b><small>этаж из ' + f.floors + '</small></span>' +
          '<span><small>Сдача</small><b>' + esc(f.deadline) + '</b></span>' +
        '</span>' +
        '<span class="aa-card__pricebox">' +
          '<span class="aa-card__pricehead">' +
            '<small>Цена сейчас</small>' +
            '<span class="aa-card__was"><s>' + rub(f.oldPrice) + '</s><em data-aa-off></em></span>' +
          '</span>' +
          '<span class="aa-card__price" data-aa-price>' + rub(f.startPrice) + '</span>' +
          '<span class="aa-card__timer"><span class="aa-card__bar"><i data-aa-bar></i></span><span data-aa-left></span></span>' +
        '</span>' +
        '<span class="aa-card__cta">Смотреть квартиру</span>' +
      '</span>';
    a.addEventListener('click', function () { openFlat(i); });
    (inPopup ? popCards : cards).push({ f: f, root: a, pop: !!inPopup });
    return a;
  }

  var cards = [];
  var popCards = [];   // карточки внутри попапа-списка
  var lastPrice = {};

  function paint() {
    var now = Date.now();
    cards.concat(popCards).forEach(function (c) {
      var s = state(c.f, now);
      var pr = c.root.querySelector('[data-aa-price]');
      var key = (c.pop ? 'p' : '') + c.f.macroId;
      pr.textContent = rub(s.price);
      c.root.querySelector('[data-aa-off]').textContent = '−' + Math.round((1 - s.price / c.f.oldPrice) * 100) + '%';
      if (lastPrice[key] != null && lastPrice[key] !== s.price) flash(pr);
      lastPrice[key] = s.price;
      c.root.querySelector('[data-aa-bar]').style.transform = 'scaleX(' + (s.done ? 0 : s.left / AUCTION.stepMs) + ')';
      c.root.querySelector('[data-aa-left]').textContent = s.last ? 'Минимальная цена · ещё ' + mmss(s.left) : 'Снижение через ' + mmss(s.left);
    });
    if (modal && modal.open_) paintModal(now);
    paintPromo(now);
  }
  function flash(node) {
    node.classList.remove('is-drop');
    void node.offsetWidth;
    node.classList.add('is-drop');
  }

  /* ---------- карточка квартиры (модальное окно) ---------- */
  var modal = null;
  var cur = null;        // текущая квартира
  var step = 'card';     // card → form → confirm → done
  var locked = null;     // цена, зафиксированная в момент нажатия «Забронировать»
  var lead = {};

  function Modal() {
    var self = this;
    this.root = el('div', 'aa-modal');
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'aa-modal-title');
    this.root.innerHTML = '<div class="aa-modal__backdrop" data-close></div><div class="aa-modal__card"><button type="button" class="aa-modal__close" aria-label="Закрыть" data-close>×</button><div class="aa-modal__body"></div></div>';
    this.body = this.root.querySelector('.aa-modal__body');
    this.root.addEventListener('click', function (e) { if (e.target.hasAttribute('data-close')) self.close(); });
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
    focusFirst(this.root);
  };
  Modal.prototype.close = function () {
    this.open_ = false;
    this.root.classList.remove('is-open');
    document.documentElement.classList.remove('aa-lock');
    pauseSmoother(false);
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
            '<li><b>Цена падает</b><span>Каждую минуту цена квартиры снижается на ' + rub(AUCTION.stepRub) + ' — <br class="aa-br">до минимальной цены. Дойдя до неё, аукцион <br class="aa-br">начинается заново со стартовой цены.</span></li>' +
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
            '<div class="aa-flat__img"><img src="' + esc(f.plan) + '" alt="Планировка: ' + esc(f.title) + '"></div>' +
          '</div>' +
          '<div class="aa-flat__side">' +
            (fromList ? '<button type="button" class="aa-flat__back" data-to-list>← Все квартиры антиаукциона</button>' : '') +
            '<div class="aa-flat__head">' +
              '<div class="aa-card__complex">' + esc(f.complex) + ' · ' + esc(f.queue) + '</div>' +
              '<h3 class="aa-flat__title" id="aa-modal-title">' + esc(f.title) + '</h3>' +
              '<div class="aa-flat__addr">' + esc(f.address) + '</div>' +
            '</div>' +
            '<div class="aa-card__facts aa-flat__facts">' +
              '<span><b>' + area(f.area) + '</b></span>' +
              '<span><b>' + esc(f.rooms) + '</b></span>' +
              '<span><b>' + f.floor + '</b><small>этаж из ' + f.floors + '</small></span>' +
              '<span><small>Подъезд</small><b>' + f.entrance + '</b></span>' +
              '<span><small>Сдача</small><b>' + esc(f.deadline) + '</b></span>' +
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
            '</div>' +
            '<p class="aa-flat__note">Цена снижается на ' + rub(AUCTION.stepRub) + ' каждую минуту. Бронь фиксирует цену на момент нажатия.</p>' +
            '<button type="button" class="aa-btn" data-book data-autofocus>Забронировать по этой цене</button>' +
            '<a class="aa-flat__macro" href="' + MACRO_UNIT + f.macroId + '" target="_blank" rel="noopener">Полная карточка в каталоге</a>' +
          '</div>' +
        '</div>';
      b.querySelectorAll('[data-view]').forEach(function (t) {
        t.addEventListener('click', function () {
          b.querySelectorAll('[data-view]').forEach(function (x) { x.setAttribute('aria-selected', x === t ? 'true' : 'false'); });
          var img = b.querySelector('.aa-flat__img img');
          var floor = t.getAttribute('data-view') === 'floor';
          img.src = floor ? f.floorPlan : f.plan;
          img.alt = (floor ? 'Расположение на этаже: ' : 'Планировка: ') + f.title;
        });
      });
      var back = b.querySelector('[data-to-list]');
      if (back) back.addEventListener('click', openList);
      b.querySelector('[data-book]').addEventListener('click', function () {
        locked = state(f, Date.now()).price;
        step = 'form'; render(); focusFirst(modal.root);
        goal('antiauction_book_click', { flat: f.macroId, price: locked });
      });
      paintModal(Date.now());
      return;
    }

    if (step === 'form') {
      b.innerHTML =
        '<form class="aa-form" novalidate>' +
          '<div class="aa-form__step">Шаг 1 из 2 · Бронирование</div>' +
          '<h3 class="aa-form__title" id="aa-modal-title">Фиксируем цену ' + rub(locked) + '</h3>' +
          '<p class="aa-form__text">' + esc(f.title) + ', ' + area(f.area) + ', ' + esc(f.complex) + '. Цена зафиксирована на момент нажатия — дальше она для вас не изменится.</p>' +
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
        send(f).then(function () {
          step = 'done'; render(); focusFirst(modal.root);
          goal('antiauction_booking', { flat: f.macroId, price: locked });
        }, function () {
          btn.disabled = false; btn.textContent = 'Подтвердить бронь';
          b.querySelector('.aa-form__err').textContent = 'Не получилось отправить. Попробуйте ещё раз или позвоните +7 (8442) 52-22-22.';
        });
      });
      return;
    }

    b.innerHTML =
      '<div class="aa-form aa-form_done">' +
        '<div class="aa-done__icon" aria-hidden="true">✓</div>' +
        '<h3 class="aa-form__title" id="aa-modal-title">Заявка на бронь отправлена</h3>' +
        '<p class="aa-form__text">' + esc(f.title) + ' в ' + esc(f.complex) + ' — ' + rub(locked) + '. Менеджер позвонит в ближайшее время и подтвердит бронь.</p>' +
        '<button type="button" class="aa-btn" data-close data-autofocus>Хорошо</button>' +
      '</div>';
  }

  function paintModal(now) {
    if (step !== 'card') return;
    var b = modal.body, s = state(cur, now);
    var pr = b.querySelector('[data-aa-mprice]');
    if (!pr) return;
    var prev = pr.getAttribute('data-v');
    pr.textContent = rub(s.price);
    if (prev && +prev !== s.price) flash(pr);
    pr.setAttribute('data-v', s.price);
    b.querySelector('[data-aa-moff]').textContent = '−' + Math.round((1 - s.price / cur.oldPrice) * 100) + '%';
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
    if (!AUCTION.endpoint) {
      if (window.console) console.info('[Антиаукцион] тестовый режим, заявка не отправлена:', payload);
      return new Promise(function (r) { setTimeout(r, 500); });
    }
    return fetch(AUCTION.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (r) { if (!r.ok) throw new Error(r.status); });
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
  var promo = null;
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
          '<span>' + AUCTION.flats.length + ' квартиры дешевеют на ' + rub(AUCTION.stepRub) + ' каждую минуту</span>' +
        '</span>' +
        '<span class="aa-promo__price"><small>сейчас от</small><b data-promo-price></b></span>' +
        '<span class="aa-promo__cta">Смотреть</span>' +
      '</button>' +
      '<button type="button" class="aa-promo__close" data-promo-close aria-label="Скрыть анонс">×</button>';
    document.body.appendChild(promo);
    promo.querySelector('[data-promo-go]').addEventListener('click', function () {
      goal('antiauction_promo_click', { mode: promoMode() });
      if (promoMode() === 'popup') { openList(); return; }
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
    function upd() { if (promo) promo.classList.toggle('is-shown', ready && !seen.sec && !seen.foot); }
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { seen[e.target === sec ? 'sec' : 'foot'] = e.isIntersecting; });
        upd();
      }, { threshold: 0.12 });
      io.observe(sec);
      var foot = document.querySelector('.footer, footer');
      if (foot) io.observe(foot);
    }
    setTimeout(function () { ready = true; upd(); }, 2500);
    paintPromo(Date.now());
  }
  function paintPromo(now) {
    if (!promo) return;
    var min = Infinity;
    AUCTION.flats.forEach(function (f) { min = Math.min(min, state(f, now).price); });
    promo.querySelector('[data-promo-price]').textContent = rub(min);
    var mq = document.querySelector('.marquiz-widget__container_left');
    var mr = mq && getComputedStyle(mq).display !== 'none' && mq.getBoundingClientRect();
    promo.classList.toggle('_shift', !!(mr && mr.width > 0 && mr.height > 0 && mr.bottom > innerHeight - 140));
  }

  /* ---------- запуск ---------- */
  function mount() {
    var list = document.querySelector('[data-project-container]');
    var anchor = list && list.closest('.white-block');
    if (!anchor) return;
    var sec = buildSection();
    anchor.parentNode.insertBefore(sec, anchor);
    if (AUCTION.promo) buildPromo(sec);
    paint();
    setInterval(paint, 1000);
    try { if (window.ScrollTrigger) window.ScrollTrigger.refresh(); } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
