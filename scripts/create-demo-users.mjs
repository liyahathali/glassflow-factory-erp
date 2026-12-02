#!/usr/bin/env node
/**
 * Creates the five demo accounts (one per role) in your Supabase project.
 *
 *   SUPABASE_SERVICE_ROLE_KEY=... NEXT_PUBLIC_SUPABASE_URL=... node scripts/create-demo-users.mjs
 *
 * A strong random password is generated per account and printed ONCE.
 * Nothing is written to disk. Run only against a demo / staging project.
 */
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first (see .env.example).");
  process.exit(1);
}
const admin = createClient(url, key, { auth: { persistSession: false } });
const domain = process.env.DEMO_EMAIL_DOMAIN ?? "demo.glassflow.local";
const roles = ["admin", "manager", "supervisor", "security", "employee"];

for (const role of roles) {
  const email = `${role}@${domain}`;
  const password = randomBytes(12).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name: `Demo ${role[0].toUpperCase()}${role.slice(1)}` },
  });
  if (error) { console.error(`✗ ${email}: ${error.message}`); continue; }
  const patch = { role };
  if (role === "employee" || role === "supervisor") {
    const { data: emp } = await admin.from("employees").select("id").eq("is_demo", true).limit(1).range(role === "employee" ? 1 : 2, role === "employee" ? 1 : 2);
    if (emp?.[0]) patch.employee_id = emp[0].id;
  }
  await admin.from("profiles").update(patch).eq("id", data.user.id);
  console.log(`✓ ${role.padEnd(10)} ${email.padEnd(32)} ${password}`);
}
console.log("\nStore these passwords in a password manager — they are not saved anywhere.");
