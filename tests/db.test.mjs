// Needs a local Postgres superuser: PGHOST/PGUSER env vars, then `node --test tests/`
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, execFile } from "node:child_process";
import { readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";

const DB = "gc_test";
const base = ["-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"];
const psql = (args, input) => execFileSync("psql", [...base, ...args], { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const su = (sql) => psql(["-d", DB], sql);
const script = (claims, sql) => `set role ${claims ? (claims.role || "authenticated") : "anon"};
set request.jwt.claims = '${JSON.stringify(claims || {})}';
${sql}`;
const as = (claims, sql) => psql(["-d", DB], script(claims, sql));
const denied = (claims, sql, re) => assert.throws(() => as(claims, sql), re);
const parallel = (jobs) => Promise.all(jobs.map(([c, sql]) => new Promise((res) => {
  const p = execFile("psql", [...base, "-d", DB], (err, out) => res(err ? null : out.trim()));
  p.stdin.end(script(c, sql));
})));

psql(["-d", "postgres"], `drop database if exists ${DB};`);
psql(["-d", "postgres"], `create database ${DB};`);
for (const f of ["tests/supabase_stub.sql", ...readdirSync("supabase/migrations").sort().map((f) => "supabase/migrations/" + f)]) psql(["-d", DB, "-f", f]);

const resident = (id = randomUUID()) => {
  su(`insert into auth.users values ('${id}','${id}@x.test',now(),'{"providers":["google"]}')`);
  return { sub: id, app_metadata: { providers: ["google"] } };
};
const vol = (u) => ({ sub: randomUUID(), app_role: "volunteer", username: u });
const admin = { sub: randomUUID(), app_role: "admin", username: "boss" };
const newReport = (r) => as(r, `insert into reports(title,category,description,location_text,public_photo_consent,no_faces_consent,reported_by_user_id)
  values ('Fallen branch','Damaged or fallen tree','A branch is on the path','East gate',true,true,'${r.sub}') returning id;`);
const accept = (v, id) => [v, `insert into acceptances(report_id,volunteer_username,active) values ('${id}','${v.username}',true) returning id;`];
const seed = () => newReport(resident());

test("health check passes", () => assert.equal(as(null, "select backend_health();"), "t"));

test("public view hides reporter; anon cannot read base table or write", () => {
  const id = seed();
  assert.equal(as(null, `select count(*) from public_reports where id='${id}';`), "1");
  denied(null, "select * from reports;", /permission denied/);
  denied(null, "select reported_by_user_id from public_reports;", /does not exist/);
  denied(null, "insert into reports(title) values ('x');", /permission denied/);
});

test("residents: 5 per day, no spoofing, no status control, non-Google rejected", () => {
  const r = resident();
  for (let i = 0; i < 5; i++) newReport(r);
  assert.throws(() => newReport(r), /Daily limit/);
  assert.throws(() => newReport({ ...resident(), app_metadata: {} }), /row-level security/);
  denied(resident(), `insert into reports(title,category,description,location_text,public_photo_consent,no_faces_consent,reported_by_user_id)
    values ('Spoofed one','Damaged or fallen tree','Pretending to be someone','Gate',true,true,'${r.sub}');`, /row-level security/);
  denied(r, "update reports set status='Closed';", /permission denied/);
  denied(r, "select admin_list_users();", /Admin access/);
  denied(vol("eve"), "select admin_load_demo_data();", /Admin access/);
  denied(r, "select login_begin('1.1.1.1');", /permission denied/);
});

test("blocked resident cannot report", () => {
  const r = resident();
  as(admin, `select admin_set_user_blocked('${r.sub}', true);`);
  assert.throws(() => newReport(r), /blocked/);
});

test("concurrent accept: exactly one winner", async () => {
  const id = seed();
  const res = await parallel(Array.from({ length: 8 }, (_, i) => accept(vol("racer" + i), id)));
  assert.equal(res.filter(Boolean).length, 1);
});

test("concurrent cap: one volunteer never exceeds 5", async () => {
  const v = vol("capper");
  const res = await parallel(Array.from({ length: 9 }, seed).map((id) => accept(v, id)));
  assert.equal(res.filter(Boolean).length, 5);
});

test("progress only by holder with visit confirmation; remains after withdrawal", () => {
  const id = seed(), v = vol("holder"), other = vol("other");
  as(...accept(v, id));
  const post = (who, visited = true) => `insert into progress_updates(report_id,volunteer_username,notes,visited_location) values ('${id}','${who.username}','Looked at it',${visited});`;
  denied(other, post(other), /row-level security/);
  denied(v, post(v, false), /violates|row-level/);
  as(v, post(v));
  denied(other, `select volunteer_withdraw('${id}');`, /do not hold/);
  as(v, `select volunteer_withdraw('${id}');`);
  denied(v, post(v), /row-level security/);
  assert.equal(as(null, `select count(*) from progress_updates where report_id='${id}';`), "1");
});

test("blocked volunteer loses write access with an existing token", () => {
  const id = seed(), v = vol("badvol");
  as(admin, "select admin_set_volunteer_blocked('BadVol', true);");
  denied(...accept(v, id), /blocked|row-level/);
});

test("admin status history, soft delete, restore, permanent delete", () => {
  const id = seed();
  denied(vol("abc"), `select admin_change_status('${id}','Closed');`, /Admin access/);
  as(admin, `select admin_change_status('${id}','Verified','checked');`);
  assert.equal(as(null, `select previous_status||'>'||new_status||' '||admin_username from status_history where report_id='${id}';`), "Submitted>Verified boss");
  denied(admin, `select admin_permanent_delete_report('${id}');`, /Only removed/);
  as(admin, `select admin_soft_delete_report('${id}');`);
  assert.equal(as(null, `select count(*) from status_history where report_id='${id}';`), "0");
  as(admin, `select admin_restore_report('${id}');`);
  as(admin, `select admin_soft_delete_report('${id}');`);
  as(admin, `select admin_permanent_delete_report('${id}');`);
  assert.equal(su(`select count(*) from reports where id='${id}';`), "0");
});

test("photo upload: owner only, one per report, metadata taken from storage", () => {
  const r = resident(), id = newReport(r), path = `reports/${id}/${randomUUID()}.jpg`;
  const up = (p) => `insert into storage.objects(bucket_id,name,metadata) values ('greenconnect-photos','${p}','{"mimetype":"image/jpeg","size":123}');`;
  denied(resident(), up(path), /row-level security/);
  as(r, up(path));
  denied(r, up(`reports/${id}/${randomUUID()}.jpg`), /row-level security/);
  as(r, `insert into photo_records(report_id,storage_path,mime_type,file_size_bytes,uploaded_by_role) values ('${id}','${path}','image/png',1,'resident');`);
  assert.equal(su(`select mime_type||' '||file_size_bytes from photo_records where report_id='${id}';`), "image/jpeg 123");
});

test("demo data loads and deletes; lists work", () => {
  assert.equal(as(admin, "select admin_load_demo_data();"), "3");
  assert.equal(as(admin, "select admin_delete_demo_data();"), "3");
  assert.ok(Number(as(admin, "select count(*) from admin_list_users();")) > 0);
  assert.ok(Number(as(admin, "select count(*) from admin_list_volunteers();")) > 0);
  assert.equal(as(resident(), "select count(*) from activity_log;"), "0");
});

test("SQL lockout holds under parallel attempts", async () => {
  const svc = { role: "service_role" };
  const res = await parallel(Array.from({ length: 12 }, () => [svc, "select login_begin('9.9.9.9');"]));
  assert.equal(res.filter((x) => x === "t").length, 5);
  as(svc, "select login_failed('9.9.9.9');");
  assert.equal(su("select count(*) from activity_log where action='login_lockout';"), "1");
});
