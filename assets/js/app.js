// נקודת הכניסה: התחברות, מבנה המסך וניתוב
import { backend, store, loadAll, startRealtime, stopRealtime, isAdmin, canMeet, canViewMerkava, startPresence, updatePresence, get } from './api.js';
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
import { renderNhsImport, canImportNhs } from './views/nhs-import.js';
import { renderMerkava } from './views/merkava.js';
import { renderMy } from './views/my.js';
import { renderHelp, paintNewsDot } from './views/help.js';
import { renderAudit } from './views/audit.js';

const app = document.getElementById('app');

// ===== התחברות =====
async function showLogin(note = '') {
  stopRealtime();
  document.body.classList.remove('presenting');
  let hasAdmin = true;
  try { hasAdmin = (await backend.fn('status')).hasAdmin; } catch { /* נמשיך למסך כניסה רגיל */ }
  if (!hasAdmin) return showSetup();
  app.innerHTML = `<div class="login-wrap"><form class="login-card" id="loginForm">
    <div class="login-logo">${icon('projects', 34)}</div>
    <h1>${esc(APP_NAME)}</h1>
    ${note ? `<p class="login-note">${esc(note)}</p>` : ''}
    <label>שם משתמש<input name="u" dir="ltr" autocomplete="username" autocapitalize="none" required></label>
    <label>סיסמה<input name="p" type="password" dir="ltr" autocomplete="current-password" required></label>
    <button class="btn btn-primary btn-lg" type="submit">כניסה</button>
    <p class="muted small">שכחת סיסמה? פנה למנהל המערכת לאיפוס.</p>
    <p class="small"><a href="#/join">אין לך משתמש? לבקשת הצטרפות</a></p>
  </form></div>`;
  const f = document.getElementById('loginForm');
  f.u.focus();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector('button'); btn.disabled = true; btn.textContent = 'מתחבר…';
    try { store.userId = await backend.signIn(f.u.value.trim(), f.p.value); history.replaceState(null, '', '#/my'); await enter(); }
    catch (err) { toastErr(err); btn.disabled = false; btn.textContent = 'כניסה'; }
  };
}

