import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const MIGRATIONS = new URL("./migrations/", import.meta.url);
/** Um número qualquer, que identifica a trava no PostgreSQL. */
const MIGRATION_LOCK = 7301;

export function openDatabase(url: string): pg.Pool {
  const pool = new pg.Pool({
    connectionString: url,
    max: 5,
    connectionTimeoutMillis: 5_000,
    // O banco confere a chave de toda chamada: se ele travar, a tela não pode esperar para sempre.
    statement_timeout: 5_000,
    query_timeout: 6_000,
  });
  // Conexão ociosa que cai emite `error`. Sem ouvinte, derrubaria o processo; o pool já a descarta sozinho.
  pool.on("error", () => {});
  return pool;
}

export async function inTransaction<T>(
  pool: pg.Pool,
  work: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    // Se nem o ROLLBACK passa, a conexão não volta para o pool. O erro que importa é o primeiro.
    await client.query("ROLLBACK").catch(() => {
      broken = true;
    });
    throw error;
  } finally {
    client.release(broken);
  }
}

/** Aplica, em ordem, os arquivos que ainda não rodaram. Dois processos ao mesmo tempo esperam um pelo outro. */
export async function migrate(pool: pg.Pool): Promise<void> {
  const files = (await readdir(MIGRATIONS)).filter((file) => file.endsWith(".sql")).sort();
  await inTransaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK]);
    await client.query("CREATE TABLE IF NOT EXISTS migrations (file text PRIMARY KEY)");
    const { rows } = await client.query<{ file: string }>("SELECT file FROM migrations");
    const applied = new Set(rows.map(({ file }) => file));
    for (const file of files.filter((name) => !applied.has(name))) {
      await client.query(await readFile(new URL(file, MIGRATIONS), "utf8"));
      await client.query("INSERT INTO migrations VALUES ($1)", [file]);
    }
  });
}
