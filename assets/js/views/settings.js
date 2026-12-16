// הגדרות: קטגוריות, אנשי קשר, משתמשים, החשבון שלי
import { rows, get, insert, update, remove, store, backend, loadAll, isAdmin, canEditAll, canEditContacts } from '../api.js';
import { esc, ROLE_LABELS, ROLE_HELP, genPassword, byName } from '../util.js';
import { sortedCategories, sortedContacts } from '../model.js';
import { icon, inlineInput as ii, formModal, confirmBox, toast, toastErr, modal, mapOpts } from '../ui.js';

const TABS = [
  { key: 'categories', label: 'קטגוריות' },
  { key: 'contacts', label: 'אנשי קשר ואחראים' },
  { key: 'users', label: 'משתמשים והרשאות', admin: true },
  { key: 'account', label: 'החשבון שלי' },
];

export function renderSettings(el, [tab = 'categories']) {
  const tabs = TABS.filter((t) => !t.admin || isAdmin());
  if (!tabs.some((t) => t.key === tab)) tab = 'categories';
  let content = '';
  if (tab === 'categories') content = categoriesTab();
  if (tab === 'contacts') content = contactsTab();
  if (tab === 'users') content = usersTab();
  if (tab === 'account') content = accountTab();
  const pend = isAdmin() ? rows('profiles').filter((u) => u.pending).length : 0;
  el.innerHTML = `<div class="page-head"><h1>הגדרות</h1></div>
    <nav class="tabs">${tabs.map((t) => `<a href="#/settings/${t.key}" class="${t.key === tab ? 'on' : ''}">${t.label}${t.key === 'users' && pend ? ` <i class="tab-badge">${pend}</i>` : ''}</a>`).join('')}</nav>
    <div class="card tab-body">${content}</div>`;
  el.onclick = (e) => handle(e, tab, el);
}

// ===== קטגוריות =====
function categoriesTab() {
  const ed = canEditAll();
  const cats = sortedCategories();
  return `<p class="muted">הקטגוריות משמשות לסיווג הפרויקטים ברשימה ובדשבורד.</p>
  ${cats.length ? `<div class="tbl-wrap"><table class="tbl tbl-edit"><thead><tr><th>שם</th><th>צבע</th><th>סדר</th><th>פרויקטים</th>${ed ? '<th></th>' : ''}</tr></thead><tbody>
  ${cats.map((c) => `<tr><td>${ii('categories', c, 'name', { editable: ed })}</td>
    <td><input type="color" class="inl color-in" data-save="categories:${c.id}:color" data-kind="text" value="${esc(c.color)}" ${ed ? '' : 'disabled'}></td>
    <td>${ii('categories', c, 'sort_order', { kind: 'number', editable: ed, cls: 'num-sm' })}</td>
    <td class="c">${rows('projects').filter((p) => (p.category_ids || []).includes(c.id)).length}</td>
    ${ed ? `<td><button class="icon-btn" data-act="del-cat" data-id="${c.id}" title="מחיקה">${icon('trash', 16)}</button></td>` : ''}</tr>`).join('')}
  </tbody></table></div>` : '<p>אין עדיין קטגוריות.</p>'}
  ${ed ? `<button class="btn btn-primary btn-sm" data-act="add-cat">${icon('plus', 14)} קטגוריה חדשה</button>` : ''}`;
}

