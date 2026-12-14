// נקודת הכניסה: התחברות, מבנה המסך וניתוב
import { backend, store, loadAll, startRealtime, stopRealtime, isAdmin, startPresence, updatePresence, get } from './api.js';
import { esc, ROLE_LABELS } from './util.js';
import { APP_NAME } from './config.js';
import { icon, toast, toastErr, wireInlineSave } from './ui.js';
import { renderDashboard } from './views/dashboard.js';
import { renderProjects } from './views/projects.js';
import { renderProject } from './views/project.js';
import { renderTasks } from './views/tasks.js';
import { renderMeetings, renderMeeting } from './views/meetings.js';
import { renderMeetingRun, leaveRun } from './views/meeting-run.js';
import { renderSettings, changePasswordModal } from './views/settings.js';

const app = document.getElementById('app');

// ===== התחברות =====
async function showLogin() {
  stopRealtime();
  document.body.classList.remove('presenting');
  let hasAdmin = true;
  try { hasAdmin = (await backend.fn('status')).hasAdmin; } catch { /* נמשיך למסך כניסה רגיל */ }
  if (!hasAdmin) return showSetup();
  app.innerHTML = `<div class="login-wrap"><form class="login-card" id="loginForm">
    <div class="login-logo">${icon('projects', 34)}</div>
    <h1>${esc(APP_NAME)}</h1>
    <label>שם משתמש<input name="u" dir="ltr" autocomplete="username" autocapitalize="none" required></label>
    <label>סיסמה<input name="p" type="password" dir="ltr" autocomplete="current-password" required></label>
    <button class="btn btn-primary btn-lg" type="submit">כניסה</button>
    <p class="muted small">שכחת סיסמה? פנה למנהל המערכת לאיפוס.</p>
  </form></div>`;
  const f = document.getElementById('loginForm');
  f.u.focus();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector('button'); btn.disabled = true; btn.textContent = 'מתחבר…';
    try { store.userId = await backend.signIn(f.u.value.trim(), f.p.value); await enter(); }
    catch (err) { toastErr(err); btn.disabled = false; btn.textContent = 'כניסה'; }
  };
}

function showSetup() {
  app.innerHTML = `<div class="login-wrap"><form class="login-card" id="setupForm">
    <div class="login-logo">${icon('settings', 34)}</div>
    <h1>הגדרה ראשונית</h1>
    <p>יצירת חשבון מנהל המערכת הראשון. אחר כך תוכל להוסיף משתמשים נוספים מתוך המערכת.</p>
    <label>שם מלא<input name="n" required></label>
    <label>שם משתמש<input name="u" dir="ltr" autocapitalize="none" required placeholder="לדוגמה: admin"><small>אותיות אנגליות קטנות, ספרות, נקודה או מקף</small></label>
    <label>סיסמה<input name="p" type="password" dir="ltr" autocomplete="new-password" required minlength="8"><small>לפחות 8 תווים</small></label>
    <label>אימות סיסמה<input name="p2" type="password" dir="ltr" autocomplete="new-password" required></label>
    <button class="btn btn-primary btn-lg" type="submit">יצירת מנהל מערכת</button>
  </form></div>`;
  const f = document.getElementById('setupForm');
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (f.p.value !== f.p2.value) return toast('הסיסמאות אינן זהות', 'err');
    const btn = f.querySelector('button'); btn.disabled = true;
    try {
      const username = f.u.value.trim().toLowerCase();
      await backend.fn('bootstrap', { username, password: f.p.value, full_name: f.n.value.trim() });
      store.userId = await backend.signIn(username, f.p.value);
      await enter();
      toast('ברוך הבא! התחל בהוספת קטגוריות, אנשי קשר ופרויקטים');
    } catch (err) { toastErr(err); btn.disabled = false; }
  };
}

