// Связь с Google Apps Script + Demo-режим на localStorage
import { CONFIG } from './config.js';

export const IS_DEMO = !CONFIG.SCRIPT_URL || !/^https:\/\//.test(CONFIG.SCRIPT_URL);

const LS_B = 'ck_demo_bookings';
const LS_H = 'ck_demo_hotel';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const delay = (ms = 350) => new Promise((r) => setTimeout(r, ms));
const genId = (p) => p + '-' + Date.now().toString(36).toUpperCase().slice(-5) + Math.random().toString(36).slice(2, 4).toUpperCase();

export function calcHotelPrice({ months, type, diameter, qty = 4 }) {
  const H = CONFIG.HOTEL;
  let perSet = type === 'Шины с дисками' ? H.PRICE_WITH_RIMS : H.PRICE_TIRES_ONLY;
  const d = parseInt(String(diameter).replace(/\D/g, ''), 10) || 0;
  if (d >= H.LARGE_FROM) perSet += H.LARGE_SURCHARGE;
  const base = perSet * (qty / 4) * months;
  const disc = H.DISCOUNTS.filter((x) => months >= x.from).reduce((m, x) => Math.max(m, x.percent), 0);
  return { base: Math.round(base), discount: disc, total: Math.round(base * (1 - disc / 100)), perMonth: Math.round(perSet * qty / 4) };
}

export function addMonths(dateStr, m) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setMonth(d.getMonth() + Number(m));
  return fmtDate(d);
}
export function fmtDate(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// ---------- Remote ----------
async function remoteGet(params) {
  const url = CONFIG.SCRIPT_URL + '?' + new URLSearchParams(params);
  const res = await fetch(url, { method: 'GET', redirect: 'follow' });
  return handle(res);
}
async function remotePost(body) {
  const res = await fetch(CONFIG.SCRIPT_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // простой запрос — без CORS preflight
    body: JSON.stringify(body),
  });
  return handle(res);
}
async function handle(res) {
  if (!res.ok) throw new Error('Сервер недоступен (' + res.status + ')');
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'Ошибка сервера');
  return data;
}

// ---------- Demo ----------
const demo = {
  getSlots(date) {
    return { ok: true, slots: read(LS_B).filter((b) => b.date === date && b.status !== 'Отменено').map((b) => ({ post: b.post, hour: b.hour })) };
  },
  createBooking(p) {
    const all = read(LS_B);
    if (all.some((b) => b.date === p.date && b.post === p.post && +b.hour === +p.hour && b.status !== 'Отменено'))
      throw new Error('Этот час на выбранном посту уже занят. Выберите другое время.');
    const rec = { id: genId('CK'), created: new Date().toISOString(), ...p, hour: +p.hour, status: 'Активна' };
    all.push(rec); write(LS_B, all);
    return { ok: true, booking: rec };
  },
  createHotel(p) {
    const all = read(LS_H);
    const start = fmtDate(new Date());
    const price = calcHotelPrice(p);
    const rec = { id: genId('TH'), created: new Date().toISOString(), ...p, start, end: addMonths(start, p.months), total: price.total, status: 'Принято' };
    all.push(rec); write(LS_H, all);
    return { ok: true, hotel: rec };
  },
  checkPass(pw) { if (pw !== CONFIG.DEMO_ADMIN_PASSWORD) throw new Error('Неверный пароль'); },
  getAdminData(pw) { this.checkPass(pw); return { ok: true, bookings: read(LS_B), hotel: read(LS_H) }; },
  updateStatus(pw, sheet, id, status) {
    this.checkPass(pw);
    const key = sheet === 'hotel' ? LS_H : LS_B;
    const all = read(key); const r = all.find((x) => x.id === id);
    if (!r) throw new Error('Запись не найдена');
    r.status = status; write(key, all);
    return { ok: true };
  },
};

// ---------- Public API ----------
export const api = {
  async getSlots(date) {
    if (IS_DEMO) { await delay(250); return demo.getSlots(date).slots; }
    return (await remoteGet({ action: 'getSlots', date })).slots;
  },
  async createBooking(payload) {
    if (IS_DEMO) { await delay(); return demo.createBooking(payload).booking; }
    return (await remotePost({ action: 'createBooking', ...payload })).booking;
  },
  async createHotel(payload) {
    if (IS_DEMO) { await delay(); return demo.createHotel(payload).hotel; }
    return (await remotePost({ action: 'createHotel', ...payload })).hotel;
  },
  async getAdminData(password) {
    if (IS_DEMO) { await delay(); return demo.getAdminData(password); }
    return remotePost({ action: 'getAdminData', password });
  },
  async updateStatus(password, sheet, id, status) {
    if (IS_DEMO) { await delay(200); return demo.updateStatus(password, sheet, id, status); }
    return remotePost({ action: 'updateStatus', password, sheet, id, status });
  },
};