// ===== אנשי קשר =====
function contactsTab() {
  const ed = canEditContacts();
  const contacts = sortedContacts();
  const profOpts = [...rows('profiles')].sort((a, b) => a.full_name.localeCompare(b.full_name, 'he')).map((p) => ({ value: p.id, label: `${p.full_name} (${p.username})` }));
  return `<p class="muted">כל מי שיכול להיות מנהל פרויקט, חבר בצוות או אחראי על משימה, גם אם אין לו משתמש במערכת. "צוות קבוע" = משתתף בכל ישיבות הסטטוס, ולכן לא משפיע על קיבוץ הפרויקטים במצע. כדי שמנהל פרויקט יוכל לערוך את הפרויקטים שלו, יש לקשר אותו למשתמש שלו.</p>
  ${contacts.length ? `<div class="tbl-wrap"><table class="tbl tbl-edit"><thead><tr><th>שם</th><th>תפקיד</th><th>מייל</th><th>טלפון</th><th>צוות קבוע</th><th>משתמש מקושר</th><th>פרויקטים</th><th>משימות פתוחות</th>${ed ? '<th></th>' : ''}</tr></thead><tbody>
  ${contacts.map((c) => `<tr><td>${ii('contacts', c, 'name', { editable: ed })}</td><td>${ii('contacts', c, 'title', { editable: ed })}</td>
    <td>${ii('contacts', c, 'email', { editable: ed, cls: 'ltr' })}</td><td>${ii('contacts', c, 'phone', { editable: ed, cls: 'ltr' })}</td>
    <td class="c">${ii('contacts', c, 'is_core', { kind: 'bool', editable: canEditAll() })}</td>
    <td>${ii('contacts', c, 'user_id', { options: profOpts, kind: 'select', editable: isAdmin(), emptyLabel: 'ללא' })}</td>
    <td class="c">${rows('projects').filter((p) => p.manager_contact_id === c.id || (p.team_ids || []).includes(c.id)).length}</td>
    <td class="c">${rows('tasks').filter((t) => t.responsible_contact_id === c.id && t.status !== 'done').length}</td>
    ${ed ? `<td>${canEditAll() ? `<button class="icon-btn" data-act="del-contact" data-id="${c.id}" title="מחיקה">${icon('trash', 16)}</button>` : ''}</td>` : ''}</tr>`).join('')}
  </tbody></table></div>` : '<p>אין עדיין אנשי קשר.</p>'}
  ${ed ? `<button class="btn btn-primary btn-sm" data-act="add-contact">${icon('plus', 14)} איש קשר חדש</button>` : ''}`;
}

// ===== משתמשים =====
function lastSeen(u) {
  if (store.online?.some?.((o) => o.uid === u.id)) return '<span class="online-dot"></span> מחובר עכשיו';
  if (!u.last_seen_at) return '<span class="muted">—</span>';
  const d = new Date(u.last_seen_at), mins = Math.round((Date.now() - d) / 60000);
  if (mins < 60) return `לפני ${Math.max(1, mins)} דק'`;
  const today = new Date().toDateString() === d.toDateString();
  const t = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  return today ? `היום ${t}` : `${d.toLocaleDateString('he-IL')} ${t}`;
}
const joinUrl = () => `${location.origin}${location.pathname}#/join`;

function joinBox(pending) {
  return `<div class="join-box">
    <div class="join-link"><b>${icon('users', 16)} קישור הצטרפות</b>
      <span class="muted small">שולחים את הקישור למי שצריך גישה. הוא ממלא פרטים, והבקשה מופיעה כאן לאישור.</span>
      <div class="copy-row"><input class="inl ltr-cell" readonly value="${esc(joinUrl())}" id="joinUrl"><button class="btn btn-sm" data-act="copy-join">${icon('copy', 14)} העתקה</button></div>
      <span class="muted small join-mail">${icon('bell', 14)} על כל בקשה חדשה נשלחת התראה למייל של מנהל המערכת. <button class="linkish" data-act="test-mail">שליחת מייל בדיקה</button></span>
    </div>
    ${pending.length ? `<h3>בקשות הצטרפות ממתינות (${pending.length})</h3>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>שם מלא</th><th>תפקיד</th><th>טלפון</th><th>מייל</th><th>שם משתמש</th><th>התקבלה</th><th></th></tr></thead><tbody>
    ${pending.map((u) => `<tr class="row-pending"><td><b>${esc(u.full_name)}</b></td><td>${esc(u.job_title || '')}</td>
      <td class="ltr-cell">${esc(u.phone || '')}</td><td class="ltr-cell">${esc(u.email || '')}</td><td class="ltr-cell">${esc(u.username)}</td>
      <td class="nowrap">${u.requested_at ? new Date(u.requested_at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }) : ''}</td>
      <td class="nowrap"><button class="btn btn-primary btn-sm" data-act="approve-user" data-id="${u.id}">${icon('check', 14)} אישור</button>
        <button class="btn btn-sm btn-danger-soft" data-act="reject-user" data-id="${u.id}">דחייה</button></td></tr>`).join('')}
    </tbody></table></div>` : ''}
  </div>`;
}

