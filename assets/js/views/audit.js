// יומן פעולות (למנהל המערכת): כל השינויים בתקופה האחרונה, עם אפשרות לבטל פעולה או קבוצת פעולות
import { backend, rows, get, loadAll, isAdmin } from '../api.js';
import { esc, fmtDate, fmtMoney, PROJECT_STATUS, HEALTH, TASK_STATUS, APPROVAL } from '../util.js';
import { icon, toast, toastErr, modal, confirmBox } from '../ui.js';

const TABLE_LABEL = {
  projects: 'פרויקט', tasks: 'משימה', milestones: 'אבן דרך', authorizations: 'הרשאה תקציבית', budget_codes: 'תב״ר',
  categories: 'קטגוריה', contacts: 'איש קשר', meetings: 'ישיבה', meeting_notes: 'סיכום בישיבה', profiles: 'משתמש',
};
const TABLE_PLURAL = {
  projects: 'פרויקטים', tasks: 'משימות', milestones: 'אבני דרך', authorizations: 'הרשאות תקציביות', budget_codes: 'תב״רים',
  categories: 'קטגוריות', contacts: 'אנשי קשר', meetings: 'ישיבות', meeting_notes: 'סיכומים בישיבה', profiles: 'משתמשים',
};
const ACTION = { INSERT: { t: 'הוספה', v: 'הוסיף/ה', cls: 'ins' }, UPDATE: { t: 'עדכון', v: 'עדכן/ה', cls: 'upd' }, DELETE: { t: 'מחיקה', v: 'מחק/ה', cls: 'del' } };
const IGNORE = new Set(['updated_at', 'last_seen_at', 'created_at', 'completed_at', 'nhs_synced_at', 'id']);
export const FIELD = {
  name: 'שם', title: 'כותרת', description: 'תיאור', notes: 'הערות', status: 'סטטוס', health: 'מצב', manager_contact_id: 'מנהל',
  open_date: 'תאריך פתיחה', category_ids: 'קטגוריות', team_ids: 'צוות', plenary_status: 'אישור מליאה', plenary_date: 'תאריך אישור מליאה',
  supervisor_status: 'אישור ממונה', supervisor_date: 'תאריך אישור ממונה', plenary_approved: 'אישור מליאה', supervisor_approved: 'אישור ממונה',
  project_id: 'פרויקט', milestone_id: 'אבן דרך', responsible_contact_id: 'אחראי', due_date: 'תאריך יעד', start_date: 'תאריך התחלה',
  progress: 'התקדמות %', sort_order: 'סדר', source: 'מקור', is_approved: 'אושר', amount: 'סכום', amount_reported: 'דווח',
  amount_received: 'התקבל', expiry_date: 'תוקף', merkava_number: 'מס׳ מרכב״ה', regulation_number: 'מס׳ תקנה', code: 'מספר תב״ר',
  nhs_name: 'שם בהנה״ח', nhs_status: 'מצב בהנה״ח', income_budget: 'תקציב הכנסות', income_actual: 'הכנסות בפועל', expense_budget: 'תקציב הוצאות',
  expense_actual: 'הוצאות בפועל', reserved: 'שריון', balance: 'יתרה', income_lines: 'פירוט הכנסות', color: 'צבע', email: 'מייל', phone: 'טלפון',
  user_id: 'משתמש מקושר', is_core: 'צוות קבוע', is_strategic: 'פרויקט אסטרטגי', subject: 'נושא', meeting_date: 'מועד', start_time: 'משעה', end_time: 'עד שעה', location: 'מקום',
  participant_ids: 'משתתפים', project_ids: 'פרויקטים בישיבה', agenda: 'סדר יום', general_notes: 'הערות כלליות', closed_at: 'נסגרה',
  meeting_id: 'ישיבה', decisions: 'החלטות', skipped: 'לא נדון', username: 'שם משתמש', full_name: 'שם מלא', role: 'הרשאה', active: 'פעיל',
  must_change_password: 'חובת החלפת סיסמה', pending: 'ממתין לאישור', job_title: 'תפקיד', requested_at: 'בקשה', can_import_nhs: 'ייבוא הנה״ח',
  can_view_merkava: 'מיצוי תקציבים', can_manage_projects: 'הוספת/מחיקת פרויקטים', can_meet: 'ישיבות',
};
const MONEY = new Set(['amount', 'amount_reported', 'amount_received', 'income_budget', 'income_actual', 'expense_budget', 'expense_actual', 'reserved', 'balance']);
const DATES = new Set(['open_date', 'due_date', 'start_date', 'expiry_date', 'plenary_date', 'supervisor_date', 'meeting_date']);
const ROLE_NAMES = { admin: 'מנהל מערכת', editor: 'עורך', pm: 'מנהל פרויקט', viewer: 'צופה', meetings: 'עורך ומנהל ישיבות' };

