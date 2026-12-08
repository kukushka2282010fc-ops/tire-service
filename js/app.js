// «Четыре Колеса» — запись, шинный отель, визуальные эффекты
import { CONFIG } from './config.js';
import { api, IS_DEMO, calcHotelPrice, fmtDate, addMonths } from './api.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const MONTHS = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const pad = (n) => String(n).padStart(2, '0');
export const hourLabel = (h) => `${pad(h)}:00–${pad(+h + 1)}:00`;
export const humanDate = (s) => { if (!s) return ''; const [y, m, d] = s.split('-'); return `${+d} ${MONTHS[m - 1]} ${y}`; };
export const money = (n) => Number(n || 0).toLocaleString('ru-RU');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function toast(msg, err = false) {
  const t = $('#toast'); t.textContent = msg; t.classList.toggle('err', err); t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 3800);
}

/* ================= Общая инициализация ================= */
$('#year').textContent = new Date().getFullYear();
$('#statPosts').textContent = CONFIG.POSTS.length;
$('#cPhone').textContent = CONFIG.COMPANY.phone;
$('#cPhone').href = 'tel:' + CONFIG.COMPANY.phone.replace(/[^\d+]/g, '');
$('#cAddr').textContent = CONFIG.COMPANY.address;
$('#cHours').textContent = CONFIG.COMPANY.hours;
if (IS_DEMO) $('#demoBadge').hidden = false;
$$('[data-social]').forEach((a) => { a.href = CONFIG.SOCIAL[a.dataset.social] || '#'; });
$('#statPosts').nextElementSibling.textContent = CONFIG.POSTS.length === 1 ? 'пост' : CONFIG.POSTS.length < 5 ? 'поста' : 'постов';

addEventListener('scroll', () => $('#nav').classList.toggle('scrolled', scrollY > 20), { passive: true });

// Маска телефона +7 (XXX) XXX-XX-XX
function phoneMask(input) {
  const fmt = () => {
    let d = input.value.replace(/\D/g, '');
    if (d.startsWith('8')) d = '7' + d.slice(1);
    if (d && !d.startsWith('7')) d = '7' + d;
    d = d.slice(0, 11);
    if (!d) { input.value = ''; return; }
    let r = '+7';
    if (d.length > 1) r += ' (' + d.slice(1, 4);
    if (d.length >= 4) r += ')';
    if (d.length > 4) r += ' ' + d.slice(4, 7);
    if (d.length > 7) r += '-' + d.slice(7, 9);
    if (d.length > 9) r += '-' + d.slice(9, 11);
    input.value = r;
  };
  input.addEventListener('input', fmt);
  input.addEventListener('focus', () => { if (!input.value) input.value = '+7 ('; });
  input.addEventListener('blur', () => { if (input.value.replace(/\D/g, '').length <= 1) input.value = ''; });
}
$$('[data-phone]').forEach(phoneMask);
const phoneValid = (v) => v.replace(/\D/g, '').length === 11;

// Чипы диаметров
$$('[data-chips="diameter"]').forEach((box) => {
  const hidden = box.parentElement.querySelector('input[type=hidden]');
  box.innerHTML = CONFIG.DIAMETERS.map((d) => `<button type="button" class="chip" data-v="${d}">${d}</button>`).join('');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    $$('.chip', box).forEach((c) => c.classList.toggle('active', c === b));
    hidden.value = b.dataset.v;
    box.closest('.field').classList.remove('invalid');
    hidden.dispatchEvent(new Event('change', { bubbles: true }));
  });
});

// Селекты месяцев
const monthOpts = CONFIG.HOTEL.MONTH_OPTIONS.map((m) => `<option value="${m}">${m} мес.</option>`).join('');
$$('select[name=h_months], #hotelMonths').forEach((s) => { s.innerHTML = monthOpts; s.value = '6'; });

function validate(form, extra = {}) {
  let ok = true;
  $$('[required]', form).forEach((el) => {
    const field = el.closest('.field');
    let bad = !el.value.trim();
    if (el.dataset.phone !== undefined && !bad) bad = !phoneValid(el.value);
    field?.classList.toggle('invalid', bad);
    if (bad) ok = false;
  });
  Object.values(extra).forEach((v) => { if (!v) ok = false; });
  return ok;
}
document.addEventListener('input', (e) => e.target.closest('.field')?.classList.remove('invalid'));

function showConfirm(title, rows) {
  $('#confirmTitle').textContent = title;
  $('#confirmRows').innerHTML = rows.filter(Boolean).map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
  $('#confirmModal').hidden = false;
}
$('#confirmModal').addEventListener('click', (e) => { if (e.target.matches('[data-close], .modal')) $('#confirmModal').hidden = true; });