async function enter() {
  app.innerHTML = '<div class="loading">טוען נתונים…</div>';
  try { await loadAll(); } catch (err) { app.innerHTML = `<div class="loading">שגיאה בטעינה: ${esc(err.message)} <button class="btn" onclick="location.reload()">נסה שוב</button></div>`; return; }
  if (!store.me || !store.me.active) {
    app.innerHTML = `<div class="login-wrap"><div class="login-card"><h1>החשבון אינו פעיל</h1><p>פנה למנהל המערכת.</p><button class="btn" id="lo">יציאה</button></div></div>`;
    document.getElementById('lo').onclick = logout;
    return;
  }
  // ליצירת איש קשר עבור המנהל הראשון
  if (isAdmin() && !store.data.contacts.some((c) => c.user_id === store.userId)) {
    try { const { insert } = await import('./api.js'); await insert('contacts', { name: store.me.full_name, user_id: store.userId, email: store.me.email }); } catch { /* לא קריטי */ }
  }
  renderShell();
  startRealtime();
  startPresence();
  route();
  if (store.me.must_change_password) await changePasswordModal({ forced: true });
}

async function logout() { await backend.signOut(); store.userId = null; store.me = null; showLogin(); }

// ===== מבנה המסך =====
const NAV = [
  { href: '#/dashboard', key: 'dashboard', label: 'דשבורד', icon: 'dashboard' },
  { href: '#/projects', key: 'projects', label: 'פרויקטים', icon: 'projects' },
  { href: '#/tasks', key: 'tasks', label: 'משימות', icon: 'tasks' },
  { href: '#/meetings', key: 'meetings', label: 'ישיבות', icon: 'meeting' },
  { href: '#/settings', key: 'settings', label: 'הגדרות', icon: 'settings' },
];

function renderShell() {
  app.innerHTML = `<div class="shell">
    <aside class="side">
      <div class="brand">${icon('projects', 22)}<span>${esc(APP_NAME)}</span></div>
      <nav class="nav">${NAV.map((n) => `<a href="${n.href}" data-key="${n.key}">${icon(n.icon)}<span>${n.label}</span></a>`).join('')}</nav>
      <button class="online-box" id="onlineBtn" title="מי מחובר עכשיו"><span class="online-dot"></span><span>מחוברים עכשיו: <b id="onlineCount">1</b></span></button>
      <div class="me"><div><b>${esc(store.me.full_name)}</b><span>${ROLE_LABELS[store.me.role]}</span></div>
        <button class="icon-btn" id="logout" title="יציאה">${icon('logout')}</button></div>
    </aside>
    <header class="topbar"><div class="brand">${icon('projects', 20)}<span>${esc(APP_NAME)}</span></div><span class="topbar-actions"><button class="online-mini" id="onlineBtn2" title="מי מחובר עכשיו"><span class="online-dot"></span><b id="onlineCount2">1</b></button><button class="icon-btn" id="logout2" title="יציאה">${icon('logout')}</button></span></header>
    <main id="view" class="view"></main>
    <nav class="bottom-nav">${NAV.map((n) => `<a href="${n.href}" data-key="${n.key}">${icon(n.icon, 20)}<span>${n.label}</span></a>`).join('')}</nav>
  </div>`;
  document.getElementById('logout').onclick = logout;
  document.getElementById('logout2').onclick = logout;
  document.getElementById('onlineBtn').onclick = showOnline;
  document.getElementById('onlineBtn2').onclick = showOnline;
}