const RANGES = [[24, '24 השעות האחרונות'], [72, '3 ימים'], [168, 'שבוע']];
const st = { hours: 24, log: null, loadedFor: null, loading: false, user: '', table: '', action: '', q: '', open: new Set() };

// ===== עזר לתצוגה =====
const userName = (id) => (id ? (get('profiles', id)?.full_name || 'משתמש שנמחק') : 'המערכת (ייבוא / פעולה אוטומטית)');
const contactName = (id) => get('contacts', id)?.name || '—';
const projName = (id) => get('projects', id)?.name || '';
function recName(e) {
  const d = e.new_data || e.old_data || {};
  switch (e.table_name) {
    case 'projects': return d.name;
    case 'tasks': return d.title;
    case 'milestones': return d.name;
    case 'authorizations': return [d.source, d.description].filter(Boolean).join(' – ') || 'הרשאה';
    case 'budget_codes': return `תב״ר ${d.code || ''}`;
    case 'categories': case 'contacts': return d.name;
    case 'meetings': return d.subject;
    case 'meeting_notes': return get('meetings', d.meeting_id)?.subject || 'ישיבה';
    case 'profiles': return d.full_name;
    default: return '';
  }
}
function recProject(e) {
  const d = e.new_data || e.old_data || {};
  if (e.table_name === 'projects' || !d.project_id) return '';
  return projName(d.project_id) || (e._ctxProject || '');
}
function fmtVal(k, v) {
  if (v === null || v === undefined || v === '') return '<span class="muted">—</span>';
  if (typeof v === 'boolean') return v ? 'כן' : 'לא';
  if (MONEY.has(k)) return fmtMoney(v);
  if (DATES.has(k)) return fmtDate(v);
  if (k === 'manager_contact_id' || k === 'responsible_contact_id') return esc(contactName(v));
  if (k === 'project_id') return esc(projName(v) || '—');
  if (k === 'milestone_id') return esc(get('milestones', v)?.name || '—');
  if (k === 'user_id') return esc(userName(v));
  if (k === 'category_ids') return esc((v || []).map((id) => get('categories', id)?.name || '?').join(', ') || '—');
  if (k === 'team_ids' || k === 'participant_ids') return esc((v || []).map(contactName).join(', ') || '—');
  if (k === 'project_ids') return `${(v || []).length} פרויקטים`;
  if (k === 'status') return esc(PROJECT_STATUS[v] || TASK_STATUS[v] || ({ planned: 'מתוכננת', in_progress: 'בתהליך', closed: 'נסגרה' })[v] || v);
  if (k === 'health') return esc(HEALTH[v] || v);
  if (k === 'plenary_status' || k === 'supervisor_status') return esc(APPROVAL[v] || v);
  if (k === 'role') return esc(ROLE_NAMES[v] || v);
  if (k === 'color') return `<i class="au-color" style="background:${esc(v)}"></i>`;
  if (typeof v === 'object') return '<span class="muted">(נתונים מפורטים)</span>';
  const s = String(v);
  return esc(s.length > 90 ? s.slice(0, 90) + '…' : s);
}
const changedKeys = (e) => (e.action !== 'UPDATE' ? [] : Object.keys({ ...e.old_data, ...e.new_data })
  .filter((k) => !IGNORE.has(k) && JSON.stringify(e.old_data?.[k] ?? null) !== JSON.stringify(e.new_data?.[k] ?? null)));