/* ================= Запись ================= */
const state = { date: null, post: CONFIG.POSTS[0]?.id, hour: null, busy: [], view: null, reqId: 0 };
const today = new Date(); today.setHours(0, 0, 0, 0);
const maxDate = new Date(today); maxDate.setDate(maxDate.getDate() + CONFIG.BOOKING_DAYS_AHEAD);
state.date = fmtDate(today);
state.view = new Date(today.getFullYear(), today.getMonth(), 1);

function renderCalendar() {
  const v = state.view, y = v.getFullYear(), m = v.getMonth();
  const first = (new Date(y, m, 1).getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const title = v.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
  const prevDisabled = y === today.getFullYear() && m === today.getMonth();
  const nextDisabled = new Date(y, m + 1, 1) > maxDate;
  let html = `<div class="cal-head"><b>${title}</b><div class="cal-nav">
    <button type="button" class="icon-btn" data-nav="-1" ${prevDisabled ? 'disabled' : ''} aria-label="Предыдущий месяц">‹</button>
    <button type="button" class="icon-btn" data-nav="1" ${nextDisabled ? 'disabled' : ''} aria-label="Следующий месяц">›</button></div></div>
    <div class="cal-grid">${['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map((d) => `<div class="cal-dow">${d}</div>`).join('')}`;
  html += '<span></span>'.repeat(first);
  for (let d = 1; d <= days; d++) {
    const dt = new Date(y, m, d), s = fmtDate(dt);
    const dis = dt < today || dt > maxDate;
    html += `<button type="button" class="cal-day${s === fmtDate(today) ? ' today' : ''}${s === state.date ? ' active' : ''}" data-date="${s}" ${dis ? 'disabled' : ''}>${d}</button>`;
  }
  $('#calendar').innerHTML = html + '</div>';
}
$('#calendar').addEventListener('click', (e) => {
  const nav = e.target.closest('[data-nav]');
  if (nav) { state.view.setMonth(state.view.getMonth() + +nav.dataset.nav); renderCalendar(); return; }
  const day = e.target.closest('[data-date]');
  if (day && !day.disabled) { state.date = day.dataset.date; state.hour = null; renderCalendar(); loadSlots(); }
});

function renderPosts() {
  $('#posts').innerHTML = CONFIG.POSTS.map((p) =>
    `<button type="button" class="post spot${p.id === state.post ? ' active' : ''}" data-post="${esc(p.id)}"><b>${esc(p.name)}</b><small>${esc(p.note || '')}</small></button>`).join('');
}
$('#posts').addEventListener('click', (e) => {
  const b = e.target.closest('[data-post]'); if (!b) return;
  state.post = b.dataset.post; state.hour = null; renderPosts(); renderSlots(); updateSummary();
});

async function loadSlots() {
  const id = ++state.reqId;
  $('#slots').innerHTML = Array(8).fill('<div class="skeleton"></div>').join('');
  $('#slotsHint').textContent = 'загрузка…';
  try {
    const busy = await api.getSlots(state.date);
    if (id !== state.reqId) return;
    state.busy = busy;
    $('#slotsHint').textContent = humanDate(state.date);
  } catch (err) {
    if (id !== state.reqId) return;
    state.busy = [];
    $('#slotsHint').textContent = 'нет связи';
    toast('Не удалось загрузить расписание: ' + err.message, true);
  }
  renderSlots(); updateSummary();
}

function renderSlots() {
  const { START, END } = CONFIG.WORK_HOURS;
  const now = new Date();
  const isToday = state.date === fmtDate(now);
  let html = '';
  for (let h = START; h < END; h++) {
    const busy = state.busy.some((s) => String(s.post) === String(state.post) && +s.hour === h);
    const past = isToday && h <= now.getHours();
    const sel = state.hour === h;
    html += `<button type="button" class="slot spot${busy ? ' busy' : ''}${sel ? ' selected' : ''}" data-hour="${h}" ${busy || past ? 'disabled' : ''}>
      ${pad(h)}:00<small>${busy ? 'Занято' : past ? 'Прошло' : sel ? 'Выбрано' : 'до ' + pad(h + 1) + ':00'}</small></button>`;
  }
  $('#slots').innerHTML = html;
  if (!$('#slots .slot:not(:disabled)')) $('#slots').insertAdjacentHTML('beforeend', '<div class="empty">На этот день свободных часов нет — выберите другую дату или пост</div>');
}
$('#slots').addEventListener('click', (e) => {
  const b = e.target.closest('[data-hour]'); if (!b || b.disabled) return;
  state.hour = +b.dataset.hour; renderSlots(); updateSummary();
  if (innerWidth < 1000) $('#bookingForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

function updateSummary() {
  const el = $('#bookingSummary');
  const post = CONFIG.POSTS.find((p) => p.id === state.post);
  if (state.hour == null) { el.classList.remove('ready'); el.innerHTML = `${humanDate(state.date)} · ${esc(post?.name)} · <b>выберите время</b>`; return; }
  el.classList.add('ready');
  el.innerHTML = `<b>${humanDate(state.date)}</b> · <b>${hourLabel(state.hour)}</b> · <b>${esc(post?.name)}</b>`;
}

// Чекбокс шинного отеля в форме записи
const bf = $('#bookingForm');
function updateInlinePrice() {
  const p = calcHotelPrice({ months: +bf.h_months.value, type: bf.h_type.value, diameter: bf.diameter.value, qty: +bf.h_qty.value });
  $('#inlinePrice').innerHTML = `Ориентировочно: <b>${money(p.total)} ₽</b>${p.discount ? ` · скидка ${p.discount}%` : ''}`;
}
$('#toHotelCheck').addEventListener('change', (e) => { $('#hotelInline').hidden = !e.target.checked; updateInlinePrice(); });
bf.addEventListener('change', updateInlinePrice);

bf.addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#bookingError').textContent = '';
  if (state.hour == null) { $('#bookingError').textContent = 'Выберите свободный час в расписании'; return; }
  if (!validate(bf)) { $('#bookingError').textContent = 'Проверьте обязательные поля'; return; }
  const btn = $('#bookingSubmit'); btn.disabled = true; btn.textContent = 'Отправляем…';
  const f = Object.fromEntries(new FormData(bf));
  try {
    const b = await api.createBooking({
      date: state.date, hour: state.hour, post: state.post,
      name: f.name.trim(), phone: f.phone, brand: f.brand.trim(), model: f.model.trim(),
      diameter: f.diameter, comment: f.comment.trim(),
    });
    let hotel = null;
    if (f.toHotel) {
      try {
        hotel = await api.createHotel({
          name: f.name.trim(), phone: f.phone, car: `${f.brand.trim()} ${f.model.trim()}`, diameter: f.diameter,
          type: f.h_type, qty: +f.h_qty, season: f.h_season, months: +f.h_months,
          comment: `При записи ${b.id} на ${b.date} ${hourLabel(b.hour)}. ${f.comment.trim()}`.trim(),
        });
      } catch (err) { toast('Запись создана, но заявка в шинный отель не отправлена: ' + err.message, true); }
    }
    const post = CONFIG.POSTS.find((p) => p.id === b.post);
    showConfirm('Вы записаны', [
      ['ID записи', b.id], ['Дата', humanDate(b.date)], ['Время', hourLabel(b.hour)], ['Пост', post?.name || b.post],
      ['Автомобиль', `${b.brand} ${b.model}, ${b.diameter}`],
      hotel && ['Шинный отель', `${hotel.id} · ${hotel.months} мес. · ${money(hotel.total)} ₽`],
    ]);
    bf.reset(); $$('.chip', bf).forEach((c) => c.classList.remove('active')); $('#hotelInline').hidden = true;
    state.hour = null;
  } catch (err) {
    $('#bookingError').textContent = err.message;
    state.hour = null;
  } finally {
    btn.disabled = false; btn.textContent = 'Подтвердить запись';
    loadSlots();
  }
});

/* ================= Шинный отель ================= */
const calc = { months: 6, type: 'Шины с дисками', qty: 4 };
const MO = CONFIG.HOTEL.MONTH_OPTIONS;
function renderCalc() {
  const r = $('#calcMonths');
  r.max = MO.length; r.value = MO.indexOf(calc.months) + 1;
  r.style.setProperty('--p', ((r.value - 1) / (MO.length - 1)) * 100 + '%');
  $('#calcMonthsLabel').textContent = calc.months + ' мес.';
  const p = calcHotelPrice({ months: calc.months, type: calc.type, qty: calc.qty });
  animateNumber($('#calcTotal'), p.total);
  const start = fmtDate(new Date());
  $('#calcRows').innerHTML = `
    <div><span>Комплект ${calc.qty} ${calc.qty === 4 ? 'колеса' : 'колёс'}, в месяц</span><span>${money(p.perMonth)} ₽</span></div>
    <div><span>Скидка (при 6 или 12 мес.)</span><span>${p.discount ? '−' + p.discount + '%' : '—'}</span></div>
    <div><span>Хранение до</span><span>${humanDate(addMonths(start, calc.months))}</span></div>`;
}
function animateNumber(el, to) {
  const from = +el.dataset.v || 0; el.dataset.v = to;
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / 600), e = 1 - Math.pow(1 - k, 4);
    el.textContent = money(Math.round(from + (to - from) * e));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
$('#calcMonths').addEventListener('input', (e) => { calc.months = MO[+e.target.value - 1]; $('#hotelMonths').value = calc.months; renderCalc(); updateHotelFormPrice(); });
$('#calcType').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  $$('#calcType button').forEach((x) => x.classList.toggle('active', x === b));
  calc.type = b.dataset.v; $('#hotelType').value = calc.type; renderCalc(); updateHotelFormPrice();
});
$('#calcQty')?.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  $$('#calcQty button').forEach((x) => x.classList.toggle('active', x === b));
  calc.qty = +b.dataset.v;
  const qtyEl = $('#hotelQty') || hf.qty;
  if (qtyEl) qtyEl.value = calc.qty;
  renderCalc(); updateHotelFormPrice();
});