// ===== מי מחובר עכשיו =====
const WHERE = { dashboard: 'בדשבורד', projects: 'ברשימת הפרויקטים', tasks: 'במשימות', meetings: 'בישיבות', settings: 'בהגדרות' };
function whereText(hash) {
  const [name, id, sub] = (hash.replace(/^#\/?/, '') || 'dashboard').split('/');
  if (name === 'project') return `בפרויקט: ${get('projects', id)?.name || ''}`;
  if (name === 'meeting') return `${sub === 'run' ? 'מנהל/צופה בישיבה' : 'בישיבה'}: ${get('meetings', id)?.subject || ''}`;
  return WHERE[name] || '';
}
function paintOnline() {
  const n = Math.max(1, (store.online || []).length);
  for (const id of ['onlineCount', 'onlineCount2']) { const el = document.getElementById(id); if (el) el.textContent = n; }
  const box = document.getElementById('onlineList');
  if (box) box.innerHTML = onlineListHtml();
}
const onlineListHtml = () => {
  const list = [...(store.online || [])].sort((a, b) => (a.uid === store.userId ? -1 : 0) || String(a.name).localeCompare(String(b.name), 'he'));
  if (!list.length) return '<p class="muted">רק אתה מחובר כרגע.</p>';
  return `<ul class="online-list">${list.map((u) => `<li><span class="online-dot"></span><div><b>${esc(u.name || 'משתמש')}</b>${u.uid === store.userId ? ' <span class="muted">(אתה)</span>' : ''}<small>${esc(ROLE_LABELS[u.role] || '')}${u.where ? ' · ' + esc(u.where) : ''}${u.since ? ' · מחובר מ-' + new Date(u.since).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : ''}</small></div></li>`).join('')}</ul>`;
};
function showOnline() {
  import('./ui.js').then(({ modal }) => {
    modal({ title: 'מחוברים עכשיו', body: `<div id="onlineList">${onlineListHtml()}</div><p class="muted small">הרשימה מתעדכנת בזמן אמת.</p>` });
  });
}
store.onChange((t) => { if (t === 'presence' || t === '*' || t === 'profiles') paintOnline(); });

// ===== ניתוב =====
let current = null;
function route() {
  const view = document.getElementById('view');
  if (!view) return;
  const parts = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('/');
  const [name, ...args] = parts;
  const isRun = name === 'meeting' && args[1] === 'run';
  if (!isRun) leaveRun();
  const navKey = { project: 'projects', meeting: 'meetings' }[name] || name;
  document.querySelectorAll('.nav a, .bottom-nav a').forEach((a) => a.classList.toggle('on', a.dataset.key === navKey));
  const map = {
    dashboard: renderDashboard, projects: renderProjects, project: renderProject, tasks: renderTasks,
    meetings: renderMeetings, meeting: isRun ? renderMeetingRun : renderMeeting, settings: renderSettings,
  };
  const fn = map[name] || renderDashboard;
  updatePresence(whereText(location.hash));
  const key = location.hash;
  if (current !== key) { window.scrollTo(0, 0); current = key; }
  try { fn(view, args); } catch (err) { console.error(err); view.innerHTML = `<div class="empty">שגיאה בהצגת המסך: ${esc(err.message)}</div>`; }
}

// רענון אוטומטי כשהנתונים משתנים (גם משינויים של משתמשים אחרים)
let pending = false;
const isEditing = () => {
  const a = document.activeElement;
  return a && document.getElementById('view')?.contains(a) && a.matches('input:not([type=checkbox]),textarea,select');
};
let timer = null;
store.onChange((t) => {
  if (t === 'presence') return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!document.getElementById('view')) return;
    if (document.querySelector('.modal-back')) { pending = true; return; }
    if (isEditing()) { pending = true; return; }
    const y = window.scrollY;
    const slide = document.querySelector('.slide');
    const sy = slide?.scrollTop;
    route();
    window.scrollTo(0, y);
    if (sy != null && document.querySelector('.slide')) document.querySelector('.slide').scrollTop = sy;
  }, 120);
});
document.addEventListener('focusout', () => {
  setTimeout(() => { if (pending && !isEditing() && !document.querySelector('.modal-back')) { pending = false; store.emit('*'); } }, 150);
});
// סגירת חלון – רענון אם הצטבר
new MutationObserver(() => { if (pending && !document.querySelector('.modal-back') && !isEditing()) { pending = false; store.emit('*'); } })
  .observe(document.body, { childList: true });

window.addEventListener('hashchange', () => { if (store.me) route(); });
wireInlineSave(document);

// ===== הפעלה =====
(async () => {
  try {
    store.userId = await backend.getUserId();
    if (store.userId) await enter(); else await showLogin();
  } catch (err) { console.error(err); await showLogin(); }
})();
