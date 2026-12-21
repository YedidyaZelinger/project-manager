// שכבת הנתונים: התחברות, טעינה, שמירה ועדכונים בזמן אמת
import { SUPABASE_URL, SUPABASE_KEY, USER_EMAIL_DOMAIN } from './config.js';

export const TABLES = ['profiles', 'contacts', 'categories', 'projects', 'budget_codes', 'authorizations', 'milestones', 'tasks', 'meetings', 'meeting_notes', 'nhs_imports', 'merkava_requests', 'personal_tasks'];

function supabaseBackend() {
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  const check = ({ data, error }) => { if (error) throw new Error(translateError(error.message)); return data; };
  return {
    async getUserId() { const { data } = await sb.auth.getSession(); return data.session?.user?.id || null; },
    async signIn(username, password) {
      const email = username.includes('@') ? username : `${username.trim().toLowerCase()}@${USER_EMAIL_DOMAIN}`;
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message.includes('Invalid login') ? 'שם משתמש או סיסמה שגויים' : translateError(error.message));
      return data.user.id;
    },
    async signOut() { await sb.auth.signOut(); },
    async updatePassword(pw) { const { error } = await sb.auth.updateUser({ password: pw }); if (error) throw new Error(translateError(error.message)); },
    async select(table) {
      const out = [];
      const page = 1000;
      for (let from = 0; ; from += page) {
        const rows = check(await sb.from(table).select('*').range(from, from + page - 1));
        out.push(...rows);
        if (rows.length < page) break;
      }
      return out;
    },
    async insert(table, row) { return check(await sb.from(table).insert(row).select().single()); },
    async update(table, id, patch) { return check(await sb.from(table).update(patch).eq('id', id).select().single()); },
    async remove(table, id) { check(await sb.from(table).delete().eq('id', id)); },
    async auditLog(sinceISO) {
      const out = [];
      for (let from = 0; ; from += 1000) {
        const rows = check(await sb.from('audit_log').select('*').gte('changed_at', sinceISO).order('id', { ascending: false }).range(from, from + 999));
        out.push(...rows);
        if (rows.length < 1000 || out.length >= 20000) break;
      }
      return out;
    },
    async rpc(name, args) { const { data, error } = await sb.rpc(name, args); if (error) throw new Error(translateError(error.message)); return data; },
    async fn(action, payload = {}) {
      const { data: s } = await sb.auth.getSession();
      const res = await fetch(`${SUPABASE_URL}/functions/v1/admin-users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, ...(s.session ? { Authorization: `Bearer ${s.session.access_token}` } : {}) },
        body: JSON.stringify({ action, ...payload }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.error) throw new Error(body.error || 'שגיאה בפעולה');
      return body;
    },
    subscribe(onChange) {
      const ch = sb.channel('db-changes');
      for (const t of TABLES) {
        ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, (p) => onChange(t, p.eventType, p.new, p.old));
      }
      ch.subscribe();
      return () => sb.removeChannel(ch);
    },
    // מי מחובר עכשיו (Realtime Presence – בלי כתיבה למסד הנתונים)
    presence(userId, meta, onSync) {
      const ch = sb.channel('online-users', { config: { presence: { key: userId } } });
      ch.on('presence', { event: 'sync' }, () => {
        const st = ch.presenceState();
        onSync(Object.entries(st).map(([uid, metas]) => ({ uid, ...metas[metas.length - 1] })));
      });
      ch.subscribe((status) => { if (status === 'SUBSCRIBED') ch.track(meta()); });
      return { update: () => ch.track(meta()), leave: () => sb.removeChannel(ch) };
    },
  };
}

function translateError(msg = '') {
  if (/row-level security|permission denied/i.test(msg)) return 'אין לך הרשאה לבצע פעולה זו';
  if (/Password should be at least/i.test(msg)) return 'הסיסמה קצרה מדי';
  if (/same.*password|different from the old/i.test(msg)) return 'הסיסמה החדשה חייבת להיות שונה מהקודמת';
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'אין חיבור לשרת. בדוק את החיבור לאינטרנט';
  return msg;
}

export const backend = window.__MOCK_BACKEND__ || supabaseBackend();

// ===== מאגר הנתונים בזיכרון =====
const listeners = new Set();
export const store = {
  userId: null,
  me: null,
  online: [],
  data: Object.fromEntries(TABLES.map((t) => [t, []])),
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  emit(table) { for (const fn of listeners) fn(table); },
};

export const rows = (t) => store.data[t];
export const get = (t, id) => store.data[t].find((r) => r.id === id) || null;

function upsertLocal(table, row) {
  if (!row) return;
  const arr = store.data[table];
  const i = arr.findIndex((r) => r.id === row.id);
  if (i >= 0) arr[i] = row; else arr.push(row);
}
function removeLocal(table, id) {
  const arr = store.data[table];
  const i = arr.findIndex((r) => r.id === id);
  if (i >= 0) arr.splice(i, 1);
}

export async function loadAll() {
  // טבלה שנכשלה בטעינה (למשל טבלה חדשה שעוד לא קיימת) לא מפילה את כל המערכת
  const OPTIONAL = ['nhs_imports', 'merkava_requests', 'personal_tasks'];
  const results = await Promise.all(TABLES.map((t) => backend.select(t).catch((e) => { if (OPTIONAL.includes(t)) { console.warn(t, e); return []; } throw e; })));
  TABLES.forEach((t, i) => { store.data[t] = results[i]; });
  store.me = get('profiles', store.userId);
  store.emit('*');
}

let unsub = null;
export function startRealtime() {
  if (unsub) unsub();
  unsub = backend.subscribe((table, type, n, o) => {
    if (type === 'DELETE') removeLocal(table, o?.id);
    else upsertLocal(table, n);
    // מחיקות מדורגות (cascade) לא תמיד מגיעות - מנקים ילדים יתומים
    if (type === 'DELETE' && table === 'projects') {
      for (const t of ['budget_codes', 'authorizations', 'milestones', 'tasks', 'meeting_notes']) {
        store.data[t] = store.data[t].filter((r) => r.project_id !== o?.id);
      }
    }
    if (table === 'profiles') store.me = get('profiles', store.userId);
    store.emit(table);
  });
}
export function stopRealtime() { if (unsub) unsub(); unsub = null; if (pres) pres.leave(); pres = null; store.online = []; }

// ===== נוכחות: מי מחובר עכשיו =====
let pres = null;
const presenceMeta = () => ({ name: store.me?.full_name || '', role: store.me?.role || '', where: store.where || '', since: store.onlineSince || (store.onlineSince = new Date().toISOString()) });
export function startPresence() {
  if (pres || !backend.presence || !store.userId) return;
  pres = backend.presence(store.userId, presenceMeta, (list) => { store.online = list; store.emit('presence'); });
}
export function updatePresence(where) {
  store.where = where;
  try { pres?.update(); } catch { /* */ }
}

export async function insert(table, row) {
  const saved = await backend.insert(table, row);
  upsertLocal(table, saved); store.emit(table); return saved;
}
export async function update(table, id, patch) {
  const saved = await backend.update(table, id, patch);
  upsertLocal(table, saved);
  if (table === 'profiles' && id === store.userId) store.me = saved;
  store.emit(table); return saved;
}
export async function remove(table, id) {
  await backend.remove(table, id);
  removeLocal(table, id);
  if (table === 'projects') {
    for (const t of ['budget_codes', 'authorizations', 'milestones', 'tasks', 'meeting_notes']) {
      store.data[t] = store.data[t].filter((r) => r.project_id !== id);
    }
  }
  store.emit(table);
}

// ===== הרשאות (משקף את ההרשאות שבמסד הנתונים) =====
export const role = () => (store.me?.active ? store.me.role : null);
export const isAdmin = () => role() === 'admin';
export const canViewMerkava = () => isAdmin() || !!store.me?.can_view_merkava;
export const canManageProjects = () => isAdmin() || !!store.me?.can_manage_projects;
export const canEditAll = () => ['admin', 'editor'].includes(role());
export const canMeet = () => isAdmin() || (role() === 'editor' && !!store.me?.can_meet);
export const canEditContacts = () => isAdmin(); // רק מנהל המערכת מוסיף/עורך אנשי קשר
export function canEditProject(p) {
  if (!p) return false;
  if (canEditAll()) return true;
  if (role() !== 'pm') return false;
  // מנהל פרויקט: עורך פרויקטים שהוא מנהל או חבר בצוות שלהם
  const mine = (store.data.contacts || []).filter((c) => c.user_id === store.userId).map((c) => c.id);
  return mine.includes(p.manager_contact_id) || (p.team_ids || []).some((t) => mine.includes(t));
}
