// «Четыре Колеса» — админ-панель
import { CONFIG } from './config.js';
import { api } from './api.js';
import { toast, hourLabel, humanDate, money, esc } from './app.js';

const $ = (s) => document.querySelector(s);
const SS_KEY = 'ck_admin_pw';
const B_STATUSES = ['Активна', 'В работе', 'Выполнено', 'Отменено'];
const H_STATUSES = ['Принято', 'На хранении', 'Выдано', 'Отменено'];
const CLS = { 'Активна': 's-active', 'В работе': 's-work', 'Выполнено': 's-done', 'Отменено': 's-cancel', 'Принято': 's-accepted', 'На хранении': 's-stored', 'Выдано': 's-done' };

const st = { pw: sessionStorage.getItem(SS_KEY) || '', tab: 'bookings', data: { bookings: [], hotel: [] } };

function route() {
  const open = location.hash === '#admin';
  $('#admin').hidden = !open;
  document.body.style.overflow = open ? 'hidden' : '';
  if (open) st.pw ? enter() : showLogin();
}
function showLogin() { $('#adminLogin').hidden = false; $('#adminApp').hidden = true; setTimeout(() => $('#adminLoginForm input').focus(), 50); }

async function enter() {
  try {
    await load();
    $('#adminLogin').hidden = true; $('#adminApp').hidden = false;
  } catch (err) {
    st.pw = ''; sessionStorage.removeItem(SS_KEY); showLogin();
    $('#adminLoginError').textContent = err.message;
  }
}

async function load() {
  const btn = $('#adminRefresh'); btn.disabled = true;
  try {
    const d = await api.getAdminData(st.pw);
    st.data = { bookings: d.bookings || [], hotel: d.hotel || [] };
    render();
  } finally { btn.disabled = false; }
}

$('#adminLoginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#adminLoginError').textContent = '';
  st.pw = e.target.password.value;
  const btn = e.target.querySelector('button'); btn.disabled = true;
  await enter();
  btn.disabled = false;
  if (st.pw) { sessionStorage.setItem(SS_KEY, st.pw); e.target.reset(); }
});
$('#adminLogout').addEventListener('click', () => { st.pw = ''; sessionStorage.removeItem(SS_KEY); location.hash = '#top'; });
$('#adminRefresh').addEventListener('click', () => load().then(() => toast('Данные обновлены')).catch((e) => toast(e.message, true)));

$('#adminTabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  st.tab = b.dataset.tab;
  document.querySelectorAll('#adminTabs button').forEach((x) => x.classList.toggle('active', x === b));
  setupFilters(); render();
});

function setupFilters() {
  const isB = st.tab === 'bookings';
  $('#fPost').hidden = !isB;
  $('#fDate').title = isB ? 'Дата записи' : 'Дата создания заявки';
  $('#fPost').innerHTML = '<option value="">Все посты</option>' + CONFIG.POSTS.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  $('#fStatus').innerHTML = '<option value="">Все статусы</option>' + (isB ? B_STATUSES : H_STATUSES).map((s) => `<option>${s}</option>`).join('');
}
['fSearch', 'fDate', 'fPost', 'fStatus'].forEach((id) => $('#' + id).addEventListener('input', render));
$('#fReset').addEventListener('click', () => { ['fSearch', 'fDate', 'fPost', 'fStatus'].forEach((id) => ($('#' + id).value = '')); render(); });

