// מקטעי פרויקט לשימוש חוזר: במסך הפרויקט ובמצב ישיבה
import { requestFor, daysLeft, ACTIVE, pickRequestModal } from './merkava.js';
import { rows, get, insert, update, remove, canEditProject, canEditContacts, canViewMerkava } from '../api.js';
import { esc, fmtMoney, fmtDate, pct, authStatus, authExpiry, isTaskOverdue, isMilestoneOverdue, PROJECT_STATUS, HEALTH, TASK_STATUS, todayISO, APPROVAL } from '../util.js';
import { projLabel, projAuths, projCodes, projMilestones, projTasks, budgetTotals, sortedCategories, sortedContacts, catsOf, teamOf } from '../model.js';
import { icon, inlineInput as ii, opts, mapOpts, formModal, confirmBox, toast, toastErr } from '../ui.js';
import { renderGantt, milestoneItems } from './gantt.js';

// ===== פרטים כלליים =====
export function detailsSection(p) {
  const ed = canEditProject(p);
  const codes = projCodes(p.id);
  return `<div class="details-grid">
    <div class="fld"><label>שם הפרויקט</label>${ii('projects', p, 'name', { editable: ed })}</div>
    <div class="fld"><label>קטגוריות</label><div class="cat-chips">${catsOf(p).map((c) => `<span class="cat-tag" style="--c:${esc(c.color)}">${esc(c.name)}</span>`).join('') || '<span class="muted">ללא קטגוריה</span>'}${ed ? `<button class="icon-btn sm" data-act="edit-cats" title="עריכת קטגוריות">${icon('edit', 14)}</button>` : ''}</div></div>
    <div class="fld"><label>מנהל הפרויקט</label>${ii('projects', p, 'manager_contact_id', { options: opts(sortedContacts()), kind: 'select', editable: ed, emptyLabel: 'ללא מנהל' })}</div>
    <div class="fld"><label>תאריך פתיחה</label>${ii('projects', p, 'open_date', { kind: 'date', editable: ed })}</div>
    <div class="fld"><label>סטטוס</label>${ii('projects', p, 'status', { options: mapOpts(PROJECT_STATUS), kind: 'enum', editable: ed })}</div>
    <div class="fld"><label>מצב (רמזור)</label>${ii('projects', p, 'health', { options: mapOpts(HEALTH), kind: 'enum', editable: ed, cls: 'health-sel h-' + p.health })}</div>
    <div class="fld full"><label>אישורים</label><div class="apv-edit">
      ${[['plenary', 1, 'אישור מליאה'], ['supervisor', 2, 'אישור ממונה']].map(([k, n, label]) => `<div class="apv-item st-${p[k + '_status'] || 'pending'}"><i>${n}</i><b>${label}</b>${ii('projects', p, k + '_status', { kind: 'enum', options: mapOpts(APPROVAL), editable: ed })}${p[k + '_status'] === 'approved' ? `<span class="muted small">תאריך</span>${ii('projects', p, k + '_date', { kind: 'date', editable: ed })}` : ''}</div>`).join('')}
    </div></div>
    <div class="fld full"><label>צוות הפרויקט (מלבד המנהל)</label><div class="team-chips">${teamOf(p).map((c) => `<span class="person-chip ${c.is_core ? 'core' : ''}" title="${esc(c.title || '')}">${esc(c.name)}${c.title ? `<small>${esc(c.title)}</small>` : ''}</span>`).join('') || '<span class="muted">לא הוגדר צוות</span>'}${ed ? `<button class="btn btn-sm" data-act="edit-team">${icon('users', 14)} עריכת צוות</button>` : ''}</div></div>
    <div class="fld full"><label>תיאור</label>${ii('projects', p, 'description', { kind: 'textarea', editable: ed, rows: 2 })}</div>
    <div class="fld full"><label>הערות / סטטוס נוכחי</label>${ii('projects', p, 'notes', { kind: 'textarea', editable: ed, rows: 3, placeholder: 'מה המצב העדכני בפרויקט?' })}</div>
    <div class="fld full"><label>מספרי תב״ר / סעיפים תקציביים</label>
      <div class="codes">
        ${codes.map((c) => `<div class="code-row">${ii('budget_codes', c, 'code', { editable: ed, cls: 'code-in', placeholder: 'מספר' })}${ii('budget_codes', c, 'description', { editable: ed, placeholder: 'תיאור (לא חובה)' })}${c.nhs_status && NHS_STATUS[c.nhs_status] ? `<span class="pill ${NHS_STATUS[c.nhs_status][1]}" title="מצב בהנהלת החשבונות">${NHS_STATUS[c.nhs_status][0]}</span>` : ''}${ed ? `<button class="icon-btn" data-act="del-code" data-id="${c.id}" title="מחיקה">${icon('trash', 16)}</button>` : ''}</div>`).join('') || '<span class="muted">לא הוזן מספר תב״ר</span>'}
        ${ed ? `<button class="btn btn-sm" data-act="add-code">${icon('plus', 14)} הוספת תב״ר</button>` : ''}
      </div>
    </div>
  </div>`;
}

