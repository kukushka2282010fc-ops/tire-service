/**
 * «Четыре Колеса» — бэкенд на Google Apps Script
 * Разверните как веб-приложение: Выполнять от имени «Я», доступ «Все».
 */

// ===== НАСТРОЙКИ =====
const ADMIN_PASSWORD = '6135';            // пароль администратора
const TZ = Session.getScriptTimeZone() || 'Asia/Yekaterinburg';

const HOTEL_PRICES = {                      // должно совпадать с js/config.js
  tiresOnly: 500, withRims: 500, rimsOnly: 500,
  monthOptions: [1, 2, 3, 4, 5, 6, 12],
  discounts: [{ from: 6, percent: 50 }]
};

const SHEETS = {
  Bookings: ['ID', 'Дата создания', 'Дата записи', 'Час', 'Пост', 'Имя', 'Телефон', 'Марка', 'Модель', 'Диаметр', 'Комментарий', 'Статус'],
  TireHotel: ['ID', 'Дата создания', 'Имя', 'Телефон', 'Авто', 'Диаметр', 'Тип комплекта', 'Кол-во', 'Сезон', 'Срок в мес.', 'Дата начала', 'Дата окончания', 'Сумма', 'Комментарий', 'Статус']
};
const BOOKING_STATUSES = ['Активна', 'В работе', 'Выполнено', 'Отменено'];
const HOTEL_STATUSES = ['Принято', 'На хранении', 'Выдано', 'Отменено'];

// ===== Точки входа =====
function doGet(e) {
  try {
    const p = (e && e.parameter) || {};
    if (p.action === 'getSlots') return json(getSlots(p.date));
    return json({ ok: true, service: 'Четыре Колеса API' });
  } catch (err) { return json({ ok: false, error: String(err.message || err) }); }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    switch (body.action) {
      case 'createBooking': return json(createBooking(body));
      case 'createHotel':   return json(createHotel(body));
      case 'getAdminData':  checkPass(body.password); return json(getAdminData());
      case 'updateStatus':  checkPass(body.password); return json(updateStatus(body));
      case 'getSlots':      return json(getSlots(body.date));
      default: throw new Error('Неизвестное действие');
    }
  } catch (err) { return json({ ok: false, error: String(err.message || err) }); }
}

// ===== Логика =====
function getSlots(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('Некорректная дата');
  const slots = readBookings()
    .filter(b => b.date === date && b.status !== 'Отменено')
    .map(b => ({ post: b.post, hour: b.hour }));      // без персональных данных
  return { ok: true, slots: slots };
}

function createBooking(p) {
  ['date', 'hour', 'post', 'name', 'phone', 'brand', 'model', 'diameter'].forEach(k => {
    if (p[k] === undefined || String(p[k]).trim() === '') throw new Error('Не заполнено поле: ' + k);
  });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date)) throw new Error('Некорректная дата');
  const hour = parseInt(p.hour, 10);
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  if (p.date < today) throw new Error('Нельзя записаться на прошедшую дату');

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error('Сервер занят, попробуйте ещё раз');
  try {
    const busy = readBookings().some(b =>
      b.date === p.date && b.post === String(p.post) && b.hour === hour && b.status !== 'Отменено');
    if (busy) throw new Error('Этот час на выбранном посту уже занят. Выберите другое время.');

    const id = 'CK-' + Date.now().toString(36).toUpperCase().slice(-5) + Math.floor(Math.random() * 90 + 10);
    const sh = getSheet('Bookings');
    const row = [id, new Date(), p.date, hour, String(p.post), clean(p.name), clean(p.phone),
      clean(p.brand), clean(p.model), clean(p.diameter), clean(p.comment), 'Активна'];
    const r = sh.getLastRow() + 1;
    sh.getRange(r, 3).setNumberFormat('@');            // дата записи — как текст
    sh.getRange(r, 1, 1, row.length).setValues([row]);
    SpreadsheetApp.flush();
    return { ok: true, booking: { id: id, date: p.date, hour: hour, post: String(p.post), name: p.name,
      phone: p.phone, brand: p.brand, model: p.model, diameter: p.diameter, comment: p.comment || '', status: 'Активна' } };
  } finally { lock.releaseLock(); }
}