function render() {
  const q = $('#fSearch').value.trim().toLowerCase();
  const qd = q.replace(/\D/g, '');
  const date = $('#fDate').value, post = $('#fPost').value, status = $('#fStatus').value;
  const isB = st.tab === 'bookings';
  let list = isB ? [...st.data.bookings] : [...st.data.hotel];

  list = list.filter((r) => {
    if (status && r.status !== status) return false;
    if (isB && post && String(r.post) !== post) return false;
    if (date && (isB ? r.date : String(r.created).slice(0, 10)) !== date) return false;
    if (q) {
      const hay = [r.name, r.brand, r.model, r.car, r.id, r.comment].join(' ').toLowerCase();
      const phone = String(r.phone).replace(/\D/g, '');
      if (!hay.includes(q) && !(qd.length >= 3 && phone.includes(qd))) return false;
    }
    return true;
  });
  list.sort(isB ? (a, b) => (a.date + String(a.hour).padStart(2, '0')).localeCompare(b.date + String(b.hour).padStart(2, '0'))
                : (a, b) => String(b.created).localeCompare(String(a.created)));

  const all = isB ? st.data.bookings : st.data.hotel;
  const statuses = isB ? B_STATUSES : H_STATUSES;
  $('#adminStats').innerHTML = `<span>Показано: <b>${list.length}</b> из ${all.length}</span>` +
    statuses.map((s) => `<span>${s}: <b>${all.filter((r) => r.status === s).length}</b></span>`).join('');

  if (!list.length) { $('#adminList').innerHTML = '<div class="empty">Нет записей по выбранным фильтрам</div>'; return; }
  $('#adminList').innerHTML = list.map((r) => isB ? bookingRow(r) : hotelRow(r)).join('');
}

const tel = (p) => `<a href="tel:${esc(String(p).replace(/[^\d+]/g, ''))}">${esc(p)}</a>`;
const actions = (r, statuses) => `<div class="row-actions">${statuses.map((s) =>
  `<button data-id="${esc(r.id)}" data-status="${s}" class="${s === r.status ? 'cur' : ''} ${s === 'Отменено' ? 'danger' : ''}">${s === 'Отменено' ? 'Отменить' : s}</button>`).join('')}</div>`;

function bookingRow(r) {
  const post = CONFIG.POSTS.find((p) => String(p.id) === String(r.post));
  return `<div class="row ${r.status === 'Отменено' ? 'cancelled' : ''}">
    <div class="when"><b>${hourLabel(r.hour)}</b><small>${humanDate(r.date)}</small><small>${esc(post?.name || r.post)}</small></div>
    <div class="who"><span class="status ${CLS[r.status] || ''}">${esc(r.status)}</span><b style="display:block">${esc(r.name)}</b><small>${tel(r.phone)}</small></div>
    <div><b>${esc(r.brand)} ${esc(r.model)}</b><small>Диаметр ${esc(r.diameter)} · ${esc(r.id)}</small></div>
    <div class="cmt">${esc(r.comment) || '—'}</div>
    ${actions(r, B_STATUSES)}
  </div>`;
}
function hotelRow(r) {
  return `<div class="row ${r.status === 'Отменено' ? 'cancelled' : ''}">
    <div class="when"><b>${esc(r.months)} мес.</b><small>${humanDate(r.start)} —</small><small>${humanDate(r.end)}</small></div>
    <div class="who"><span class="status ${CLS[r.status] || ''}">${esc(r.status)}</span><b style="display:block">${esc(r.name)}</b><small>${tel(r.phone)}</small></div>
    <div><b>${esc(r.car)}</b><small>${esc(r.qty)} шт. · ${esc(r.type)} · ${esc(r.diameter)} · ${esc(r.season)}</small><small>${money(r.total)} ₽ · ${esc(r.id)}</small></div>
    <div class="cmt">${esc(r.comment) || '—'}</div>
    ${actions(r, H_STATUSES)}
  </div>`;
}

$('#adminList').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-status]'); if (!b || b.classList.contains('cur')) return;
  const { id, status } = b.dataset;
  if (status === 'Отменено' && !confirm('Отменить запись ' + id + '? Слот снова станет свободным.')) return;
  const sheet = st.tab === 'bookings' ? 'bookings' : 'hotel';
  b.disabled = true;
  try {
    await api.updateStatus(st.pw, sheet, id, status);
    const rec = st.data[sheet].find((x) => x.id === id); if (rec) rec.status = status;
    render(); toast(`${id}: ${status}`);
  } catch (err) { toast(err.message, true); b.disabled = false; }
});

addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#admin').hidden && $('#adminApp').hidden) location.hash = '#top'; });
addEventListener('hashchange', route);
setupFilters();
route();