// ===== הרשאות תקציביות =====
export function budgetSection(p, { compact = false } = {}) {
  const ed = canEditProject(p);
  const auths = projAuths(p.id).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const t = budgetTotals(auths);
  const head = `<div class="budget-sum">
      <div><span>מאושר</span><b>${fmtMoney(t.approved)}</b></div>
      <div><span>ממתין לאישור</span><b>${fmtMoney(t.pending)}</b></div>
      <div><span>דווח</span><b>${fmtMoney(t.reported)}</b><small>${pct(t.reported, t.approved)}%</small></div>
      <div><span>התקבל</span><b>${fmtMoney(t.received)}</b><small>${pct(t.received, t.approved)}%</small></div>
    </div>
    <div class="budget-bar"><div class="bb-seg bb-received" style="width:${pct(t.received, t.approved)}%"></div><div class="bb-seg bb-reported" style="width:${Math.max(0, pct(t.reported, t.approved) - pct(t.received, t.approved))}%"></div></div>`;
  if (!auths.length) return head + `<p class="muted">לא הוזנו הרשאות תקציביות.</p>${ed ? `<button class="btn btn-sm" data-act="add-auth">${icon('plus', 14)} הוספת הרשאה</button>` : ''}${canViewMerkava() && rows('merkava_requests').length ? ` <button class="btn btn-sm" data-act="mk-pick-new">${icon('search', 14)} קישור בקשה ממרכב״ה</button>` : ''}`;
  return head + `<div class="tbl-wrap"><table class="tbl tbl-edit auth-tbl">
    <thead><tr><th>${compact ? 'מקור ההרשאה' : 'מקור ההרשאה ותיאור'}</th>${compact ? '' : '<th class="shrink">מס׳ בקשה במרכב״ה</th>'}<th class="shrink c">אושר</th><th class="shrink n">סכום</th><th class="shrink n">דווח</th><th class="shrink n">התקבל</th><th class="shrink">תוקף ומצב</th>${ed && !compact ? '<th class="shrink"></th>' : ''}</tr></thead>
    <tbody>${auths.map((a) => {
      const st = authStatus(a), x = authExpiry(a);
      return `<tr>
        <td class="src-cell">${ii('authorizations', a, 'source', { editable: ed, cls: 'src-in' })}${compact ? '' : ii('authorizations', a, 'description', { editable: ed, cls: 'desc-in', placeholder: 'תיאור' })}</td>
        ${compact ? '' : `<td class="mk-cell shrink"><div class="mk-num">${ii('authorizations', a, 'merkava_number', { editable: ed && canViewMerkava(), cls: 'ltr code-in', placeholder: '—' })}${canViewMerkava() && rows('merkava_requests').length ? `<button class="btn btn-xs mk-pick" data-act="mk-pick" data-id="${a.id}" title="${a.merkava_number ? 'החלפת הבקשה המקושרת' : 'בחירה מתוך בקשות מרכב״ה'}">${icon('search', 12)}${a.merkava_number ? '' : ' בחירה'}</button>` : ''}</div>${mkBadge(a)}</td>`}
        <td class="c shrink">${ii('authorizations', a, 'is_approved', { kind: 'bool', editable: ed })}</td>
        <td class="n shrink">${ii('authorizations', a, 'amount', { kind: 'money', editable: ed })}</td>
        <td class="n shrink">${ii('authorizations', a, 'amount_reported', { kind: 'money', editable: ed })}</td>
        <td class="n shrink">${ii('authorizations', a, 'amount_received', { kind: 'money', editable: ed })}</td>
        <td class="exp-cell shrink">${ii('authorizations', a, 'expiry_date', { kind: 'date', editable: ed })}${x ? `<div class="exp exp-${x.level}">${esc(x.label)}</div>` : ''}<span class="pill ${st.cls}">${esc(st.label)}</span></td>
        ${ed && !compact ? `<td class="shrink"><button class="icon-btn" data-act="del-auth" data-id="${a.id}" title="מחיקה">${icon('trash', 16)}</button></td>` : ''}
      </tr>`;
    }).join('')}</tbody></table></div>
    ${ed ? `<button class="btn btn-sm" data-act="add-auth">${icon('plus', 14)} הוספת הרשאה</button>` : ''}${canViewMerkava() && rows('merkava_requests').length ? ` <button class="btn btn-sm" data-act="mk-pick-new">${icon('search', 14)} קישור בקשה ממרכב״ה</button>` : ''}`;
}

