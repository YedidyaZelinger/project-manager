// "דופק הצוות" – בראש הדף האישי: מה אחרים עדכנו ב-24 השעות האחרונות, ותגי הצטיינות שבועיים
import { backend, get, rows, store } from '../api.js';
import { esc } from '../util.js';
import { icon } from '../ui.js';
import { FIELD } from './audit.js';

const st = { list: null, team: null, at: 0, loading: false, all: false, collapsed: false };
try { st.collapsed = localStorage.getItem('pm:pulseCollapsed') === '1'; } catch { /* */ }

export async function loadPulse() {
  if (st.loading || Date.now() - st.at < 60000) return;
  st.loading = true;
  const [list, team] = await Promise.all([
    backend.rpc('recent_activity', { p_hours: 24 }).catch(() => []),
    backend.rpc('team_stats', { p_days: 7 }).catch(() => null),
  ]);
  st.list = list || []; st.team = team; st.at = Date.now(); st.loading = false;
  paintPulse();
}
function paintPulse() { const box = document.getElementById('pulse'); if (box) box.outerHTML = pulseHtml(); }
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pulse]'); if (!b) return;
  if (b.dataset.pulse === 'all') st.all = !st.all;
  if (b.dataset.pulse === 'toggle') { st.collapsed = !st.collapsed; try { localStorage.setItem('pm:pulseCollapsed', st.collapsed ? '1' : '0'); } catch { /* */ } }
  paintPulse();
});

const KIND = { projects: 'פרויקט', tasks: 'משימה', milestones: 'אבן דרך', authorizations: 'הרשאה תקציבית', budget_codes: 'תב״ר', meeting_notes: 'סיכום ישיבה' };
function ago(iso) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
  if (m < 1) return 'עכשיו'; if (m < 60) return `לפני ${m} דק׳`;
  const h = Math.round(m / 60); return h === 1 ? 'לפני שעה' : h === 2 ? 'לפני שעתיים' : `לפני ${h} שעות`;
}
const isDone = (e) => e.table_name === 'tasks' && e.action === 'UPDATE' && (e.fields || []).includes('status') && e.new_status === 'done';
function phrase(e) {
  const k = KIND[e.table_name] || ''; const nm = e.title ? ` <b>"${esc(e.title)}"</b>` : '';
  if (e.table_name === 'meeting_notes') return e.action === 'DELETE' ? 'הסיר/ה סיכום ישיבה' : 'עדכן/ה את סיכום הישיבה';
  if (e.action === 'INSERT') return e.table_name === 'projects' ? 'פתח/ה את הפרויקט' : `הוסיף/ה ${k}${nm}`;
  if (e.action === 'DELETE') return `מחק/ה ${k}${nm}`;
  if (isDone(e)) return `✅ סגר/ה את המשימה${nm}`;
  const f = e.fields || [];
  if (e.table_name === 'milestones' && f.length === 1 && f[0] === 'progress') return `קידם/ה את אבן הדרך${nm}`;
  const fl = [...new Set(f.map((x) => FIELD[x] || x))].slice(0, 3).join(', ');
  return `עדכן/ה ${e.table_name === 'projects' ? 'את פרטי הפרויקט' : k + nm}${fl ? ` <span class="muted">(${esc(fl)})</span>` : ''}`;
}
function myProjectIds() {
  const me = rows('contacts').filter((c) => c.user_id === store.userId).map((c) => c.id);
  return new Set(rows('projects').filter((p) => me.includes(p.manager_contact_id) || (p.team_ids || []).some((t) => me.includes(t))).map((p) => p.id));
}

export function pulseHtml() {
  const head = `<div class="pulse-head"><h2>⚡ דופק הצוות <span class="muted small">· מה קרה במערכת ב-24 השעות האחרונות</span></h2>
    <button class="linkish small" data-pulse="toggle">${st.collapsed ? 'הצגה ▾' : 'הסתרה ▴'}</button></div>`;
  if (st.collapsed) return `<section class="card pulse collapsed" id="pulse">${head}</section>`;
  if (!st.list) return `<section class="card pulse" id="pulse">${head}<p class="muted">טוען…</p></section>`;

  const all = st.list;
  const others = all.filter((e) => e.user_id !== store.userId);
  const stat = {
    n: all.length,
    projects: new Set(all.map((e) => e.project_id).filter(Boolean)).size,
    done: new Set(all.filter(isDone).map((e) => e.record_id)).size,
    users: new Set(all.map((e) => e.user_id).filter(Boolean)).size,
  };
  const chips = `<div class="pulse-chips">
    <span>📝 <b>${stat.n}</b> עדכונים</span><span>📁 <b>${stat.projects}</b> פרויקטים עודכנו</span>
    <span>✅ <b>${stat.done}</b> משימות נסגרו</span><span>👥 <b>${stat.users}</b> משתמשים פעילים</span></div>`;

  return `<section class="card pulse" id="pulse">${head}${chips}
    <div class="pulse-grid">${awardsHtml()}<div class="pulse-feed">${feedHtml(others)}</div></div></section>`;
}