const hf = $('#hotelForm');
function updateHotelFormPrice() {
  const p = calcHotelPrice({ months: +hf.months.value, type: hf.type.value, diameter: hf.diameter.value, qty: +hf.qty.value });
  const start = fmtDate(new Date());
  $('#hotelFormPrice').innerHTML = `Стоимость: <b>${money(p.total)} ₽</b>${p.discount ? ` (скидка ${p.discount}%)` : ''} · хранение с ${humanDate(start)} по ${humanDate(addMonths(start, hf.months.value))}`;
}
hf.addEventListener('change', (e) => {
  if (e.target.name === 'months') { calc.months = +e.target.value; renderCalc(); }
  if (e.target.name === 'type') { calc.type = e.target.value; $$('#calcType button').forEach((x) => x.classList.toggle('active', x.dataset.v === calc.type)); renderCalc(); }
  if (e.target.name === 'qty') { calc.qty = +e.target.value; $$('#calcQty button').forEach((x) => x.classList.toggle('active', +x.dataset.v === calc.qty)); renderCalc(); }
  updateHotelFormPrice();
});
hf.addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#hotelError').textContent = '';
  if (!validate(hf)) { $('#hotelError').textContent = 'Проверьте обязательные поля'; return; }
  const btn = $('button[type=submit]', hf); btn.disabled = true; btn.textContent = 'Отправляем…';
  const f = Object.fromEntries(new FormData(hf));
  try {
    const h = await api.createHotel({ ...f, name: f.name.trim(), car: f.car.trim(), comment: f.comment.trim(), qty: +f.qty, months: +f.months });
    showConfirm('Заявка принята', [
      ['ID заявки', h.id], ['Автомобиль', h.car], ['Комплект', `${h.qty} шт. · ${h.type} · ${h.diameter}`], ['Сезон', h.season],
      ['Хранение', `${humanDate(h.start)} — ${humanDate(h.end)}`], ['Сумма', money(h.total) + ' ₽'],
    ]);
    hf.reset(); $$('.chip', hf).forEach((c) => c.classList.remove('active')); hf.months.value = calc.months; hf.type.value = calc.type; hf.qty.value = calc.qty;
    updateHotelFormPrice();
  } catch (err) { $('#hotelError').textContent = err.message; }
  finally { btn.disabled = false; btn.textContent = 'Оставить заявку'; }
});