// מצב הבקשה במרכב"ה, כשההרשאה מקושרת למספר בקשה
function mkBadge(a) {
  if (!canViewMerkava()) return '';
  const r = requestFor(a.merkava_number);
  if (!r) return a.merkava_number ? '' : '';
  const d = daysLeft(r.expiry);
  const warn = d !== null && d <= 90 && Number(r.approved) > Number(r.paid);
  const tip = `מצב במרכב״ה: ${r.status || ''}${r.expiry ? ` · תוקף במרכב״ה ${fmtDate(r.expiry)}` : ''} – לחיצה פותחת את הבקשה`;
  return `<div class="mk-badge"><a href="#/merkava/${encodeURIComponent(r.req_no)}" title="${esc(tip)}" class="pill ${d !== null && d < 0 ? 'st-red' : warn ? 'st-amber' : ACTIVE.includes(r.status) ? 'st-green' : 'st-amber'}">${esc(r.status || '')}</a></div>`;
}

// ===== ביצוע לפי הנהלת חשבונות (לפי תב"ר) =====
export const NHS_STATUS = { surplus: ['בעודף', 'st-green'], deficit: ['בגרעון', 'st-red'], zero: ['ביתרה אפס', 'st-gray'], closed: ['סגור', 'st-dark'], missing: ['לא בדוח', 'st-amber'] };
export function nhsSection(p, { compact = false } = {}) {
  const codes = projCodes(p.id).filter((c) => c.nhs_status);
  if (!codes.length) return '';
  const synced = codes.map((c) => c.nhs_synced_at).filter(Boolean).sort().pop();
  const rows = codes.filter((c) => c.nhs_status !== 'missing');
  const sum = (k) => rows.reduce((a, c) => a + Number(c[k] || 0), 0);
  const missing = codes.filter((c) => c.nhs_status === 'missing');
  return `<div class="nhs">
    <h3>ביצוע לפי הנהלת החשבונות <span class="muted small">(דוח מ-${fmtDate(synced)})</span></h3>
    ${rows.length ? `<div class="tbl-wrap"><table class="tbl nhs-tbl">
      <thead><tr><th class="shrink">תב״ר</th>${compact ? '' : '<th>שם בהנה״ח</th>'}<th class="shrink">מצב</th><th class="shrink n">תקציב</th><th class="shrink n">הכנסות בפועל</th><th class="shrink n">הוצאות בפועל</th>${compact ? '' : '<th class="shrink n">שריון</th>'}<th class="shrink n">יתרה</th></tr></thead>
      <tbody>${rows.map((c) => {
        const [lbl, cls] = NHS_STATUS[c.nhs_status] || ['', ''];
        const lines = Array.isArray(c.income_lines) ? c.income_lines : [];
        return `<tr>
          <td class="shrink"><b class="ltr-inline">${esc(c.code)}</b></td>
          ${compact ? '' : `<td>${esc(c.nhs_name || '')}${lines.length > 1 ? `<ul class="nhs-lines">${lines.map((l) => `<li><span class="nl-n">${esc(l.name)}</span><span class="nl-a">${fmtMoney(l.actual)} מתוך ${fmtMoney(l.budget)}</span></li>`).join('')}</ul>` : ''}</td>`}
          <td class="shrink"><span class="pill ${cls}">${lbl}</span></td>
          <td class="n shrink">${fmtMoney(c.income_budget)}</td>
          <td class="n shrink">${fmtMoney(c.income_actual)}<small class="muted pct">${pct(c.income_actual, c.income_budget)}%</small></td>
          <td class="n shrink">${fmtMoney(c.expense_actual)}</td>
          ${compact ? '' : `<td class="n shrink">${fmtMoney(c.reserved)}</td>`}
          <td class="n shrink ${Number(c.balance) < 0 ? 'neg' : ''}">${fmtMoney(c.balance)}</td>
        </tr>`;
      }).join('')}</tbody>
      ${rows.length > 1 ? `<tfoot><tr><td>סה״כ</td>${compact ? '' : '<td></td>'}<td></td><td class="n shrink">${fmtMoney(sum('income_budget'))}</td><td class="n shrink">${fmtMoney(sum('income_actual'))}</td><td class="n shrink">${fmtMoney(sum('expense_actual'))}</td>${compact ? '' : `<td class="n shrink">${fmtMoney(sum('reserved'))}</td>`}<td class="n shrink ${sum('balance') < 0 ? 'neg' : ''}">${fmtMoney(sum('balance'))}</td></tr></tfoot>` : ''}
    </table></div>` : ''}
    ${missing.length ? `<p class="muted small">${icon('alert', 14)} תב״ר ${missing.map((c) => esc(c.code)).join(', ')} לא מופיע בדוח הנהלת החשבונות.</p>` : ''}
  </div>`;
}

