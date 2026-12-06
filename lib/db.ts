import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { mkdir, readdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

export type Query = <T = Record<string, unknown>>(sql: string, values?: unknown[]) => Promise<{rows: T[]}>;
type Database = { transaction: <T>(run: (q: Query) => Promise<T>) => Promise<T> };
const globalDb = globalThis as typeof globalThis & {coborderDatabase?: Promise<Database>};

export async function migrate(query:Query, exec:(sql:string)=>Promise<unknown>) {
  const directory=resolve("supabase/migrations");
  const files=(await readdir(directory)).filter(file=>/^\d+_[\w]+\.sql$/.test(file)).sort();
  const {rows}=await query("SELECT 1 FROM pg_namespace WHERE nspname='coborder'");
  if(!rows.length) await exec(await readFile(resolve(directory,files[0]),"utf8"));
  await exec(`CREATE TABLE IF NOT EXISTS coborder.schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
    ALTER TABLE coborder.schema_migrations ENABLE ROW LEVEL SECURITY`);
  await query("INSERT INTO coborder.schema_migrations(name) VALUES($1) ON CONFLICT DO NOTHING",[files[0]]);
  for(const file of files.slice(1)) {
    const claim=await query("INSERT INTO coborder.schema_migrations(name) VALUES($1) ON CONFLICT DO NOTHING RETURNING name",[file]);
    if(claim.rows.length) await exec(await readFile(resolve(directory,file),"utf8"));
  }
}

async function initialize(): Promise<Database> {
  if(process.env.RAILWAY_ENVIRONMENT && (!process.env.APP_ORIGIN?.startsWith("https://") || !process.env.DATABASE_URL)) {
    throw new Error("Railway requires an HTTPS APP_ORIGIN and DATABASE_URL");
  }
  if (process.env.DATABASE_URL) {
    const pool = new Pool({connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 7000});
    pool.on("error",()=>console.error("CoBorder PostgreSQL idle connection interrupted"));
    const initializeSchema = async () => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(81126701)");
        await migrate(client.query.bind(client) as Query,sql=>client.query(sql));
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally { client.release(); }
    };
    try {await initializeSchema();} catch(error) {await pool.end();throw error;}
    return {async transaction(run) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SET LOCAL search_path TO coborder, pg_catalog");
        const result = await run(client.query.bind(client) as Query);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally { client.release(); }
    }};
  }
  if (process.env.VERCEL || process.env.APP_ORIGIN?.startsWith("https:")) throw new Error("DATABASE_URL required for hosted operation");
  const path = process.env.COBOARDER_DB_PATH || resolve(".coborder/postgres");
  if (path !== "memory://") await mkdir(dirname(path), {recursive:true});
  const db = new PGlite(path);
  try {await db.transaction(tx=>migrate(tx.query.bind(tx) as Query,sql=>tx.exec(sql)));}
  catch(error) {await db.close();throw error;}
  return {transaction: run => db.transaction(async tx => {
    await tx.exec("SET LOCAL search_path TO coborder, pg_catalog");
    return run(tx.query.bind(tx) as Query);
  })};
}

export async function transaction<T>(run: (q: Query) => Promise<T>): Promise<T> {
  const pending = globalDb.coborderDatabase ??= initialize();
  let db;
  try { db = await pending; }
  catch (error) {
    if (globalDb.coborderDatabase === pending) delete globalDb.coborderDatabase;
    throw error;
  }
  return db.transaction(run);
}
