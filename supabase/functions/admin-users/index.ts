import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const EMAIL_DOMAIN = "pm.example.com";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const USERNAME_RE = /^[a-z0-9._-]{3,30}$/;
const ROLES = ["admin", "editor", "pm", "viewer"];
const clean = (v: unknown, max = 120) => String(v ?? "").trim().slice(0, max);
const NHS_KEYS = ["nhs_name", "nhs_status", "income_budget", "income_actual", "expense_budget", "expense_actual", "reserved", "balance", "income_lines", "nhs_synced_at"];
const NHS_STATUSES = ["surplus", "deficit", "zero", "closed", "missing"];
// deno-lint-ignore no-explicit-any
const pickNhs = (o: any) => {
  const r: Record<string, unknown> = {};
  for (const k of NHS_KEYS) if (o && k in o) r[k] = o[k];
  if (r.nhs_status && !NHS_STATUSES.includes(String(r.nhs_status))) delete r.nhs_status;
  return r;
};
const num = (v: unknown) => (v === null || v === undefined || v === "" || isNaN(Number(v)) ? null : Number(v));

// התראה במייל למנהל על בקשת הצטרפות חדשה (Resend). אם אין מפתח – לא שולחים, וההצטרפות ממשיכה כרגיל
const escH = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
async function notifyJoin(req: Request, p: { full_name: string; job_title: string; phone: string; email: string; username: string }, subjectPrefix = "בקשת הצטרפות חדשה"): Promise<string | null> {
  const key = Deno.env.get("RESEND_API_KEY")?.trim(), to = Deno.env.get("NOTIFY_EMAIL")?.trim();
  if (!key || !to) return "התראות מייל לא הוגדרו (חסר RESEND_API_KEY או NOTIFY_EMAIL)";
  const origin = req.headers.get("origin") || "";
  const appUrl = /^https:\/\/[a-z0-9.-]+$/i.test(origin) ? origin : (Deno.env.get("APP_URL") || "");
  const link = appUrl ? `${appUrl}/#/settings/users` : "";
  const row = (k: string, v: string) => v ? `<tr><td style="padding:4px 0 4px 16px;color:#64748b">${k}</td><td style="padding:4px 0"><b>${escH(v)}</b></td></tr>` : "";
  const html = `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px;color:#0f172a">
    <h2 style="color:#1e3a8a;margin:0 0 8px">בקשת הצטרפות חדשה למערכת ניהול הפרויקטים</h2>
    <table>${row("שם", p.full_name)}${row("תפקיד", p.job_title)}${row("טלפון", p.phone)}${row("מייל", p.email)}${row("שם משתמש", p.username)}</table>
    ${link ? `<p style="margin-top:18px"><a href="${link}" style="background:#2563eb;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">לאישור הבקשה במערכת</a></p>` : ""}
    <p style="color:#64748b;font-size:13px">הבקשה ממתינה בהגדרות ← משתמשים והרשאות. אם אינך מכיר את הפונה – אפשר לדחות אותה.</p></div>`;
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: ctl.signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: Deno.env.get("NOTIFY_FROM") || "ניהול פרויקטים <onboarding@resend.dev>", to: to.split(",").map((x) => x.trim()).filter(Boolean), subject: `${subjectPrefix}: ${p.full_name}`, html }),
    });
    clearTimeout(t);
    if (!r.ok) { const txt = await r.text(); console.error("notify failed", r.status, txt); return `Resend ${r.status}: ${txt.slice(0, 300)}`; }
    return null;
  } catch (e) { console.error("notify error", e); return String(e); }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const body = await req.json().catch(() => ({}));
    const action = body.action as string;

    const { count: adminCount } = await admin.from("profiles").select("id", { count: "exact", head: true })
      .eq("role", "admin").eq("active", true);
    const hasAdmin = (adminCount ?? 0) > 0;

    if (action === "status") return json({ hasAdmin });

    const createUser = async (p: { username: string; password: string; full_name: string; email?: string; phone?: string; job_title?: string; role: string; active?: boolean; must_change?: boolean; pending?: boolean }) => {
      const username = String(p.username || "").trim().toLowerCase();
      if (!USERNAME_RE.test(username)) throw new Error("שם משתמש לא תקין: 3-30 תווים, אותיות אנגליות קטנות, ספרות, נקודה, מקף");
      if (!p.password || String(p.password).length < 8) throw new Error("הסיסמה חייבת להכיל לפחות 8 תווים");
      if (!ROLES.includes(p.role)) throw new Error("תפקיד לא תקין");
      const { data: exists } = await admin.from("profiles").select("id").eq("username", username).maybeSingle();
      if (exists) throw new Error("שם המשתמש כבר תפוס, נא לבחור שם אחר");
      const { data, error } = await admin.auth.admin.createUser({
        email: `${username}@${EMAIL_DOMAIN}`, password: p.password, email_confirm: true,
        user_metadata: { username, full_name: p.full_name },
      });
      if (error) throw new Error(/already/i.test(error.message) ? "שם המשתמש כבר תפוס, נא לבחור שם אחר" : error.message);
      const { error: e2 } = await admin.from("profiles").insert({
        id: data.user.id, username, full_name: p.full_name || username, email: p.email || null,
        phone: p.phone || null, job_title: p.job_title || null,
        role: p.role, active: p.active ?? true, must_change_password: p.must_change ?? true,
        pending: !!p.pending, requested_at: p.pending ? new Date().toISOString() : null,
      });
      if (e2) { await admin.auth.admin.deleteUser(data.user.id); throw e2; }
      return data.user.id;
    };

    if (action === "bootstrap") {
      if (hasAdmin) return json({ error: "כבר קיים מנהל מערכת" }, 403);
      const id = await createUser({ ...body, role: "admin", active: true, must_change: false });
      return json({ id });
    }

    if (action === "join") {
      if (body.website) return json({ ok: true });
      const full_name = clean(body.full_name, 80);
      if (full_name.length < 2) throw new Error("נא למלא שם מלא");
      const phone = clean(body.phone, 30), email = clean(body.email, 120), job_title = clean(body.job_title, 80);
      if (!phone && !email) throw new Error("נא למלא טלפון או מייל");
      const { count: pendingCount } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("pending", true);
      if ((pendingCount ?? 0) >= 50) throw new Error("יש כרגע יותר מדי בקשות ממתינות. נא לפנות למנהל המערכת");
      await createUser({ username: body.username, password: body.password, full_name, email, phone, job_title, role: "viewer", active: false, must_change: false, pending: true });
      await notifyJoin(req, { full_name, job_title, phone, email, username: String(body.username || "").trim().toLowerCase() });
      return json({ ok: true });
    }

    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return json({ error: "נדרשת התחברות" }, 401);
    const { data: me } = await admin.from("profiles").select("role,active,can_import_nhs,can_view_merkava").eq("id", u.user.id).maybeSingle();
    if (!me || !me.active) return json({ error: "החשבון אינו פעיל" }, 403);

    // ===== ייבוא דוח הנהלת חשבונות: מותר למנהל מערכת ולמי שקיבל הרשאה =====
    if (action === "nhs_apply") {
      if (me.role !== "admin" && !me.can_import_nhs) return json({ error: "אין לך הרשאה לייבא דוחות הנהלת חשבונות" }, 403);
      const plan = body.plan || {};
      const synced = clean(plan.report_date, 10) || new Date().toISOString().slice(0, 10);
      const res = { codes_updated: 0, codes_attached: 0, projects_created: 0, auths_created: 0, auths_updated: 0, projects_done: 0, missing: 0 };
      const fail = (e: { message?: string } | null, what: string) => { if (e) throw new Error(`${what}: ${e.message}`); };

      for (const x of plan.codes_update || []) {
        const { error } = await admin.from("budget_codes").update({ ...pickNhs(x.data), nhs_synced_at: synced }).eq("code", clean(x.code, 20));
        fail(error, `עדכון תב"ר ${x.code}`); res.codes_updated++;
      }
      for (const x of plan.codes_attach || []) {
        const { error } = await admin.from("budget_codes").insert({ project_id: x.project_id, code: clean(x.code, 20), description: clean(x.description, 200) || null, ...pickNhs(x.data), nhs_synced_at: synced });
        fail(error, `שיוך תב"ר ${x.code}`); res.codes_attached++;
        for (const a of x.auths || []) {
          const { error: ea } = await admin.from("authorizations").insert({ project_id: x.project_id, source: clean(a.source, 120) || "לא צוין", description: clean(a.description, 200), is_approved: true, amount: num(a.amount) ?? 0, amount_reported: 0, amount_received: num(a.amount_received) ?? 0 });
          fail(ea, "יצירת הרשאה"); res.auths_created++;
        }
      }
      const { data: cats } = await admin.from("categories").select("id,name");
      for (const pr of plan.projects_create || []) {
        let catIds: string[] = (pr.category_ids || []).filter((id: string) => (cats || []).some((c) => c.id === id));
        for (const nm of pr.new_categories || []) {
          const name = clean(nm, 60); if (!name) continue;
          let c = (cats || []).find((c) => c.name === name);
          if (!c) {
            const { data: nc, error } = await admin.from("categories").insert({ name, color: "#64748b" }).select().single();
            fail(error, "יצירת קטגוריה"); c = nc; cats?.push(nc);
          }
          if (c) catIds.push(c.id);
        }
        catIds = [...new Set(catIds)];
        const { data: p, error } = await admin.from("projects").insert({
          name: clean(pr.name, 200), status: "active", health: "green", description: clean(pr.description, 2000),
          open_date: synced, category_ids: catIds, team_ids: [], manager_contact_id: pr.manager_contact_id || null,
        }).select().single();
        fail(error, `יצירת פרויקט ${pr.name}`); res.projects_created++;
        for (const c of pr.codes || []) {
          const { error: ec } = await admin.from("budget_codes").insert({ project_id: p.id, code: clean(c.code, 20), description: clean(c.description, 200) || null, ...pickNhs(c.data), nhs_synced_at: synced });
          fail(ec, `תב"ר ${c.code}`);
        }
        for (const a of pr.auths || []) {
          const { error: ea } = await admin.from("authorizations").insert({ project_id: p.id, source: clean(a.source, 120) || "לא צוין", description: clean(a.description, 200), is_approved: true, amount: num(a.amount) ?? 0, amount_reported: 0, amount_received: num(a.amount_received) ?? 0 });
          fail(ea, "יצירת הרשאה"); res.auths_created++;
        }
      }
      for (const x of plan.auths_update || []) {
        const patch: Record<string, unknown> = {};
        if (num(x.amount) !== null) patch.amount = num(x.amount);
        if (num(x.amount_received) !== null) patch.amount_received = num(x.amount_received);
        if (x.note) {
          const { data: cur } = await admin.from("authorizations").select("notes").eq("id", x.id).maybeSingle();
          patch.notes = [cur?.notes, clean(x.note, 300)].filter(Boolean).join("\n");
        }
        if (!Object.keys(patch).length) continue;
        const { error } = await admin.from("authorizations").update(patch).eq("id", x.id);
        fail(error, "עדכון הרשאה"); res.auths_updated++;
      }
      for (const id of plan.projects_done || []) {
        const { error } = await admin.from("projects").update({ status: "done" }).eq("id", id);
        fail(error, "סגירת פרויקט"); res.projects_done++;
      }
      if (Array.isArray(plan.report_codes) && plan.report_codes.length > 20) {
        const inReport = new Set(plan.report_codes.map((c: unknown) => String(c)));
        const { data: all } = await admin.from("budget_codes").select("id,code");
        const miss = (all || []).filter((c) => !inReport.has(String(c.code).trim())).map((c) => c.id);
        if (miss.length) {
          const { error } = await admin.from("budget_codes").update({ nhs_status: "missing", nhs_synced_at: synced }).in("id", miss);
          fail(error, "סימון תב\"רים חסרים"); res.missing = miss.length;
        }
      }
      await admin.from("nhs_imports").insert({ user_id: u.user.id, file_name: clean(plan.file_name, 200), report_date: synced, summary: { ...res, ...(plan.summary || {}) } });
      return json({ ok: true, result: res });
    }

    // ===== עדכון בקשות מרכב"ה (מיצוי תקציבים) =====
    if (action === "merkava_apply") {
      if (me.role !== "admin" && !me.can_view_merkava) return json({ error: "אין לך הרשאה לעדכן נתוני מרכב\"ה" }, 403);
      const list = Array.isArray(body.rows) ? body.rows : [];
      if (!list.length) throw new Error("לא התקבלו בקשות");
      const d = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : null);
      const now = new Date().toISOString();
      const recs = list.map((r: Record<string, unknown>) => ({
        req_no: clean(r.req_no, 40), ministry: clean(r.ministry, 200), support_type: clean(r.support_type, 200), purpose: clean(r.purpose, 1000),
        year: clean(r.year, 10), status: clean(r.status, 120), last_date: d(r.last_date), requested: num(r.requested) ?? 0, approved: num(r.approved) ?? 0,
        paid: num(r.paid) ?? 0, submitted: clean(r.submitted, 60), expiry: d(r.expiry), call_no: clean(r.call_no, 60), in_last_import: true, updated_at: now,
      })).filter((r: { req_no: string }) => r.req_no);
      for (let i = 0; i < recs.length; i += 500) {
        const { error } = await admin.from("merkava_requests").upsert(recs.slice(i, i + 500), { onConflict: "req_no" });
        if (error) throw new Error("שמירת בקשות: " + error.message);
      }
      const inFile = new Set(recs.map((r: { req_no: string }) => r.req_no));
      const { data: allReq } = await admin.from("merkava_requests").select("id,req_no").limit(20000);
      const gone = (allReq || []).filter((r) => !inFile.has(r.req_no)).map((r) => r.id);
      for (let i = 0; i < gone.length; i += 500) await admin.from("merkava_requests").update({ in_last_import: false }).in("id", gone.slice(i, i + 500));
      // הרשאות בפרויקטים שמקושרות לבקשות
      const ACTIVE = ["התחיבות מאושרת", "בבדיקת חשבות", "הועבר לאישור התחיבות", "שונתה בוועדה"];
      const byReq = new Map(recs.map((r: { req_no: string }) => [r.req_no, r]));
      const { data: auths } = await admin.from("authorizations").select("id,merkava_number,amount,amount_received,expiry_date,is_approved").not("merkava_number", "is", null);
      let authsUpdated = 0;
      for (const a of auths || []) {
        const k = String(a.merkava_number || "").trim().replace(/^0+(?=\d)/, "");
        // deno-lint-ignore no-explicit-any
        const r: any = byReq.get(k);
        if (!r) continue;
        const patch: Record<string, unknown> = { amount_received: r.paid, is_approved: ACTIVE.includes(r.status) };
        if (r.approved > 0) patch.amount = r.approved; else if (r.requested > 0 && !(Number(a.amount) > 0)) patch.amount = r.requested;
        if (r.expiry) patch.expiry_date = r.expiry;
        const same = Number(a.amount_received) === r.paid && a.is_approved === patch.is_approved && (patch.amount === undefined || Number(a.amount) === patch.amount) && (!r.expiry || a.expiry_date === r.expiry);
        if (same) continue;
        const { error } = await admin.from("authorizations").update(patch).eq("id", a.id);
        if (!error) authsUpdated++;
      }
      const result = { upserted: recs.length, not_in_file: gone.length, auths_updated: authsUpdated };
      await admin.from("nhs_imports").insert({ kind: "merkava", user_id: u.user.id, file_name: clean(body.file_name, 200), report_date: now.slice(0, 10), summary: result });
      return json({ ok: true, result });
    }

    if (me.role !== "admin") return json({ error: "פעולה זו מותרת למנהל מערכת בלבד" }, 403);

    if (action === "test_notify") {
      const err = await notifyJoin(req, { full_name: "ישראל ישראלי (לדוגמה)", job_title: "מייל בדיקה", phone: "050-0000000", email: "", username: "test.user" }, "בדיקה – בקשת הצטרפות");
      if (err) throw new Error("שליחת מייל הבדיקה נכשלה: " + err);
      return json({ ok: true });
    }
    if (action === "create") {
      const id = await createUser(body);
      return json({ id });
    }
    if (action === "approve") {
      const role = ROLES.includes(body.role) ? body.role : "viewer";
      const { data: prof, error } = await admin.from("profiles").update({ active: true, pending: false, role }).eq("id", body.id).eq("pending", true).select().maybeSingle();
      if (error) throw error;
      if (!prof) throw new Error("הבקשה לא נמצאה או כבר טופלה");
      if (body.contact_id) {
        await admin.from("contacts").update({ user_id: prof.id, email: prof.email, phone: prof.phone }).eq("id", body.contact_id);
      } else {
        await admin.from("contacts").insert({ name: prof.full_name, title: prof.job_title, email: prof.email, phone: prof.phone, user_id: prof.id });
      }
      return json({ ok: true });
    }
    if (action === "update") {
      const patch: Record<string, unknown> = {};
      if (body.full_name !== undefined) patch.full_name = body.full_name;
      if (body.email !== undefined) patch.email = body.email || null;
      if (body.role !== undefined) { if (!ROLES.includes(body.role)) throw new Error("תפקיד לא תקין"); patch.role = body.role; }
      if (body.active !== undefined) patch.active = !!body.active;
      if (body.can_import_nhs !== undefined) patch.can_import_nhs = !!body.can_import_nhs;
      if (body.can_view_merkava !== undefined) patch.can_view_merkava = !!body.can_view_merkava;
      if (body.can_manage_projects !== undefined) patch.can_manage_projects = !!body.can_manage_projects;
      if (body.can_meet !== undefined) patch.can_meet = !!body.can_meet;
      if (body.id === u.user.id && (patch.role && patch.role !== "admin" || patch.active === false))
        throw new Error("לא ניתן להסיר את הרשאות הניהול מעצמך");
      const { error } = await admin.from("profiles").update(patch).eq("id", body.id);
      if (error) throw error;
      return json({ ok: true });
    }
    if (action === "reset_password") {
      if (!body.password || String(body.password).length < 8) throw new Error("הסיסמה חייבת להכיל לפחות 8 תווים");
      const { error } = await admin.auth.admin.updateUserById(body.id, { password: body.password });
      if (error) throw error;
      await admin.from("profiles").update({ must_change_password: true }).eq("id", body.id);
      return json({ ok: true });
    }
    if (action === "delete") {
      if (body.id === u.user.id) throw new Error("לא ניתן למחוק את עצמך");
      const { error } = await admin.auth.admin.deleteUser(body.id);
      if (error) throw error;
      return json({ ok: true });
    }
    return json({ error: "פעולה לא מוכרת" }, 400);
  } catch (e) {
    return json({ error: (e as Error).message || String(e) }, 400);
  }
});
