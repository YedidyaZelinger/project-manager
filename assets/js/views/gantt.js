// תרשים גאנט: ציר זמן מימין לשמאל
import { esc, toDate, todayISO, fmtDate, num } from '../util.js';

const MONTHS = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];

// items: [{label, start, end, progress, sub}]
export function renderGantt(items, { compact = false } = {}) {
  const dated = items.filter((i) => i.start || i.end);
  if (!dated.length) return '<div class="empty">אין עדיין אבני דרך עם תאריכים. הוסיפו אבני דרך עם תאריך התחלה וסיום כדי לראות את הגאנט.</div>';
  const today = toDate(todayISO());
  let min = Infinity, max = -Infinity;
  for (const i of dated) {
    const s = toDate(i.start || i.end), e = toDate(i.end || i.start);
    min = Math.min(min, s); max = Math.max(max, e);
  }
  min = Math.min(min, today); max = Math.max(max, today);
  // ריפוד לתחילת חודש / סוף חודש
  const minD = new Date(min); minD.setDate(1);
  const maxD = new Date(max); maxD.setMonth(maxD.getMonth() + 1, 0);
  const span = (maxD - minD) / 86400000 + 1;
  const pos = (d) => ((d - minD) / 86400000 / span) * 100;

  // כותרת חודשים
  const months = [];
  const cur = new Date(minD);
  while (cur <= maxD) {
    const start = new Date(cur);
    const end = new Date(cur.getFullYear(), cur.getMonth() + 1, 0);
    const w = ((Math.min(end, maxD) - start) / 86400000 + 1) / span * 100;
    months.push({ label: MONTHS[start.getMonth()] + (start.getMonth() === 0 || months.length === 0 ? ' ' + String(start.getFullYear()).slice(2) : ''), right: pos(start), w });
    cur.setMonth(cur.getMonth() + 1, 1);
  }
  const showLabels = months.length <= 24;
  const todayPos = pos(today);

  const rowsHtml = items.map((i) => {
    if (!i.start && !i.end) {
      return `<div class="g-row"><div class="g-label">${esc(i.label)}${i.sub ? `<small>${esc(i.sub)}</small>` : ''}</div><div class="g-track"><span class="g-nodate">ללא תאריכים</span></div></div>`;
    }
    const s = toDate(i.start || i.end), e = toDate(i.end || i.start);
    const progress = Math.max(0, Math.min(100, num(i.progress)));
    const done = progress >= 100;
    const overdue = !done && e < today;
    const isPoint = !i.start || i.start === i.end;
    const r = pos(s), w = Math.max(((e - s) / 86400000 + 1) / span * 100, 0.6);
    const cls = done ? 'done' : overdue ? 'late' : '';
    const tip = `${i.label}: ${i.start ? fmtDate(i.start) + ' – ' : ''}${fmtDate(i.end || i.start)} · ${progress}%`;
    const bar = isPoint
      ? `<div class="g-diamond ${cls}" style="right:calc(${pos(e)}% - 7px)" title="${esc(tip)}"></div>`
      : `<div class="g-bar ${cls}" style="right:${r}%;width:${w}%" title="${esc(tip)}"><div class="g-fill" style="width:${progress}%"></div>${!compact && w > 8 ? `<span>${progress}%</span>` : ''}</div>`;
    return `<div class="g-row"><div class="g-label" title="${esc(i.label)}">${esc(i.label)}${i.sub ? `<small>${esc(i.sub)}</small>` : ''}</div><div class="g-track">${bar}</div></div>`;
  }).join('');

  return `<div class="gantt ${compact ? 'compact' : ''}">
    <div class="g-row g-head"><div class="g-label"></div><div class="g-track">${months.map((m) => `<div class="g-month" style="right:${m.right}%;width:${m.w}%">${showLabels ? esc(m.label) : ''}</div>`).join('')}</div></div>
    <div class="g-body">${rowsHtml}<div class="g-today-wrap"><div class="g-today" style="right:${todayPos}%" title="היום"></div></div></div>
    <div class="g-legend"><span><i class="lg-bar"></i>בתהליך</span><span><i class="lg-bar done"></i>הושלם</span><span><i class="lg-bar late"></i>באיחור</span><span><i class="lg-today"></i>היום</span></div>
  </div>`;
}

export const milestoneItems = (ms) => [...ms]
  .sort((a, b) => (a.sort_order - b.sort_order) || String(a.start_date || a.due_date || '').localeCompare(String(b.start_date || b.due_date || '')))
  .map((m) => ({ label: m.name, start: m.start_date, end: m.due_date, progress: m.progress }));
