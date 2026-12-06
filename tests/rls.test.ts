import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";

test("SQL denies unprivileged reads and writes even if exposed through grants",async()=>{
  const db=new PGlite();
  try {
    await db.exec(await readFile("supabase/migrations/001_core.sql","utf8"));
    await db.exec(`CREATE ROLE coborder_test_anon;
      INSERT INTO coborder.users(name) VALUES('Private account');
      GRANT USAGE ON SCHEMA coborder TO coborder_test_anon;
      GRANT SELECT,INSERT ON coborder.users TO coborder_test_anon;
      SET ROLE coborder_test_anon`);
    const {rows}=await db.query("SELECT name FROM coborder.users");
    assert.deepEqual(rows,[]);
    await assert.rejects(db.query("INSERT INTO coborder.users(name) VALUES('Unprivileged')"),{code:"42501"});
    await db.exec("RESET ROLE");
    const {rows:[row]}=await db.query<{name:string}>("SELECT name FROM coborder.users");
    assert.equal(row.name,"Private account");
  } finally {await db.close();}
});