const timeOf = (iso) => new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
function whenOf(iso) {
  const d = new Date(iso); const today = new Date().toDateString();
  const y = new Date(Date.now() - 864e5).toDateString();
  return (d.toDateString() === today ? 'היום' : d.toDateString() === y ? 'אתמול' : fmtDate(iso.slice(0, 10))) + ' ' + timeOf(iso);
}

// ===== קיבוץ: פעולה אחת (אותה טרנזקציה) → קבוצות רצופות דומות =====
function buildGroups(log) {
  const ops = [];
  for (const e of log) {
    const last = ops[ops.length - 1];
    if (last && last.at === e.changed_at && last.by === e.changed_by) last.items.push(e);
    else ops.push({ at: e.changed_at, by: e.changed_by, items: [e] });
  }
  for (const op of ops) {
    op.items.sort((a, b) => a.id - b.id);
    op.main = op.items[0];
    const pname = op.main.table_name === 'projects' ? recName(op.main) : '';
    if (pname) op.items.forEach((x) => { x._ctxProject = pname; });
    op.sig = `${op.by}|${op.main.table_name}|${op.main.action}`;
  }
  const groups = [];
  for (const op of ops) {
    const g = groups[groups.length - 1];
    const gap = g ? Math.abs(new Date(g.ops[g.ops.length - 1].at) - new Date(op.at)) : Infinity;
    if (g && g.sig === op.sig && gap < 120000 && op.items.length === 1 && g.ops.every((o) => o.items.length === 1)) g.ops.push(op);
    else groups.push({ sig: op.sig, ops: [op] });
  }
  return groups.map((g, i) => {
    const items = g.ops.flatMap((o) => o.items);
    return { key: `${g.ops[0].at}|${g.ops[0].by}|${i}`, ops: g.ops, items, main: g.ops[0].main, by: g.ops[0].by, at: g.ops[0].at, endAt: g.ops[g.ops.length - 1].at };
  });
}

function summary(g) {
  const m = g.main; const a = ACTION[m.action];
  if (g.items.length === 1) return `${a.v} ${TABLE_LABEL[m.table_name] || m.table_name}: <b>${esc(recName(m) || '')}</b>`;
  if (g.ops.length === 1) {
    const extra = {};
    g.items.slice(1).forEach((x) => { extra[x.table_name] = (extra[x.table_name] || 0) + 1; });
    const ex = Object.entries(extra).map(([t, n]) => `${n} ${TABLE_PLURAL[t] || t}`).join(', ');
    return `${a.v} ${TABLE_LABEL[m.table_name] || m.table_name}: <b>${esc(recName(m) || '')}</b>${ex ? ` <span class="muted">(וגם ${ex})</span>` : ''}`;
  }
  return `${a.v} ${g.items.length} ${TABLE_PLURAL[m.table_name] || m.table_name}`;
}

function itemHtml(e, showUndo) {
  const a = ACTION[e.action]; const keys = changedKeys(e); const pj = recProject(e);
  let detail = '';
  if (e.action === 'UPDATE') detail = keys.map((k) => `<div class="au-chg"><span class="au-f">${esc(FIELD[k] || k)}</span> ${fmtVal(k, e.old_data?.[k])} <span class="au-arrow">←</span> <b>${fmtVal(k, e.new_data?.[k])}</b></div>`).join('');
  return `<div class="au-item ${e.undone_at ? 'undone' : ''}">
    <span class="au-act ${a.cls}">${a.t}</span>
    <div class="au-body"><div><span class="muted">${esc(TABLE_LABEL[e.table_name] || e.table_name)}:</span> <b>${esc(recName(e) || '')}</b>${pj ? ` <span class="muted">· ${esc(pj)}</span>` : ''}</div>${detail}
      ${e.undone_at ? `<div class="au-undone">${icon('reset', 13)} בוטל ע״י ${esc(userName(e.undone_by))} · ${whenOf(e.undone_at)}</div>` : ''}</div>
    ${showUndo && !e.undone_at ? `<button class="btn btn-sm au-undo1" data-undo-ids="${e.id}" title="ביטול הפעולה הזו בלבד">${icon('reset', 13)} ביטול</button>` : ''}
  </div>`;
}