// ===== בקשת הצטרפות (קישור ציבורי) =====
function showJoin() {
  document.body.classList.remove('presenting');
  app.innerHTML = `<div class="login-wrap"><form class="login-card join-card" id="joinForm" autocomplete="on">
    <div class="login-logo">${icon('users', 32)}</div>
    <h1>בקשת הצטרפות למערכת</h1>
    <p class="muted">ממלאים את הפרטים, ומנהל המערכת יאשר את הבקשה. אחרי האישור אפשר להיכנס עם שם המשתמש והסיסמה שבחרת.</p>
    <label>שם מלא *<input name="full_name" required autocomplete="name"></label>
    <label>תפקיד<input name="job_title" placeholder="לדוגמה: מהנדס, רכזת חינוך"></label>
    <label>טלפון<input name="phone" type="tel" dir="ltr" autocomplete="tel"></label>
    <label>מייל<input name="email" type="email" dir="ltr" autocomplete="email"></label>
    <label>שם משתמש לכניסה *<input name="username" dir="ltr" autocapitalize="none" required autocomplete="username"><small>אותיות אנגליות קטנות, ספרות, נקודה או מקף. לדוגמה: dana.cohen</small></label>
    <label>סיסמה *<input name="password" type="password" dir="ltr" required minlength="8" autocomplete="new-password"><small>לפחות 8 תווים</small></label>
    <label>אימות סיסמה *<input name="password2" type="password" dir="ltr" required autocomplete="new-password"></label>
    <input name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
    <button class="btn btn-primary btn-lg" type="submit">שליחת בקשה</button>
    <p class="small"><a href="#/">כבר יש לך משתמש? לכניסה</a></p>
  </form></div>`;
  const f = document.getElementById('joinForm');
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (f.password.value !== f.password2.value) return toast('הסיסמאות אינן זהות', 'err');
    if (!f.phone.value.trim() && !f.email.value.trim()) return toast('נא למלא טלפון או מייל', 'err');
    const btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'שולח…';
    try {
      await backend.fn('join', { full_name: f.full_name.value, job_title: f.job_title.value, phone: f.phone.value, email: f.email.value, username: f.username.value.trim().toLowerCase(), password: f.password.value, website: f.website.value });
      app.innerHTML = `<div class="login-wrap"><div class="login-card"><div class="login-logo">${icon('check', 32)}</div><h1>הבקשה נשלחה</h1>
        <p>מנהל המערכת יבדוק את הבקשה. אחרי האישור אפשר להיכנס עם שם המשתמש <b dir="ltr">${esc(f.username.value.trim().toLowerCase())}</b> והסיסמה שבחרת.</p>
        <a class="btn btn-primary" href="#/">למסך הכניסה</a></div></div>`;
    } catch (err) { toastErr(err); btn.disabled = false; btn.textContent = 'שליחת בקשה'; }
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
    app.innerHTML = store.me?.pending
      ? `<div class="login-wrap"><div class="login-card"><div class="login-logo">${icon('clock', 32)}</div><h1>הבקשה ממתינה לאישור</h1><p>מנהל המערכת עדיין לא אישר את בקשת ההצטרפות שלך. נסה שוב מאוחר יותר.</p><button class="btn" id="lo">יציאה</button></div></div>`
      : `<div class="login-wrap"><div class="login-card"><h1>החשבון אינו פעיל</h1><p>פנה למנהל המערכת.</p><button class="btn" id="lo">יציאה</button></div></div>`;
    document.getElementById('lo').onclick = logout;
    return;
  }
  // ליצירת איש קשר עבור המנהל הראשון
  if (isAdmin() && !store.data.contacts.some((c) => c.user_id === store.userId)) {
    if (store.me?.role === 'admin') try { const { insert } = await import('./api.js'); await insert('contacts', { name: store.me.full_name, user_id: store.userId, email: store.me.email }); } catch { /* לא קריטי */ }
  }
  // כל כניסה למערכת נפתחת בדף האישי (קישור ישיר למסך אחר נשמר)
  if (!location.hash || location.hash === '#/' || location.hash === '#') history.replaceState(null, '', '#/my');
  renderShell();
  paintPendBadge();
  startRealtime();
  startPresence();
  heartbeat();
  startIdle();
  route();
  if (store.me.must_change_password) await changePasswordModal({ forced: true });
}

// ===== ניתוק אוטומטי אחרי 10 דקות בלי שימוש (משותף לכל הלשוניות הפתוחות) =====
const IDLE_MS = 10 * 60 * 1000, WARN_MS = 60 * 1000, IDLE_KEY = 'pm:lastActivity';
let idleTick = null, lastMark = 0;
const markActive = () => {
  const now = Date.now();
  if (now - lastMark < 5000) return;
  lastMark = now;
  try { localStorage.setItem(IDLE_KEY, String(now)); } catch { /* */ }
  document.querySelector('.idle-warn')?.remove();
};
const lastActive = () => { try { return Number(localStorage.getItem(IDLE_KEY)) || lastMark; } catch { return lastMark; } };
function startIdle() {
  lastMark = 0; markActive();
  ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach((ev) => window.addEventListener(ev, markActive, { passive: true, capture: true }));
  clearInterval(idleTick);
  idleTick = setInterval(() => {
    if (!store.userId) return;
    const left = IDLE_MS - (Date.now() - lastActive());
    if (left <= 0) { logout('נותקת אוטומטית אחרי 10 דקות ללא שימוש. אפשר להיכנס שוב.'); return; }
    let w = document.querySelector('.idle-warn');
    if (left <= WARN_MS) {
      if (!w) {
        w = document.createElement('div'); w.className = 'idle-warn';
        w.innerHTML = '<div><h2>עדיין כאן?</h2><p>לא הייתה פעילות כמה דקות, ולכן המערכת תנתק אותך בעוד:</p><div class="idle-count"></div><button class="btn btn-primary btn-lg">אני כאן, להמשיך</button></div>';
        document.body.appendChild(w);
      }
      const sec = Math.ceil(left / 1000);
      w.querySelector('.idle-count').textContent = `0:${String(sec).padStart(2, '0')}`;
    } else if (w) w.remove();
  }, 1000);
}