// ===== אבני דרך וגאנט =====
export function milestonesSection(p, { showTable = true, compact = false } = {}) {
  const ed = canEditProject(p);
  const ms = projMilestones(p.id);
  const gantt = renderGantt(milestoneItems(ms), { compact });
  if (!showTable) return gantt;
  const tasks = projTasks(p.id);
  return gantt + (ms.length ? `<div class="tbl-wrap"><table class="tbl tbl-edit">
    <thead><tr><th>אבן דרך</th><th>התחלה</th><th>יעד להשלמה</th><th>התקדמות %</th><th>משימות פתוחות</th>${ed ? '<th></th>' : ''}</tr></thead>
    <tbody>${ms.map((m) => `<tr class="${isMilestoneOverdue(m) ? 'row-late' : ''}">
      <td>${ii('milestones', m, 'name', { editable: ed })}</td>
      <td>${ii('milestones', m, 'start_date', { kind: 'date', editable: ed })}</td>
      <td>${ii('milestones', m, 'due_date', { kind: 'date', editable: ed })}</td>
      <td class="prog-cell">${ii('milestones', m, 'progress', { kind: 'progress', editable: ed, cls: 'num-sm' })}<div class="mini-prog"><i style="width:${m.progress}%"></i></div></td>
      <td class="c">${tasks.filter((t) => t.milestone_id === m.id && t.status !== 'done').length}</td>
      ${ed ? `<td class="nowrap"><button class="icon-btn" data-act="ms-up" data-id="${m.id}" title="הזזה למעלה">${icon('up', 16)}</button><button class="icon-btn" data-act="del-ms" data-id="${m.id}" title="מחיקה">${icon('trash', 16)}</button></td>` : ''}
    </tr>`).join('')}</tbody></table></div>` : '') +
    (ed ? `<button class="btn btn-sm" data-act="add-ms">${icon('plus', 14)} הוספת אבן דרך</button>` : '');
}

