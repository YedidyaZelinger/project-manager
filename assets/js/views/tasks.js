// כל המשימות בארגון, מקובצות לפי אחראי או לפי פרויקט
import { rows, get, store, canEditProject } from '../api.js';
import { esc, isTaskOverdue, TASK_STATUS } from '../util.js';
import { contactName, sortedContacts, sortedProjects, projLabel } from '../model.js';
import { icon, inlineInput as ii, opts, mapOpts, emptyState } from '../ui.js';
import { taskForm } from './sections.js';

const f = { group: 'resp', resp: '', proj: '', status: 'open', q: '' };

export function renderTasks(el) {
  // ברירת מחדל: המשימות שלי, אם המשתמש מקושר לאיש קשר
  const q = f.q.trim().toLowerCase();
  const list = rows('tasks').filter((t) => {
    if (f.status === 'open' && t.status === 'done') return false;
    if (f.status === 'late' && !isTaskOverdue(t)) return false;
    if (['in_progress', 'done'].includes(f.status) && t.status !== f.status) return false;
    if (f.resp && (f.resp === 'none' ? t.responsible_contact_id : t.responsible_contact_id !== f.resp)) return false;
    if (f.proj && t.project_id !== f.proj) return false;
    if (q && !`${t.title} ${t.notes || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const keyOf = (t) => (f.group === 'resp' ? t.responsible_contact_id || '' : t.project_id);
  const nameOf = (k) => (f.group === 'resp' ? (k ? contactName(k) || 'לא ידוע' : 'ללא אחראי') : get('projects', k)?.name || '');
  const groups = new Map();
  for (const t of list) { const k = keyOf(t); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
  const sorted = [...groups.entries()].sort((a, b) => (a[0] ? 0 : 1) - (b[0] ? 0 : 1) || nameOf(a[0]).localeCompare(nameOf(b[0]), 'he'));
  const myContact = rows('contacts').find((c) => c.user_id === store.userId);
  const contactsOpts = opts(sortedContacts());

  el.innerHTML = `
  <div class="page-head"><h1>משימות</h1>
    <div class="head-actions">
      ${rows('projects').some((p) => canEditProject(p)) ? `<button class="btn btn-primary" data-act="new">${icon('plus')} משימה חדשה</button>` : ''}
      ${myContact ? `<button class="btn" data-act="mine">המשימות שלי</button>` : ''}
    </div>
  </div>
  <div class="filters">
    <label class="search">${icon('search', 16)}<input type="search" id="tq" placeholder="חיפוש משימה" value="${esc(f.q)}"></label>
    <select id="tgroup"><option value="resp" ${f.group === 'resp' ? 'selected' : ''}>קיבוץ לפי אחראי</option><option value="proj" ${f.group === 'proj' ? 'selected' : ''}>קיבוץ לפי פרויקט</option></select>
    <select id="tstatus">
      <option value="open" ${f.status === 'open' ? 'selected' : ''}>משימות פתוחות</option>
      <option value="late" ${f.status === 'late' ? 'selected' : ''}>באיחור</option>
      <option value="in_progress" ${f.status === 'in_progress' ? 'selected' : ''}>בביצוע</option>
      <option value="done" ${f.status === 'done' ? 'selected' : ''}>בוצעו</option>
      <option value="all" ${f.status === 'all' ? 'selected' : ''}>הכול</option>
    </select>
    <select id="tresp"><option value="">כל האחראים</option>${sortedContacts().map((c) => `<option value="${c.id}" ${f.resp === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="none" ${f.resp === 'none' ? 'selected' : ''}>ללא אחראי</option></select>
    <select id="tproj" data-projsel><option value="">כל הפרויקטים</option>${sortedProjects().map((p) => `<option value="${p.id}" ${f.proj === p.id ? 'selected' : ''}>${esc(projLabel(p))}</option>`).join('')}</select>
    <span class="muted">${list.length} משימות</span>
  </div>
  ${sorted.length ? sorted.map(([k, items]) => `
    <div class="card task-group">
      <h2>${esc(nameOf(k))} <span class="muted">(${items.length})</span></h2>
      <div class="tbl-wrap"><table class="tbl tbl-edit tasks-tbl"><thead><tr><th>משימה</th><th>${f.group === 'resp' ? 'פרויקט' : 'אחראי'}</th><th>יעד</th><th>סטטוס</th></tr></thead><tbody>
      ${items.sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'))).map((t) => {
        const p = get('projects', t.project_id);
        const ed = canEditProject(p);
        return `<tr class="${t.status === 'done' ? 'row-done' : isTaskOverdue(t) ? 'row-late' : ''}">
          <td>${ii('tasks', t, 'title', { editable: ed })}</td>
          <td>${f.group === 'resp' ? `<a href="#/project/${t.project_id}/tasks">${esc(p?.name || '')}</a>` : ii('tasks', t, 'responsible_contact_id', { options: contactsOpts, kind: 'select', editable: ed, emptyLabel: 'ללא אחראי' })}</td>
          <td>${ii('tasks', t, 'due_date', { kind: 'date', editable: ed })}</td>
          <td>${ii('tasks', t, 'status', { options: mapOpts(TASK_STATUS), kind: 'enum', editable: ed, cls: 'st-sel st-' + t.status })}</td>
        </tr>`;
      }).join('')}
      </tbody></table></div>
    </div>`).join('') : emptyState('אין משימות שמתאימות לסינון.')}`;

  const qi = el.querySelector('#tq');
  qi.oninput = () => { f.q = qi.value; const pos = qi.selectionStart; renderTasks(el); const n = el.querySelector('#tq'); n.focus(); n.setSelectionRange(pos, pos); };
  for (const [sel, key] of [['#tgroup', 'group'], ['#tstatus', 'status'], ['#tresp', 'resp'], ['#tproj', 'proj']]) {
    el.querySelector(sel).onchange = (e) => { f[key] = e.target.value; renderTasks(el); };
  }
  el.onclick = (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'new') taskForm(null, { responsible_contact_id: f.resp && f.resp !== 'none' ? f.resp : '' });
    if (a.dataset.act === 'mine') { f.resp = myContact.id; f.group = 'proj'; renderTasks(el); }
  };
}