function createHotel(p) {
  ['name', 'phone', 'car', 'diameter', 'type', 'qty', 'months'].forEach(k => {
    if (p[k] === undefined || String(p[k]).trim() === '') throw new Error('Не заполнено поле: ' + k);
  });
  const months = parseInt(p.months, 10);
  if (HOTEL_PRICES.monthOptions.indexOf(months) < 0) throw new Error('Срок хранения: 1–6 или 12 месяцев');
  const qty = parseInt(p.qty, 10);
  if (qty !== 4 && qty !== 8) throw new Error('Количество: 4 или 8');
  const season = clean(p.season || '—') || '—';
  const start = new Date();
  const end = new Date(start); end.setMonth(end.getMonth() + months);
  const total = calcPrice(months, p.type, p.diameter, qty);
  const id = 'TH-' + Date.now().toString(36).toUpperCase().slice(-5) + Math.floor(Math.random() * 90 + 10);
  const s = Utilities.formatDate(start, TZ, 'yyyy-MM-dd');
  const en = Utilities.formatDate(end, TZ, 'yyyy-MM-dd');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = getSheet('TireHotel');
    const r = sh.getLastRow() + 1;
    sh.getRange(r, 11, 1, 2).setNumberFormat('@');
    sh.getRange(r, 1, 1, 15).setValues([[id, start, clean(p.name), clean(p.phone), clean(p.car), clean(p.diameter),
      clean(p.type), qty, season, months, s, en, total, clean(p.comment), 'Принято']]);
  } finally { lock.releaseLock(); }
  return { ok: true, hotel: { id: id, name: p.name, car: p.car, months: months, qty: qty, type: p.type,
    season: season, diameter: p.diameter, start: s, end: en, total: total, status: 'Принято' } };
}

function getAdminData() {
  return { ok: true, bookings: readBookings(), hotel: readHotel() };
}

function updateStatus(p) {
  const isHotel = p.sheet === 'hotel';
  const allowed = isHotel ? HOTEL_STATUSES : BOOKING_STATUSES;
  if (allowed.indexOf(p.status) < 0) throw new Error('Недопустимый статус');
  const sh = getSheet(isHotel ? 'TireHotel' : 'Bookings');
  const statusCol = isHotel ? 15 : 12;
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const n = sh.getLastRow() - 1;
    if (n < 1) throw new Error('Запись не найдена');
    const ids = sh.getRange(2, 1, n, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === String(p.id)) {
        sh.getRange(i + 2, statusCol).setValue(p.status);
        return { ok: true };
      }
    }
  } finally { lock.releaseLock(); }
  throw new Error('Запись не найдена');
}

// ===== Вспомогательное =====
function readBookings() {
  return rows('Bookings').map(r => ({
    id: String(r[0]), created: iso(r[1]), date: d(r[2]), hour: parseInt(r[3], 10), post: String(r[4]),
    name: r[5], phone: String(r[6]), brand: r[7], model: r[8], diameter: r[9], comment: r[10], status: r[11] || 'Активна'
  })).filter(b => b.id);
}
function readHotel() {
  return rows('TireHotel').map(r => ({
    id: String(r[0]), created: iso(r[1]), name: r[2], phone: String(r[3]), car: r[4], diameter: r[5], type: r[6],
    qty: r[7], season: r[8], months: r[9], start: d(r[10]), end: d(r[11]), total: r[12], comment: r[13], status: r[14] || 'Принято'
  })).filter(h => h.id);
}
function rows(name) {
  const sh = getSheet(name);
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, SHEETS[name].length).getValues();
}
function getSheet(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    const h = SHEETS[name];
    sh.getRange(1, 1, 1, h.length).setValues([h])
      .setFontWeight('bold').setFontColor('#FAFAFA').setBackground('#18181C')
      .setHorizontalAlignment('center').setVerticalAlignment('middle');
    sh.setFrozenRows(1);
    sh.setRowHeight(1, 32);
    sh.autoResizeColumns(1, h.length);
    const statusCol = name === 'Bookings' ? 12 : 15;
    const rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(name === 'Bookings' ? BOOKING_STATUSES : HOTEL_STATUSES, true).build();
    sh.getRange(2, statusCol, 999, 1).setDataValidation(rule);
  }
  return sh;
}
function calcPrice(months, type, diameter, qty) {
  const per = type === 'Шины с дисками'
    ? HOTEL_PRICES.withRims
    : type === 'Только диски'
      ? HOTEL_PRICES.rimsOnly
      : HOTEL_PRICES.tiresOnly;
  let disc = 0;
  HOTEL_PRICES.discounts.forEach(x => { if (months >= x.from) disc = Math.max(disc, x.percent); });
  return Math.round(per * (qty / 4) * months * (1 - disc / 100));
}
function checkPass(pw) { if (pw !== ADMIN_PASSWORD) throw new Error('Неверный пароль'); }
function clean(v) { v = String(v == null ? '' : v).trim().slice(0, 500); return /^[=+\-@]/.test(v) ? "'" + v : v; }
function d(v) { return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : String(v || ''); }
function iso(v) { return v instanceof Date ? v.toISOString() : String(v || ''); }
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/** Запустите вручную один раз, чтобы создать листы и выдать разрешения */
function setup() { getSheet('Bookings'); getSheet('TireHotel'); }