// "נראה לאחרונה": עדכון בכניסה וכל 5 דקות
let hb = null;
function heartbeat() {
  const beat = () => { if (store.userId && store.me?.active) backend.update('profiles', store.userId, { last_seen_at: new Date().toISOString() }).catch(() => {}); };
  beat(); clearInterval(hb); hb = setInterval(beat, 5 * 60 * 1000);
}

async function logout(note) {
  clearInterval(hb); clearInterval(idleTick); document.querySelector('.idle-warn')?.remove();
  try { stopRealtime(); } catch { /* */ }
  await backend.signOut(); store.userId = null; store.me = null;
  await showLogin(typeof note === 'string' ? note : '');
}

// ===== מבנה המסך =====
const NAV = [
  { href: '#/my', key: 'my', label: 'הדף שלי', icon: 'check' },
  { href: '#/dashboard', key: 'dashboard', label: 'דשבורד', icon: 'dashboard' },
  { href: '#/projects', key: 'projects', label: 'פרויקטים', icon: 'projects' },
  { href: '#/tasks', key: 'tasks', label: 'משימות', icon: 'tasks' },
  { href: '#/meetings', key: 'meetings', label: 'ישיבות', icon: 'meeting' },
  { href: '#/merkava', key: 'merkava', label: 'מיצוי תקציבים', icon: 'money' },
  { href: '#/nhs', key: 'nhs', label: 'ייבוא הנה״ח', icon: 'download' },
  { href: '#/audit', key: 'audit', label: 'יומן פעולות', icon: 'reset' },
  { href: '#/help', key: 'help', label: 'מדריכים ועדכונים', icon: 'book' },
  { href: '#/settings', key: 'settings', label: 'הגדרות', icon: 'settings' },
];

const MOBILE_MAIN = ['my', 'dashboard', 'projects', 'tasks'];
const navItems = () => NAV.filter((n) => (n.key !== 'meetings' || canMeet()) && (n.key !== 'nhs' || canImportNhs()) && (n.key !== 'merkava' || canViewMerkava()) && (n.key !== 'audit' || isAdmin()));
function renderShell() {
  app.innerHTML = `<div class="shell">
    <aside class="side">
      <div class="brand">${icon('projects', 22)}<span>${esc(APP_NAME)}</span></div>
      <nav class="nav">${navItems().map((n) => `<a href="${n.href}" data-key="${n.key}">${icon(n.icon)}<span>${n.label}</span>${n.key === 'settings' ? '<i class="nav-badge" id="pendBadge" hidden></i>' : ''}${n.key === 'help' ? '<i class="news-dot" hidden></i>' : ''}</a>`).join('')}</nav>
      <button class="online-box" id="onlineBtn" title="מי מחובר עכשיו"><span class="online-dot"></span><span>מחוברים עכשיו: <b id="onlineCount">1</b></span></button>
      <div class="me"><div><b>${esc(store.me.full_name)}</b><span>${ROLE_LABELS[store.me.role]}</span></div>
        <button class="icon-btn" id="logout" title="יציאה">${icon('logout')}</button></div>
    </aside>
    <header class="topbar"><div class="brand">${icon('projects', 20)}<span>${esc(APP_NAME)}</span></div><span class="topbar-actions"><button class="online-mini" id="onlineBtn2" title="מי מחובר עכשיו"><span class="online-dot"></span><b id="onlineCount2">1</b></button><button class="icon-btn" id="logout2" title="יציאה">${icon('logout')}</button></span></header>
    <main id="view" class="view"></main>
    <nav class="bottom-nav">${navItems().filter((n) => MOBILE_MAIN.includes(n.key)).map((n) => `<a href="${n.href}" data-key="${n.key}">${icon(n.icon, 20)}<span>${n.label}</span></a>`).join('')}
      ${navItems().some((n) => !MOBILE_MAIN.includes(n.key)) ? `<a href="javascript:void 0" id="moreBtn" data-key="more">${icon('menu', 20)}<span>עוד</span><i class="news-dot" hidden></i></a>` : ''}</nav>
    <div class="more-sheet" id="moreSheet" hidden><div class="more-box">${navItems().filter((n) => !MOBILE_MAIN.includes(n.key)).map((n) => `<a href="${n.href}" data-key="${n.key}">${icon(n.icon, 20)}<span>${n.label}</span>${n.key === 'help' ? '<i class="news-dot" hidden></i>' : ''}</a>`).join('')}</div></div>
  </div>`;
  document.getElementById('logout').onclick = logout;
  document.getElementById('logout2').onclick = logout;
  const sheet = document.getElementById('moreSheet'), moreBtn = document.getElementById('moreBtn');
  if (moreBtn) moreBtn.onclick = () => { sheet.hidden = !sheet.hidden; };
  sheet.onclick = () => { sheet.hidden = true; };
  document.getElementById('onlineBtn').onclick = showOnline;
  document.getElementById('onlineBtn2').onclick = showOnline;
}