function awardsHtml() {
  const t = st.team;
  if (!t) return '<div class="awards"></div>';
  const best = (key) => { const r = [...t].filter((u) => Number(u[key]) > 0).sort((a, b) => Number(b[key]) - Number(a[key]) || Number(b.ops) - Number(a.ops))[0]; return r || null; };
  const me = store.userId;
  const aw = [
    { ico: '🏆', title: 'הכי פעיל/ה', u: best('ops'), stat: (u) => `${u.ops} עדכונים` },
    { ico: '✅', title: 'סוגר/ת המשימות', u: best('tasks_done'), stat: (u) => `${u.tasks_done} משימות נסגרו` },
    { ico: '🗂️', title: 'על כל החזיתות', u: best('projects'), stat: (u) => `עדכן/ה ${u.projects} פרויקטים שונים` },
  ];
  const tiles = aw.map((a) => `<div class="award ${a.u && a.u.user_id === me ? 'mine' : ''}"><span class="aw-ico">${a.ico}</span>
      <div><span class="aw-t">${a.title}</span>${a.u ? `<b>${esc(a.u.full_name)}</b><span class="aw-s">${a.stat(a.u)}${a.u.user_id === me ? ' · זה את/ה! 👏' : ''}</span>` : '<span class="aw-s muted">עדיין פנוי – אולי את/ה? 🙂</span>'}</div></div>`).join('');
  const rank = t.findIndex((u) => u.user_id === me);
  const mine = rank >= 0 ? `<p class="aw-me">המקום שלך השבוע: <b>${rank + 1}</b> מתוך ${t.length} · ${t[rank].ops} עדכונים${Number(t[rank].tasks_done) ? `, ${t[rank].tasks_done} משימות נסגרו` : ''}</p>` : '';
  return `<div class="awards"><div class="aw-h">אלופי השבוע <span class="muted small">(7 ימים)</span></div>${tiles}${mine}</div>`;
}

function feedHtml(list) {
  // מאחדים שינויים רצופים של אותו משתמש באותו פריט
  const merged = [];
  for (const e of list) {
    const last = merged[merged.length - 1];
    if (last && last.user_id === e.user_id && last.record_id === e.record_id && last.action === 'UPDATE' && e.action === 'UPDATE') {
      last.fields = [...new Set([...(last.fields || []), ...(e.fields || [])])]; if (!last.new_status) last.new_status = e.new_status; continue;
    }
    merged.push({ ...e, fields: e.fields ? [...e.fields] : e.fields });
  }
  const byProj = new Map();
  for (const e of merged) { if (!e.project_id) continue; if (!byProj.has(e.project_id)) byProj.set(e.project_id, []); byProj.get(e.project_id).push(e); }
  const groups = [...byProj.entries()];
  if (!groups.length) return '<div class="feed-empty">🌤️ שקט… אף אחד אחר לא עדכן פרויקטים ב-24 השעות האחרונות.</div>';
  const mineP = myProjectIds();
  groups.sort((a, b) => (mineP.has(b[0]) - mineP.has(a[0])) || String(b[1][0].changed_at).localeCompare(String(a[1][0].changed_at)));
  const shown = st.all ? groups : groups.slice(0, 5);
  return `<div class="feed-h">מה עדכנו אחרים</div><div class="act-list">${shown.map(([pid, items]) => {
    const p = get('projects', pid);
    return `<div class="act-proj ${mineP.has(pid) ? 'mine' : ''}">
      <div class="act-ph"><a href="#/project/${pid}">${esc(p?.name || 'פרויקט שנמחק')}</a>${mineP.has(pid) ? '<span class="pill-mine">הפרויקט שלך</span>' : ''}<span class="muted small">${items.length} עדכונים</span></div>
      <ul>${items.slice(0, 3).map((e) => `<li><span class="act-who">${esc(e.user_name || 'המערכת')}</span> ${phrase(e)} <span class="act-t">${ago(e.changed_at)}</span></li>`).join('')}
      ${items.length > 3 ? `<li class="muted small">ועוד ${items.length - 3}</li>` : ''}</ul></div>`;
  }).join('')}</div>${groups.length > 5 ? `<button class="linkish small" data-pulse="all">${st.all ? 'הצגת פחות' : `הצגת כל ${groups.length} הפרויקטים`}</button>` : ''}`;
}
