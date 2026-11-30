/**
 * The pool limits `createPrismaClient` applies, asked of a real server.
 *
 * What is asserted is what the database reports, not what the options object
 * says: a limit that is configured and never sent is the usual way for a
 * timeout to exist only in the code that was supposed to set it.
 */
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../../packages/db/src";

const clients: ReturnType<typeof createPrismaClient>[] = [];
function client(options?: Parameters<typeof createPrismaClient>[1]) {
  const created = createPrismaClient(process.env.DATABASE_URL!, options);
  clients.push(created);
  return created;
}

afterAll(async () => {
  await Promise.all(clients.map((created) => created.$disconnect()));
});

async function statementTimeout(db: ReturnType<typeof createPrismaClient>) {
  const rows = await db.$queryRawUnsafe<{ statement_timeout: string }[]>(
    "show statement_timeout",
  );
  return rows[0]?.statement_timeout;
}

describe("createPrismaClient", () => {
  it("serves a one-argument caller with a 30 second statement timeout", async () => {
    expect(await statementTimeout(client())).toBe("30s");
  });

  it("applies the statement timeout it is given", async () => {
    expect(
      await statementTimeout(client({ statementTimeoutMillis: 2_000 })),
    ).toBe("2s");
  });

  it("cancels a statement that runs past its limit", async () => {
    const db = client({ statementTimeoutMillis: 300 });
    await expect(db.$queryRawUnsafe("select pg_sleep(5)")).rejects.toThrow();
    // The pool is still usable afterwards.
    await expect(db.$queryRawUnsafe("select 1 as ok")).resolves.toEqual([
      { ok: 1 },
    ]);
  });

  it("sends no timeout when told 0, for a host behind a pooler", async () => {
    expect(await statementTimeout(client({ statementTimeoutMillis: 0 }))).toBe(
      "0",
    );
  });
});