// ===== מי מחובר עכשיו =====
const WHERE = { my: 'בדף האישי', merkava: 'במיצוי תקציבים', nhs: 'בייבוא הנה״ח', dashboard: 'בדשבורד', projects: 'ברשימת הפרויקטים', tasks: 'במשימות', meetings: 'בישיבות', settings: 'בהגדרות', help: 'במדריכים', audit: 'ביומן הפעולות' };
function whereText(hash) {
  const [name, id, sub] = (hash.replace(/^#\/?/, '') || 'my').split('/');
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
function paintPendBadge() {
  const b = document.getElementById('pendBadge'); if (!b) return;
  const n = isAdmin() ? (store.data.profiles || []).filter((p) => p.pending).length : 0;
  b.hidden = !n; b.textContent = n; b.title = n ? `${n} בקשות הצטרפות ממתינות` : '';
}
store.onChange((t) => {
  if (t === 'presence' || t === '*' || t === 'profiles') paintOnline();
  if (t === '*' || t === 'profiles') paintPendBadge();
});

// ===== ניתוב =====
let current = null;
function route() {
  const view = document.getElementById('view');
  if (!view) return;
  const parts = (location.hash.replace(/^#\/?/, '') || 'my').split('/');
  let [name, ...args] = parts;
  if ((name === 'meetings' || name === 'meeting') && !canMeet()) { name = 'dashboard'; args = []; }
  if (name === 'merkava' && !canViewMerkava()) { name = 'dashboard'; args = []; }
  if (name === 'audit' && !isAdmin()) { name = 'dashboard'; args = []; }
  const isRun = name === 'meeting' && args[1] === 'run';
  if (!isRun) leaveRun();
  const navKey = { project: 'projects', meeting: 'meetings' }[name] || name;
  document.querySelectorAll('.nav a, .bottom-nav a, .more-box a').forEach((a) => a.classList.toggle('on', a.dataset.key === navKey));
  document.getElementById('moreBtn')?.classList.toggle('on', !MOBILE_MAIN.includes(navKey));
  const map = {
    dashboard: renderDashboard, projects: renderProjects, project: renderProject, tasks: renderTasks,
    meetings: renderMeetings, meeting: isRun ? renderMeetingRun : renderMeeting, settings: renderSettings, my: renderMy, nhs: renderNhsImport, merkava: renderMerkava, help: renderHelp, audit: renderAudit,
  };
  const fn = map[name] || renderMy;
  updatePresence(whereText(location.hash));
  const key = location.hash;
  if (current !== key) { window.scrollTo(0, 0); current = key; }
  try { fn(view, args); paintNewsDot(); } catch (err) { console.error(err); view.innerHTML = `<div class="empty">שגיאה בהצגת המסך: ${esc(err.message)}</div>`; }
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

window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#/join')) { showJoin(); return; }
  if (store.me?.active) { if (!document.getElementById('view')) { renderShell(); startPresence(); } route(); }
  else if (!document.getElementById('loginForm') && !store.userId) showLogin();
});
wireInlineSave(document);

// ===== הפעלה =====
(async () => {
  try {
    if (location.hash.startsWith('#/join')) { showJoin(); return; }
    store.userId = await backend.getUserId();
    // חזרה אחרי יותר מ-10 דקות בלי שימוש: מנתקים במקום להמשיך את החיבור הישן
    let la = 0; try { la = Number(localStorage.getItem(IDLE_KEY)) || 0; } catch { /* */ }
    if (store.userId && la && Date.now() - la > IDLE_MS) { await logout('נותקת אוטומטית אחרי 10 דקות ללא שימוש. אפשר להיכנס שוב.'); return; }
    if (store.userId) await enter(); else await showLogin();
  } catch (err) { console.error(err); await showLogin(); }
})();
