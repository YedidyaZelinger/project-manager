// חישובים על הנתונים
import { rows, get } from './api.js';
import { num, isTaskOverdue, isMilestoneOverdue, authExpiry, byName } from './util.js';

export const projAuths = (pid) => rows('authorizations').filter((a) => a.project_id === pid);
export const projCodes = (pid) => rows('budget_codes').filter((a) => a.project_id === pid);
export const projMilestones = (pid) => rows('milestones').filter((m) => m.project_id === pid)
  .sort((a, b) => (a.sort_order - b.sort_order) || String(a.due_date || '').localeCompare(String(b.due_date || '')));
export const projTasks = (pid) => rows('tasks').filter((t) => t.project_id === pid);

export function budgetTotals(auths) {
  const t = { approved: 0, pending: 0, reported: 0, received: 0, count: auths.length };
  for (const a of auths) {
    if (a.is_approved) { t.approved += num(a.amount); t.reported += num(a.amount_reported); t.received += num(a.amount_received); }
    else t.pending += num(a.amount);
  }
  return t;
}

export function projectSummary(p) {
  const auths = projAuths(p.id);
  const ms = projMilestones(p.id);
  const tasks = projTasks(p.id);
  const open = tasks.filter((t) => t.status !== 'done');
  const progress = ms.length ? Math.round(ms.reduce((s, m) => s + num(m.progress), 0) / ms.length) : null;
  const nextMs = ms.filter((m) => num(m.progress) < 100 && m.due_date).sort((a, b) => a.due_date.localeCompare(b.due_date))[0] || null;
  return {
    budget: budgetTotals(auths),
    progress,
    milestones: ms.length,
    lateMilestones: ms.filter(isMilestoneOverdue).length,
    openTasks: open.length,
    lateTasks: open.filter(isTaskOverdue).length,
    expiring: auths.filter((a) => authExpiry(a)).length,
    nextMs,
  };
}

export const contactName = (id) => get('contacts', id)?.name || '';
// פרויקט יכול להשתייך לכמה קטגוריות
export const catsOf = (p) => (p.category_ids || []).map((id) => get('categories', id)).filter(Boolean)
  .sort((a, b) => (a.sort_order - b.sort_order) || String(a.name).localeCompare(String(b.name), 'he'));
export const hasCat = (p, id) => (p.category_ids || []).includes(id);
export const catNames = (p) => catsOf(p).map((c) => c.name).join(', ');

// צוות הפרויקט (מלבד המנהל) ואנשי הקשר הרלוונטיים לישיבה (מנהל + צוות, ללא הצוות הקבוע)
export const teamOf = (p) => (p.team_ids || []).map((id) => get('contacts', id)).filter(Boolean)
  .sort((a, b) => (b.is_core - a.is_core) || String(a.name).localeCompare(String(b.name), 'he'));
export function projectPeople(p) {
  const ids = [p.manager_contact_id, ...(p.team_ids || [])].filter(Boolean);
  return [...new Set(ids)].filter((id) => { const c = get('contacts', id); return c && !c.is_core; });
}
export const coreContacts = () => rows('contacts').filter((c) => c.is_core).sort((a, b) => String(a.name).localeCompare(String(b.name), 'he'));
export const sortedContacts = () => [...rows('contacts')].sort(byName);
export const sortedCategories = () => [...rows('categories')].sort((a, b) => (a.sort_order - b.sort_order) || byName(a, b));
export const sortedProjects = () => [...rows('projects')].sort(byName);
// תווית פרויקט לרשימות בחירה: מספרי התב"ר לפני השם (עד שניים, ואז +N)
export function projLabel(p) {
  if (!p) return '';
  const codes = rows('budget_codes').filter((c) => c.project_id === p.id && c.code).map((c) => String(c.code).trim())
    .sort((a, b) => a.localeCompare(b, 'he', { numeric: true }));
  if (!codes.length) return p.name;
  return `${codes.slice(0, 2).join(', ')}${codes.length > 2 ? ` +${codes.length - 2}` : ''} · ${p.name}`;
}

// משימות פתוחות מקובצות לפי אחראי
export function openTasksByResponsible(filterProjectIds = null) {
  const groups = new Map();
  for (const t of rows('tasks')) {
    if (t.status === 'done') continue;
    if (filterProjectIds && !filterProjectIds.includes(t.project_id)) continue;
    const key = t.responsible_contact_id || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  for (const arr of groups.values()) arr.sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')));
  return [...groups.entries()]
    .map(([cid, tasks]) => ({ contactId: cid || null, name: cid ? contactName(cid) || 'לא ידוע' : 'ללא אחראי', tasks }))
    .sort((a, b) => (a.contactId ? 0 : 1) - (b.contactId ? 0 : 1) || a.name.localeCompare(b.name, 'he'));
}