// ===== מסך =====
export async function renderAudit(el) {
  if (!isAdmin()) { el.innerHTML = '<div class="empty">המסך זמין למנהל המערכת בלבד.</div>'; return; }
  if (st.loadedFor !== st.hours && !st.loading) { load(el); }
  const log = st.log;
  const users = log ? [...new Set(log.map((e) => e.changed_by || ''))] : [];
  const visible = (log || []).filter((e) => e.action !== 'UPDATE' || changedKeys(e).length);
  let groups = buildGroups(visible);
  if (st.user) groups = groups.filter((g) => (g.by || '') === (st.user === '-' ? '' : st.user));
  if (st.table) groups = groups.filter((g) => g.items.some((x) => x.table_name === st.table));
  if (st.action) groups = groups.filter((g) => g.main.action === st.action);
  if (st.q) groups = groups.filter((g) => g.items.some((x) => JSON.stringify([recName(x), recProject(x)]).includes(st.q)));
  const tables = log ? [...new Set(visible.map((e) => e.table_name))] : [];

  el.innerHTML = `<div class="page-head"><h1>${icon('reset', 24)} יומן פעולות</h1>
      <div class="head-actions"><button class="btn" data-act="au-reload">${icon('reset', 15)} רענון</button></div></div>
    <p class="muted au-lead">כל השינויים שבוצעו במערכת. לחיצה על <b>ביטול</b> מחזירה את המצב לקדמותו – גם הביטול נרשם ביומן ואפשר לבטל אותו.</p>
    <div class="filters au-filters">
      <select data-f="hours">${RANGES.map(([h, l]) => `<option value="${h}" ${st.hours === h ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <select data-f="user"><option value="">כל המשתמשים</option>${users.map((u) => `<option value="${u || '-'}" ${st.user === (u || '-') ? 'selected' : ''}>${esc(userName(u))}</option>`).join('')}</select>
      <select data-f="table"><option value="">כל סוגי הנתונים</option>${tables.map((t) => `<option value="${t}" ${st.table === t ? 'selected' : ''}>${esc(TABLE_PLURAL[t] || t)}</option>`).join('')}</select>
      <select data-f="action"><option value="">כל הפעולות</option>${Object.entries(ACTION).map(([k, v]) => `<option value="${k}" ${st.action === k ? 'selected' : ''}>${v.t}</option>`).join('')}</select>
      <label class="search">${icon('search', 16)}<input type="search" data-f="q" placeholder="חיפוש לפי שם פריט או פרויקט" value="${esc(st.q)}"></label>
      <span class="muted">${log ? `${groups.length} פעולות` : ''}</span>
    </div>
    ${!log ? '<div class="card"><p class="muted">טוען את יומן הפעולות…</p></div>'
      : !groups.length ? '<div class="card"><p class="muted">לא נמצאו פעולות בתקופה שנבחרה.</p></div>'
      : `<div class="au-list">${groups.map((g) => {
        const live = g.items.filter((x) => !x.undone_at);
        const isOpen = st.open.has(g.key) || g.items.length <= 3;
        const shown = isOpen ? g.items : g.items.slice(0, 3);
        return `<section class="card au-group ${live.length ? '' : 'undone'}">
          <div class="au-head">
            <div class="au-when">${whenOf(g.at)}${g.endAt !== g.at ? `<span class="muted"> – ${timeOf(g.endAt)}</span>` : ''}</div>
            <div class="au-sum"><span class="au-user">${icon('users', 14)} ${esc(userName(g.by))}</span> ${summary(g)}</div>
            ${live.length ? `<button class="btn btn-sm au-undo" data-undo-ids="${live.map((x) => x.id).join(',')}">${icon('reset', 14)} ביטול${g.items.length > 1 ? ` (${live.length})` : ''}</button>` : '<span class="pill">בוטל</span>'}
          </div>
          <div class="au-items">${shown.map((x) => itemHtml(x, g.items.length > 1)).join('')}
            ${!isOpen ? `<button class="linkish" data-open="${esc(g.key)}">הצגת כל ${g.items.length} השינויים</button>` : ''}</div>
        </section>`;
      }).join('')}</div>`}`;

  el.querySelectorAll('[data-f]').forEach((f) => {
    const ev = f.dataset.f === 'q' ? 'input' : 'change';
    f.addEventListener(ev, () => {
      const v = f.value;
      if (f.dataset.f === 'hours') { st.hours = Number(v); st.log = null; st.loadedFor = null; } else st[f.dataset.f] = v;
      const pos = f.selectionStart; renderAudit(el);
      if (f.dataset.f === 'q') { const n = el.querySelector('[data-f="q"]'); n.focus(); n.setSelectionRange(pos, pos); }
    });
  });
  el.onclick = async (e) => {
    const o = e.target.closest('[data-open]'); if (o) { st.open.add(o.dataset.open); renderAudit(el); return; }
    if (e.target.closest('[data-act="au-reload"]')) { st.loadedFor = null; st.log = null; renderAudit(el); return; }
    const u = e.target.closest('[data-undo-ids]'); if (u) undo(el, u.dataset.undoIds.split(',').map(Number));
  };
}

async function load(el) {
  st.loading = true;
  const want = st.hours;
  try {
    const since = new Date(Date.now() - want * 3600e3).toISOString();
    const log = await backend.auditLog(since);
    if (want === st.hours) { st.log = log; st.loadedFor = want; }
  } catch (err) { toastErr(err); st.log = []; st.loadedFor = want; }
  st.loading = false;
  if (location.hash.startsWith('#/audit')) renderAudit(el);
}

async function undo(el, ids) {
  const items = st.log.filter((x) => ids.includes(x.id));
  const del = items.filter((x) => x.action === 'INSERT').length;
  const msg = ids.length === 1
    ? `לבטל את הפעולה: ${ACTION[items[0].action].t} – ${TABLE_LABEL[items[0].table_name] || ''} "${recName(items[0]) || ''}"?`
    : `לבטל ${ids.length} שינויים ולהחזיר את המצב לקדמותו?`;
  if (!await confirmBox(msg + (del ? ' פריטים שנוספו יימחקו.' : ''), { okLabel: 'ביטול הפעולה', danger: true })) return;
  try {
    let res = await backend.rpc('undo_audit', { p_ids: ids, p_force: false });
    if (res.conflicts?.length) {
      const go = await confirmBox(`${res.conflicts.length} מהשינויים לא בוטלו כי הפריטים שונו שוב אחרי הפעולה (שינוי מאוחר יותר). לבטל גם אותם? הביטול ידרוס את השינויים המאוחרים.`, { okLabel: 'לבטל בכל זאת' });
      if (go) {
        const r2 = await backend.rpc('undo_audit', { p_ids: res.conflicts.map((c) => c.id), p_force: true });
        res = { done: res.done + r2.done, conflicts: r2.conflicts, skipped: [...(res.skipped || []), ...(r2.skipped || [])] };
      }
    }
    if (res.skipped?.length) {
      const reasons = [...new Set(res.skipped.map((s) => s.reason))];
      modal({ title: 'חלק מהשינויים לא בוטלו', body: `<p>${res.done} שינויים בוטלו. ${res.skipped.length} לא בוטלו:</p><ul>${reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` });
    } else if (res.done) toast(res.done === 1 ? 'הפעולה בוטלה' : `${res.done} שינויים בוטלו`);
    await loadAll();
  } catch (err) { toastErr(err); }
  st.loadedFor = null; st.log = null;
  renderAudit(el);
}
