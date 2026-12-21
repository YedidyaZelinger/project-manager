// פונקציות עזר כלליות

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

// בידוד כיווניות (RLI…PDI) כדי שתמיד יוצג "1,250,000 ש״ח" נכון גם בתוך תא שמוגדר משמאל לימין
export const fmtMoney = (v) => '\u2067\u2066' + Math.round(num(v)).toLocaleString('en-US') + '\u2069\u00a0ש״ח\u2069';
// סכום עם פסיקים (בלי סימן מטבע) – לשדות עריכה
export const fmtAmount = (v) => { if (v === null || v === undefined || v === '') return ''; const n = num(v); return n.toLocaleString('en-US', Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
export const parseAmount = (s) => { const x = Number(String(s ?? '').replace(/[^\d.-]/g, '')); return isNaN(x) ? 0 : x; };

export const fmtMoneyShort = (v) => {
  const n = num(v);
  if (Math.abs(n) >= 1e6) return '\u2067\u2066' + (n / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1 }) + '\u2069 מ׳ ש״ח\u2069';
  if (Math.abs(n) >= 1e3) return '\u2067\u2066' + Math.round(n / 1e3).toLocaleString('en-US') + '\u2069 א׳ ש״ח\u2069';
  return fmtMoney(n);
};

export const pct = (part, whole) => (num(whole) > 0 ? Math.round((num(part) / num(whole)) * 100) : 0);

export const toDate = (s) => (s ? new Date(s + (String(s).length === 10 ? 'T00:00:00' : '')) : null);

export const fmtDate = (s) => {
  const d = toDate(s);
  return d ? d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
};

export const fmtTime = (t) => (t ? String(t).slice(0, 5) : '');

export const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export const daysFromToday = (s) => {
  const d = toDate(s);
  if (!d) return null;
  const t = toDate(todayISO());
  return Math.round((d - t) / 86400000);
};

export const ROLE_LABELS = { admin: 'מנהל מערכת', editor: 'עורך', pm: 'מנהל פרויקט', viewer: 'צופה' };
export const ROLE_HELP = {
  admin: 'עריכת הכול, כולל ניהול משתמשים וישיבות',
  editor: 'עריכת כל הפרויקטים והקטגוריות. מסך ישיבות – רק בסימון "ישיבות"',
  pm: 'רואה ועורך רק פרויקטים שהוא מנהל או חבר בצוות שלהם, בלי מסך ישיבות',
  viewer: 'צפייה בלבד, בלי מסך ישיבות',
};

export const PROJECT_STATUS = {
  planning: 'בתכנון', active: 'פעיל', on_hold: 'מוקפא', done: 'הושלם', cancelled: 'בוטל',
};
export const HEALTH = { green: 'תקין', yellow: 'דורש תשומת לב', red: 'בסיכון' };
export const TASK_STATUS = { open: 'פתוחה', in_progress: 'בביצוע', done: 'בוצעה' };

// סטטוס הרשאה תקציבית מחושב מהסכומים
export function authStatus(a) {
  const amount = num(a.amount), rep = num(a.amount_reported), rec = num(a.amount_received);
  if (!a.is_approved) return { key: 'pending', label: 'טרם אושר', cls: 'st-gray' };
  if (amount > 0 && rec >= amount) return { key: 'received', label: 'אושר והתקבל הכסף', cls: 'st-green' };
  if (rec > 0) return { key: 'received_partial', label: `התקבל חלקית (${pct(rec, amount)}%)`, cls: 'st-teal' };
  if (amount > 0 && rep >= amount) return { key: 'reported', label: 'אושר ודווח', cls: 'st-blue' };
  if (rep > 0) return { key: 'reported_partial', label: `אושר ודווח חלקית (${pct(rep, amount)}%)`, cls: 'st-yellow' };
  return { key: 'approved', label: 'אושר וטרם דווח', cls: 'st-orange' };
}

// התראת תוקף הרשאה
export function authExpiry(a) {
  if (!a.expiry_date) return null;
  if (a.is_approved && num(a.amount) > 0 && num(a.amount_received) >= num(a.amount)) return null;
  const d = daysFromToday(a.expiry_date);
  if (d < 0) return { level: 'red', label: `פג תוקף לפני ${-d} ימים` };
  if (d <= 90) return { level: d <= 30 ? 'red' : 'yellow', label: d === 0 ? 'פג היום' : `פג בעוד ${d} ימים` };
  return null;
}

export const isTaskOverdue = (t) => t.status !== 'done' && t.due_date && daysFromToday(t.due_date) < 0;
export const isMilestoneOverdue = (m) => num(m.progress) < 100 && m.due_date && daysFromToday(m.due_date) < 0;

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2));

export const debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

export const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'he');

export function genPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  const arr = new Uint32Array(10);
  crypto.getRandomValues(arr);
  for (const v of arr) s += chars[v % chars.length];
  return s;
}

// אישורי מליאה (1) וממונה (2): טרם / עבר / לא נדרש
export const APPROVAL = { pending: 'טרם', approved: 'עבר', na: 'לא נדרש' };
export function approvalBadges(p) {
  const b = (st, n, label, date) => {
    st = st || 'pending';
    const mark = st === 'approved' ? '✓' : st === 'na' ? '–' : '✗';
    return `<span class="apv st-${st}" title="${label}: ${APPROVAL[st]}${st === 'approved' && date ? ` (${date.split('-').reverse().join('.')})` : ''}"><i>${n}</i>${mark} ${label}${st === 'na' ? ' לא נדרש' : ''}</span>`;
  };
  return `<span class="apv-wrap">${b(p.plenary_status, 1, 'מליאה', p.plenary_date)}${b(p.supervisor_status, 2, 'ממונה', p.supervisor_date)}</span>`;
}
