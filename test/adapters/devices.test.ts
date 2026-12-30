import assert from "node:assert/strict";
import { test } from "node:test";
import { databaseDevices } from "../../src/adapters/database/devices.ts";
import { isToken } from "../../src/devices/devices.ts";
import { testDatabase } from "../support/database.ts";

test("o código vira a chave do aparelho uma única vez", async (context) => {
  const devices = databaseDevices(await testDatabase(context));
  const code = await devices.openPairing();
  const token = (await devices.pair(code, "iPhone")) ?? assert.fail();
  assert.ok(isToken(token));
  assert.equal(await devices.authenticate(token), true);
  assert.equal(await devices.pair(code, "Outro"), null);
  assert.deepEqual(
    (await devices.list()).map(({ name }) => name),
    ["iPhone"],
  );
});

test("o mesmo código usado ao mesmo tempo pareia um só aparelho", async (context) => {
  const pool = await testDatabase(context);
  const devices = databaseDevices(pool);
  // Com as conexões já abertas, as tentativas chegam juntas. Sem isso, a primeira termina antes de as outras começarem.
  await Promise.all(Array.from({ length: 5 }, () => pool.query("SELECT pg_sleep(0.05)")));
  const code = await devices.openPairing();
  const tokens = await Promise.all(Array.from({ length: 10 }, () => devices.pair(code, "iPhone")));
  assert.equal(tokens.filter((token) => token !== null).length, 1);
  assert.equal((await devices.list()).length, 1);
});

test("errar não impede quem tem o código certo", async (context) => {
  const devices = databaseDevices(await testDatabase(context));
  const code = await devices.openPairing();
  await Promise.all(Array.from({ length: 50 }, () => devices.pair("ERRADO", "x")));
  assert.ok(await devices.pair(code, "iPhone"));
});

test("código vencido não serve, e um novo cancela o anterior", async (context) => {
  const pool = await testDatabase(context);
  const devices = databaseDevices(pool);
  const old = await devices.openPairing();
  const current = await devices.openPairing();
  assert.equal(await devices.pair(old, "iPhone"), null);
  await pool.query("UPDATE pairing SET expires_at = now()");
  assert.equal(await devices.pair(current, "iPhone"), null);
});

test("a chave vence após 90 dias sem uso, e cada uso renova o prazo", async (context) => {
  const pool = await testDatabase(context);
  const devices = databaseDevices(pool);
  const token = (await devices.pair(await devices.openPairing(), "iPhone")) ?? assert.fail();
  const idle = (days: number) =>
    pool.query("UPDATE devices SET last_used_at = now() - $1 * interval '1 day'", [days]);
  await idle(89);
  assert.equal(await devices.authenticate(token), true);
  await idle(1);
  assert.equal(await devices.authenticate(token), true);
  await idle(91);
  assert.equal(await devices.authenticate(token), false);
  assert.deepEqual(await devices.list(), []);
});

test("cancelar um aparelho não afeta o outro", async (context) => {
  const devices = databaseDevices(await testDatabase(context));
  const lost = (await devices.pair(await devices.openPairing(), "Perdido")) ?? assert.fail();
  const kept = (await devices.pair(await devices.openPairing(), "Atual")) ?? assert.fail();
  const { id } = (await devices.list()).find(({ name }) => name === "Perdido") ?? assert.fail();
  assert.equal(await devices.remove(id), true);
  assert.equal(await devices.authenticate(lost), false);
  assert.equal(await devices.authenticate(kept), true);
  assert.equal(await devices.remove(id), false);
  assert.equal(await devices.remove("' OR 1=1"), false);
});

test("cancelar um aparelho cancela o código que ele abriu, e ele não abre outro", async (context) => {
  const devices = databaseDevices(await testDatabase(context));
  const lost = (await devices.pair(await devices.openPairing(), "Perdido")) ?? assert.fail();
  const code = (await devices.openPairingFrom(lost)) ?? assert.fail();
  const [{ id } = assert.fail()] = await devices.list();
  await devices.remove(id);
  assert.equal(await devices.pair(code, "De volta"), null);
  assert.equal(await devices.openPairingFrom(lost), null);
});

test("pedir um código no instante do cancelamento não deixa nenhum aberto", async (context) => {
  const pool = await testDatabase(context);
  const devices = databaseDevices(pool);
  for (let round = 0; round < 10; round += 1) {
    const lost = (await devices.pair(await devices.openPairing(), "Perdido")) ?? assert.fail();
    const [{ id } = assert.fail()] = await devices.list();
    const asking = Array.from({ length: 6 }, () => devices.openPairingFrom(lost));
    await Promise.all([...asking, devices.remove(id)]);
    const { rowCount } = await pool.query("SELECT 1 FROM pairing");
    assert.equal(rowCount, 0);
  }
});

test("nem o código nem a chave ficam escritos no banco de dados", async (context) => {
  const pool = await testDatabase(context);
  const devices = databaseDevices(pool);
  const token = (await devices.pair(await devices.openPairing(), "iPhone")) ?? assert.fail();
  const code = await devices.openPairing();
  const { rows } = await pool.query("SELECT d::text, p::text AS p FROM devices d, pairing p");
  const stored = JSON.stringify(rows);
  for (const secret of [token, code]) {
    assert.ok(!stored.includes(secret));
    assert.ok(!stored.includes(Buffer.from(secret).toString("hex")));
  }
});