function usersTab() {
  const all = [...rows('profiles')].sort((a, b) => a.full_name.localeCompare(b.full_name, 'he'));
  const pending = all.filter((u) => u.pending);
  const users = all.filter((u) => !u.pending);
  return `${joinBox(pending)}<div class="roles-help">${Object.entries(ROLE_LABELS).map(([k, v]) => `<div><b>${v}</b><span>${ROLE_HELP[k]}</span></div>`).join('')}</div>
  <div class="tbl-wrap"><table class="tbl tbl-edit"><thead><tr><th>שם מלא</th><th>שם משתמש</th><th>מייל</th><th>הרשאה</th><th title="הוספה ומחיקה של פרויקטים">הוספת/מחיקת פרויקטים</th><th title="גישה למסך מיצוי תקציבים, העלאת פלט מרכב״ה וקישור לפרויקטים">מיצוי תקציבים</th><th title="הרשאה להעלות דוח הנהלת חשבונות">ייבוא הנה״ח</th><th title="גישה למסך הישיבות: מצע, ניהול ישיבה ופרוטוקול. לעורכים בלבד">ישיבות</th><th>פעיל</th><th>נראה לאחרונה</th><th></th></tr></thead><tbody>
  ${users.map((u) => `<tr class="${u.active ? '' : 'row-done'}">
    <td>${esc(u.full_name)}${u.id === store.userId ? ' <span class="muted">(אתה)</span>' : ''}</td>
    <td class="ltr-cell">${esc(u.username)}</td><td class="ltr-cell">${esc(u.email || '')}</td>
    <td><select class="inl" data-uact="role" data-id="${u.id}" ${u.id === store.userId ? 'disabled' : ''}>${Object.entries(ROLE_LABELS).map(([k, v]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
    <td class="c"><input type="checkbox" data-uact="pm" data-id="${u.id}" ${u.can_manage_projects || u.role === 'admin' ? 'checked' : ''} ${u.role === 'admin' ? 'disabled title="למנהל מערכת יש הרשאה תמיד"' : ''}></td>
    <td class="c"><input type="checkbox" data-uact="mk" data-id="${u.id}" ${u.can_view_merkava || u.role === 'admin' ? 'checked' : ''} ${u.role === 'admin' ? 'disabled title="למנהל מערכת יש הרשאה תמיד"' : ''}></td>
    <td class="c"><input type="checkbox" data-uact="nhs" data-id="${u.id}" ${u.can_import_nhs || u.role === 'admin' ? 'checked' : ''} ${u.role === 'admin' ? 'disabled title="למנהל מערכת יש הרשאה תמיד"' : ''}></td>
    <td class="c"><input type="checkbox" data-uact="meet" data-id="${u.id}" ${u.role === 'admin' || (u.role === 'editor' && u.can_meet) ? 'checked' : ''} ${u.role === 'admin' ? 'disabled title="למנהל מערכת יש הרשאה תמיד"' : u.role !== 'editor' ? 'disabled title="גישה לישיבות אפשרית רק להרשאת עורך ומעלה"' : ''}></td>
    <td class="c"><input type="checkbox" data-uact="active" data-id="${u.id}" ${u.active ? 'checked' : ''} ${u.id === store.userId ? 'disabled' : ''}></td>
    <td class="nowrap small">${lastSeen(u)}</td>
    <td class="nowrap"><button class="btn btn-sm" data-act="edit-user" data-id="${u.id}">${icon('edit', 14)} פרטים</button>
      <button class="btn btn-sm" data-act="reset-pw" data-id="${u.id}">${icon('key', 14)} איפוס סיסמה</button>
      ${u.id !== store.userId ? `<button class="icon-btn" data-act="del-user" data-id="${u.id}" title="מחיקת משתמש">${icon('trash', 16)}</button>` : ''}</td>
  </tr>`).join('')}
  </tbody></table></div>
  <button class="btn btn-primary btn-sm" data-act="add-user">${icon('plus', 14)} משתמש חדש</button>`;
}

// ===== החשבון שלי =====
function accountTab() {
  const me = store.me;
  return `<div class="account">
    <p><b>${esc(me.full_name)}</b></p>
    <p>שם משתמש: <span class="ltr-inline">${esc(me.username)}</span></p>
    <p>הרשאה: ${ROLE_LABELS[me.role]} – <span class="muted">${ROLE_HELP[me.role]}</span></p>
    <button class="btn btn-primary" data-act="change-pw">${icon('key', 16)} החלפת סיסמה</button>
  </div>`;
}

export function changePasswordModal({ forced = false } = {}) {
  return new Promise((resolve) => {
    formModal({
      title: forced ? 'יש לבחור סיסמה אישית' : 'החלפת סיסמה',
      fields: [
        { name: 'pw', label: 'סיסמה חדשה', type: 'password', required: true, help: 'לפחות 8 תווים', autocomplete: 'new-password', dir: 'ltr' },
        { name: 'pw2', label: 'אימות סיסמה', type: 'password', required: true, autocomplete: 'new-password', dir: 'ltr' },
      ],
      submitLabel: 'שמירת סיסמה',
      onSubmit: async (v) => {
        if (v.pw.length < 8) throw new Error('הסיסמה חייבת להכיל לפחות 8 תווים');
        if (v.pw !== v.pw2) throw new Error('הסיסמאות אינן זהות');
        await backend.updatePassword(v.pw);
        if (store.me?.must_change_password) await update('profiles', store.userId, { must_change_password: false });
        toast('הסיסמה עודכנה');
        resolve(true);
      },
    });
    if (forced) {
      const m = document.querySelector('.modal-back:last-child');
      m.querySelector('[data-close]').remove();
      m.querySelector('[data-cancel]').remove();
    }
  });
}

async function handle(e, tab, el) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const id = b.dataset.id;
  try {
    switch (b.dataset.act) {
      case 'add-cat':
        formModal({ title: 'קטגוריה חדשה', fields: [
          { name: 'name', label: 'שם הקטגוריה', required: true },
          { name: 'color', label: 'צבע', type: 'color', value: ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#dc2626', '#0891b2', '#db2777'][rows('categories').length % 7] },
        ], onSubmit: async (v) => { await insert('categories', { ...v, sort_order: rows('categories').length }); toast('הקטגוריה נוספה'); } });
        break;
      case 'del-cat': {
        const n = rows('projects').filter((p) => (p.category_ids || []).includes(id)).length;
        if (await confirmBox(`למחוק את הקטגוריה "${get('categories', id).name}"?${n ? ` היא תוסר מ-${n} פרויקטים.` : ''}`)) {
          await remove('categories', id);
          for (const p of rows('projects')) if ((p.category_ids || []).includes(id)) p.category_ids = p.category_ids.filter((x) => x !== id);
        }
        break;
      }
      case 'add-contact':
        formModal({ title: 'איש קשר חדש', fields: [
          { name: 'name', label: 'שם', required: true }, { name: 'title', label: 'תפקיד' },
          { name: 'email', label: 'מייל', type: 'email', dir: 'ltr' }, { name: 'phone', label: 'טלפון', type: 'tel', dir: 'ltr' },
        ], onSubmit: async (v) => { await insert('contacts', v); toast('איש הקשר נוסף'); } });
        break;
      case 'del-contact': {
        const c = get('contacts', id);
        const n = rows('tasks').filter((t) => t.responsible_contact_id === id).length;
        const m = rows('projects').filter((p) => p.manager_contact_id === id).length;
        if (await confirmBox(`למחוק את "${c.name}"?${n ? ` ${n} משימות יישארו ללא אחראי.` : ''}${m ? ` ${m} פרויקטים יישארו ללא מנהל.` : ''}`)) await remove('contacts', id);
        break;
      }
      case 'add-user': userForm(); break;
      case 'edit-user': {
        const u = get('profiles', id);
        formModal({ title: 'פרטי משתמש', fields: [
          { name: 'full_name', label: 'שם מלא', required: true, value: u.full_name },
          { name: 'email', label: 'מייל', type: 'email', dir: 'ltr', value: u.email || '' },
        ], onSubmit: async (v) => { await backend.fn('update', { id, ...v }); await loadAll(); toast('הפרטים עודכנו'); } });
        break;
      }
      case 'reset-pw': {
        const u = get('profiles', id);
        const pw = genPassword();
        if (!(await confirmBox(`לאפס את הסיסמה של ${u.full_name}? תיווצר סיסמה זמנית, והמשתמש יתבקש להחליף אותה בכניסה הבאה.`, { okLabel: 'איפוס', danger: false }))) break;
        await backend.fn('reset_password', { id, password: pw });
        showCredentials(u.username, pw, 'הסיסמה אופסה');
        break;
      }
      case 'del-user': {
        const u = get('profiles', id);
        if (await confirmBox(`למחוק את המשתמש ${u.full_name}? אם הוא רק צריך להפסיק להיכנס, עדיף לבטל את הסימון "פעיל".`)) {
          await backend.fn('delete', { id }); await loadAll(); toast('המשתמש נמחק');
        }
        break;
      }
      case 'change-pw': changePasswordModal(); break;
      case 'copy-join': {
        const inp = document.getElementById('joinUrl');
        try { await navigator.clipboard.writeText(inp.value); } catch { inp.select(); document.execCommand('copy'); }
        toast('הקישור הועתק');
        break;
      }
      case 'test-mail': {
        try { await backend.fn('test_notify', {}); toast('מייל בדיקה נשלח – בדקו את תיבת הדואר (וגם בספאם)'); } catch (err) { toastErr(err); }
        break;
      }
      case 'approve-user': {
        const u = get('profiles', id);
        const norm = (x) => String(x || '').replace(/["'״׳\s-]/g, '');
        const match = sortedContacts().find((c) => !c.user_id && norm(c.name) === norm(u.full_name));
        const free = sortedContacts().filter((c) => !c.user_id);
        formModal({
          title: `אישור הצטרפות – ${u.full_name}`,
          fields: [
            { name: 'role', label: 'הרשאה', type: 'select', value: 'viewer', allowEmpty: false, options: Object.entries(ROLE_LABELS).map(([k, v]) => ({ value: k, label: v })), help: 'אפשר לשנות בכל עת בטבלת המשתמשים' },
            { name: 'contact_id', label: 'קישור לאיש קשר', type: 'select', value: match?.id || '', emptyLabel: '— ליצור איש קשר חדש —', options: [...free.map((c) => ({ value: c.id, label: c.name + (c.title ? ` (${c.title})` : '') }))],
              help: 'אם הוא כבר מופיע ברשימת אנשי הקשר (למשל כאחראי משימות), כדאי לקשר אליו כדי שהמשימות שלו יוצגו לו' },
          ],
          submitLabel: 'אישור והפעלה',
          onSubmit: async (v) => { await backend.fn('approve', { id, role: v.role, contact_id: v.contact_id || null }); await loadAll(); toast(`${u.full_name} אושר ויכול להיכנס`); },
        });
        break;
      }
      case 'reject-user': {
        const u = get('profiles', id);
        if (await confirmBox(`לדחות את בקשת ההצטרפות של ${u.full_name}? הבקשה תימחק.`)) {
          await backend.fn('delete', { id }); await loadAll(); toast('הבקשה נדחתה');
        }
        break;
      }
    }
  } catch (err) { toastErr(err); }
}

// שינוי הרשאה / פעיל – דרך פונקציית הניהול
document.addEventListener('change', async (e) => {
  const el = e.target.closest('[data-uact]');
  if (!el) return;
  const patch = el.dataset.uact === 'role' ? { role: el.value } : el.dataset.uact === 'nhs' ? { can_import_nhs: el.checked } : el.dataset.uact === 'mk' ? { can_view_merkava: el.checked } : el.dataset.uact === 'pm' ? { can_manage_projects: el.checked } : el.dataset.uact === 'meet' ? { can_meet: el.checked } : { active: el.checked };
  try { await backend.fn('update', { id: el.dataset.id, ...patch }); await loadAll(); toast('ההרשאה עודכנה'); } catch (err) { toastErr(err); await loadAll(); }
});

function userForm() {
  const pw = genPassword();
  const unlinked = sortedContacts().filter((c) => !c.user_id);
  formModal({
    title: 'משתמש חדש', wide: true,
    fields: [
      { name: 'full_name', label: 'שם מלא', required: true },
      { name: 'username', label: 'שם משתמש לכניסה', required: true, dir: 'ltr', help: 'אותיות אנגליות קטנות, ספרות, נקודה או מקף. לדוגמה: dana.cohen' },
      { name: 'email', label: 'מייל (לא חובה)', type: 'email', dir: 'ltr' },
      { name: 'role', label: 'הרשאה', type: 'select', options: mapOpts(ROLE_LABELS), value: 'viewer', allowEmpty: false },
      { name: 'password', label: 'סיסמה זמנית', value: pw, required: true, dir: 'ltr', help: 'המשתמש יתבקש להחליף אותה בכניסה הראשונה' },
      { name: 'contact', label: 'קישור לאיש קשר', type: 'select', options: unlinked.map((c) => ({ value: c.id, label: c.name })), emptyLabel: 'ליצור איש קשר חדש בשם המשתמש', help: 'נדרש כדי שיוכל להיות מנהל פרויקט או אחראי על משימות' },
    ],
    submitLabel: 'יצירת משתמש',
    onSubmit: async (v) => {
      const { id } = await backend.fn('create', { username: v.username.toLowerCase(), full_name: v.full_name, email: v.email || '', role: v.role, password: v.password });
      if (v.contact) await update('contacts', v.contact, { user_id: id });
      else await insert('contacts', { name: v.full_name, email: v.email || null, user_id: id });
      await loadAll();
      showCredentials(v.username.toLowerCase(), v.password, 'המשתמש נוצר');
    },
  });
}

function showCredentials(username, pw, title) {
  const text = `כתובת המערכת: ${location.origin}\nשם משתמש: ${username}\nסיסמה זמנית: ${pw}\nבכניסה הראשונה תתבקש לבחור סיסמה אישית.`;
  const m = modal({ title, body: `<p>מסור את פרטי הכניסה למשתמש. הסיסמה לא תוצג שוב.</p>
    <pre class="creds" dir="rtl">${esc(text)}</pre>
    <div class="form-actions"><button class="btn btn-primary" data-copy>העתקה</button><button class="btn" data-ok>סגירה</button></div>` });
  m.body.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(text); toast('הועתק'); } catch { toast('לא ניתן להעתיק, סמן והעתק ידנית', 'err'); } };
  m.body.querySelector('[data-ok]').onclick = () => m.close();
}

export { byName };
