import { transaction } from "../lib/db";
try { process.loadEnvFile(".env.local"); } catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}
transaction(q => q("SELECT count(*)::int AS relations FROM pg_tables WHERE schemaname='coborder'"))
  .then(result => { console.log(result.rows); process.exit(0); })
  .catch(error => { console.error(error.code ?? error.name); process.exit(1); });
