import type pg from "pg";
import {
  type Devices,
  digest,
  IDLE_DAYS,
  newCode,
  newToken,
  PAIRING_MINUTES,
} from "../../devices/devices.ts";
import { inTransaction } from "./database.ts";

const IS_ACTIVE = `last_used_at > now() - interval '${IDLE_DAYS} days'`;

async function openPairing(database: pg.Pool | pg.PoolClient): Promise<string> {
  const code = newCode();
  await database.query(
    `INSERT INTO pairing (code_hash, expires_at) VALUES ($1, now() + interval '${PAIRING_MINUTES} minutes')
     ON CONFLICT (only_one) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at`,
    [digest(code)],
  );
  return code;
}

export function databaseDevices(pool: pg.Pool): Devices {
  return {
    openPairing: () => openPairing(pool),

    openPairingFrom(token) {
      return inTransaction(pool, async (client) => {
        // Segura o aparelho até o código estar gravado: um cancelamento ao mesmo tempo espera e apaga os dois.
        const { rowCount } = await client.query(
          `SELECT 1 FROM devices WHERE token_hash = $1 AND ${IS_ACTIVE} FOR SHARE`,
          [digest(token)],
        );
        return rowCount === 1 ? openPairing(client) : null;
      });
    },

    pair(code, name) {
      return inTransaction(pool, async (client) => {
        // Conferir e gastar o código é um comando só: ao mesmo tempo, apenas uma tentativa apaga a linha.
        const { rowCount } = await client.query(
          "DELETE FROM pairing WHERE code_hash = $1 AND expires_at > now()",
          [digest(code)],
        );
        if (rowCount !== 1) return null;
        const token = newToken();
        await client.query("INSERT INTO devices (name, token_hash) VALUES ($1, $2)", [name, digest(token)]);
        return token;
      });
    },

    async authenticate(token) {
      const { rowCount } = await pool.query(
        `UPDATE devices SET last_used_at = now() WHERE token_hash = $1 AND ${IS_ACTIVE}`,
        [digest(token)],
      );
      return rowCount === 1;
    },

    async list() {
      const { rows } = await pool.query<{ id: string; name: string; paired_at: Date; last_used_at: Date }>(
        `SELECT id, name, paired_at, last_used_at FROM devices WHERE ${IS_ACTIVE} ORDER BY paired_at, id`,
      );
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        pairedAt: row.paired_at.toISOString(),
        lastUsedAt: row.last_used_at.toISOString(),
      }));
    },

    remove(id) {
      return inTransaction(pool, async (client) => {
        // Comparado como texto: um id digitado errado é "não encontrado", e não erro do banco de dados.
        const { rowCount } = await client.query("DELETE FROM devices WHERE id::text = $1", [id]);
        if (rowCount !== 1) return false;
        await client.query("DELETE FROM pairing");
        return true;
      });
    },
  };
}