/* ================= Визуальные эффекты ================= */
const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (fine && !reduce) {
  let mx = -1e4, my = -1e4, raf = 0;
  addEventListener('pointermove', (e) => {
    mx = e.clientX; my = e.clientY;
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0;
      for (const el of document.querySelectorAll('.spot')) {
        const r = el.getBoundingClientRect();
        if (mx < r.left - 300 || mx > r.right + 300 || my < r.top - 300 || my > r.bottom + 300) { el.style.setProperty('--mx', '-999px'); continue; }
        el.style.setProperty('--mx', mx - r.left + 'px');
        el.style.setProperty('--my', my - r.top + 'px');
      }
    });
  }, { passive: true });

  // Мягкий наклон карточек
  $$('.tilt').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      el.style.transform = `perspective(900px) rotateX(${-y * 5}deg) rotateY(${x * 6}deg) translateY(-3px)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  });

  // Микро-параллакс фонового свечения
  const amb = $('.ambient');
  addEventListener('pointermove', (e) => {
    amb.style.transform = `translate(${(e.clientX / innerWidth - 0.5) * -24}px, ${(e.clientY / innerHeight - 0.5) * -24}px)`;
  }, { passive: true });
  amb.style.transition = 'transform 1.6s cubic-bezier(.22,1,.36,1)';
}

/* ================= Старт ================= */
renderCalendar(); renderPosts(); loadSlots(); renderCalc(); updateHotelFormPrice(); updateInlinePrice();
// Автообновление занятости каждые 60 секунд
setInterval(() => { if (!document.hidden && state.hour == null) loadSlots(); }, 60000);
