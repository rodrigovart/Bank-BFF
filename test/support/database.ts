import { randomUUID } from "node:crypto";
import type { TestContext } from "node:test";
import type pg from "pg";
import { migrate, openDatabase } from "../../src/adapters/database/database.ts";

const URL_BASE = process.env.TEST_DATABASE_URL || "postgresql://localhost/bank_bff_test";

/** Um esquema novo por teste, apagado no fim: os testes não se veem e podem rodar juntos. */
export async function testDatabase(context: TestContext): Promise<pg.Pool> {
  const schema = `test_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(URL_BASE);
  url.searchParams.set("options", `-c search_path=${schema}`);
  const pool = openDatabase(url.href);
  context.after(async () => {
    await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await pool.end();
  });
  await pool.query(`CREATE SCHEMA ${schema}`);
  await migrate(pool);
  return pool;
}