// ===== משימות =====
export function tasksSection(p, { openOnly = false, hideMilestone = false } = {}) {
  const ed = canEditProject(p);
  const ms = projMilestones(p.id);
  let tasks = projTasks(p.id);
  if (openOnly) tasks = tasks.filter((t) => t.status !== 'done');
  const groups = [...ms.map((m) => ({ m, items: tasks.filter((t) => t.milestone_id === m.id) })),
    { m: null, items: tasks.filter((t) => !t.milestone_id || !ms.some((m) => m.id === t.milestone_id)) }].filter((g) => g.items.length);
  const contactsOpts = opts(sortedContacts());
  const msOpts = opts(ms);
  const cols = (ed ? 6 : 5) - (hideMilestone ? 1 : 0);
  const body = groups.map((g) => `<tr class="grp-row"><td colspan="${cols}">${esc(g.m ? g.m.name : 'ללא אבן דרך')}</td></tr>` +
    g.items.sort((a, b) => (a.status === 'done') - (b.status === 'done') || String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')))
      .map((t) => `<tr class="${t.status === 'done' ? 'row-done' : isTaskOverdue(t) ? 'row-late' : ''}">
        <td>${ii('tasks', t, 'title', { editable: ed })}</td>
        <td>${ii('tasks', t, 'responsible_contact_id', { options: contactsOpts, kind: 'select', editable: ed, emptyLabel: 'ללא אחראי' })}</td>
        <td>${ii('tasks', t, 'due_date', { kind: 'date', editable: ed })}</td>
        <td>${ii('tasks', t, 'status', { options: mapOpts(TASK_STATUS), kind: 'enum', editable: ed, cls: 'st-sel st-' + t.status })}</td>
        ${hideMilestone ? '' : `<td>${ii('tasks', t, 'milestone_id', { options: msOpts, kind: 'select', editable: ed, emptyLabel: 'ללא אבן דרך' })}</td>`}
        ${ed ? `<td><button class="icon-btn" data-act="del-task" data-id="${t.id}" title="מחיקה">${icon('trash', 16)}</button></td>` : ''}
      </tr>`).join('')).join('');
  return `${tasks.length ? `<div class="tbl-wrap"><table class="tbl tbl-edit tasks-tbl">
    <thead><tr><th>משימה</th><th>אחראי</th><th>יעד</th><th>סטטוס</th>${hideMilestone ? '' : '<th>אבן דרך</th>'}${ed ? '<th></th>' : ''}</tr></thead>
    <tbody>${body}</tbody></table></div>` : `<p class="muted">${openOnly ? 'אין משימות פתוחות.' : 'אין משימות.'}</p>`}
    ${ed ? `<button class="btn btn-sm" data-act="add-task">${icon('plus', 14)} הוספת משימה</button>` : ''}`;
}

// ===== טיפול בפעולות =====
export async function handleSectionAction(e, p) {
  const b = e.target.closest('[data-act]');
  if (!b) return false;
  const id = b.dataset.id;
  try {
    switch (b.dataset.act) {
      case 'edit-cats': catsForm(p); return true;
      case 'edit-team': teamForm(p); return true;
      case 'add-code': await insert('budget_codes', { project_id: p.id, code: '' }); return true;
      case 'del-code': if (await confirmBox('למחוק את מספר התב״ר?')) await remove('budget_codes', id); return true;
      case 'add-auth': authForm(p); return true;
      case 'mk-pick': pickRequestModal(p, get('authorizations', id)); return true;
      case 'mk-pick-new': pickRequestModal(p, null); return true;
      case 'del-auth': if (await confirmBox('למחוק את ההרשאה התקציבית?')) await remove('authorizations', id); return true;
      case 'add-ms': msForm(p); return true;
      case 'del-ms': if (await confirmBox('למחוק את אבן הדרך? המשימות שלה יישארו ללא אבן דרך.')) await remove('milestones', id); return true;
      case 'ms-up': await moveMilestone(p, id); return true;
      case 'add-task': taskForm(p); return true;
      case 'del-task': if (await confirmBox('למחוק את המשימה?')) await remove('tasks', id); return true;
    }
  } catch (err) { toastErr(err); return true; }
  return false;
}

async function moveMilestone(p, id) {
  const ms = projMilestones(p.id);
  const i = ms.findIndex((m) => m.id === id);
  if (i <= 0) return;
  // נרמול הסדר והחלפה
  const order = ms.map((m) => m.id);
  [order[i - 1], order[i]] = [order[i], order[i - 1]];
  for (let k = 0; k < order.length; k++) {
    const m = get('milestones', order[k]);
    if (m.sort_order !== k) await update('milestones', m.id, { sort_order: k });
  }
}

function teamForm(p) {
  const people = sortedContacts().filter((c) => c.id !== p.manager_contact_id);
  formModal({
    title: 'צוות הפרויקט', wide: true,
    fields: [
      { name: 'team_ids', label: 'אנשי הצוות הרלוונטיים לפרויקט', type: 'multiselect', options: people.map((c) => ({ value: c.id, label: c.name + (c.title ? ` – ${c.title}` : '') + (c.is_core ? ' ★' : '') })), value: p.team_ids || [], help: '★ = צוות קבוע, משתתף בכל הישיבות ממילא. ' + 'לא ברשימה? רק מנהל המערכת מוסיף אנשי קשר (הגדרות ← אנשי קשר ואחראים)' },
    ],
    onSubmit: async (v) => {
      await update('projects', p.id, { team_ids: [...v.team_ids] });
      toast('הצוות עודכן');
    },
  });
}

function catsForm(p) {
  formModal({
    title: 'קטגוריות הפרויקט',
    fields: [{ name: 'category_ids', label: 'אפשר לבחור יותר מקטגוריה אחת', type: 'multiselect', options: opts(sortedCategories()), value: p.category_ids || [] }],
    onSubmit: async (v) => { await update('projects', p.id, { category_ids: v.category_ids }); toast('הקטגוריות עודכנו'); },
  });
}

function authForm(p) {
  formModal({
    title: 'הרשאה תקציבית חדשה', wide: true,
    fields: [
      { name: 'source', label: 'מקור ההרשאה (משרד ממשלתי / גורם מממן)', required: true, full: true },
      { name: 'description', label: 'תיאור', full: true },
      { name: 'merkava_number', label: 'מס׳ בקשה במרכב״ה', dir: 'ltr' },
      { name: 'amount', label: 'סכום ההרשאה', type: 'money', required: true },
      { name: 'expiry_date', label: 'תאריך תוקף', type: 'date' },
      { name: 'is_approved', label: 'ההרשאה אושרה', type: 'checkbox' },
      { name: 'amount_reported', label: 'סכום שדווח', type: 'money', value: 0 },
      { name: 'amount_received', label: 'סכום שהתקבל', type: 'money', value: 0 },
    ],
    onSubmit: async (v) => { await insert('authorizations', { ...v, project_id: p.id }); toast('ההרשאה נוספה'); },
  });
}

function msForm(p) {
  const ms = projMilestones(p.id);
  formModal({
    title: 'אבן דרך חדשה',
    fields: [
      { name: 'name', label: 'שם אבן הדרך', required: true, full: true },
      { name: 'start_date', label: 'תאריך התחלה', type: 'date' },
      { name: 'due_date', label: 'יעד להשלמה', type: 'date', required: true },
      { name: 'progress', label: 'התקדמות (%)', type: 'number', value: 0 },
    ],
    onSubmit: async (v) => {
      if (v.start_date && v.due_date && v.start_date > v.due_date) throw new Error('תאריך ההתחלה אחרי תאריך היעד');
      await insert('milestones', { ...v, progress: Math.max(0, Math.min(100, Math.round(v.progress || 0))), project_id: p.id, sort_order: ms.length });
      toast('אבן הדרך נוספה');
    },
  });
}

export function taskForm(p, defaults = {}) {
  formModal({
    title: 'משימה חדשה' + (p ? ` – ${p.name}` : ''), wide: true,
    fields: [
      ...(p ? [] : [{ name: 'project_id', label: 'פרויקט', type: 'select', required: true, search: true, options: rows('projects').filter((x) => canEditProject(x)).sort((a, b) => a.name.localeCompare(b.name, 'he')).map((x) => ({ value: x.id, label: projLabel(x) })) }]),
      { name: 'title', label: 'המשימה', required: true, full: true },
      { name: 'responsible_contact_id', label: 'גורם אחראי', type: 'select', options: opts(sortedContacts()), value: defaults.responsible_contact_id, help: 'לא ברשימה? רק מנהל המערכת מוסיף אנשי קשר (הגדרות ← אנשי קשר ואחראים)' },
      { name: 'due_date', label: 'תאריך יעד', type: 'date' },
      ...(p ? [{ name: 'milestone_id', label: 'אבן דרך', type: 'select', options: opts(projMilestones(p.id)), emptyLabel: 'ללא אבן דרך' }] : []),
      { name: 'notes', label: 'הערות', type: 'textarea', full: true, rows: 2 },
    ],
    onSubmit: async (v) => {
      const resp = v.responsible_contact_id;
      await insert('tasks', {
        project_id: p ? p.id : v.project_id, title: v.title, responsible_contact_id: resp,
        due_date: v.due_date, milestone_id: v.milestone_id || null, notes: v.notes || null, status: 'open',
      });
      toast('המשימה נוספה');
    },
  });
}

export const todayStr = todayISO;
