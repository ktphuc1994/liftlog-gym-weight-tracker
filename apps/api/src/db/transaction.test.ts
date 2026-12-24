import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { AppError, DbError } from '../errors/index.js';
import { runInTransaction } from './transaction.js';

/** A database on a mocked `pg` client; the statement matching `failing` rejects. */
function setup(failing?: string) {
  const statements: string[] = [];
  const query = jest.fn(async (config: { text: string }) => {
    statements.push(config.text);
    if (config.text === failing) {
      throw Object.assign(new Error('SECRET-MESSAGE'), { code: '40001' });
    }
    return { rows: [] };
  });
  const client = { query } as unknown as NonNullable<Parameters<typeof drizzle>[0]>;
  return { db: drizzle({ client: client as never }), statements };
}

describe('runInTransaction', () => {
  it('commits and returns the result', async () => {
    const { db, statements } = setup();

    await expect(
      runInTransaction(db, async (tx) => {
        await tx.execute(sql`select 1`);
        return 'done';
      }),
    ).resolves.toBe('done');
    expect(statements).toEqual(['begin', 'select 1', 'commit']);
  });

  it.each(['begin', 'select 1', 'commit'])('rejects with a DbError when %s fails', async (text) => {
    const { db } = setup(text);

    const run = runInTransaction(db, async (tx) => tx.execute(sql`select 1`));

    await expect(run).rejects.toBeInstanceOf(DbError);
    await expect(run).rejects.toMatchObject({ code: '40001', query: text });
  });

  it('rolls back and passes any other error on unchanged', async () => {
    const { db, statements } = setup();
    const error = new AppError(401, 'UNAUTHENTICATED', 'no');

    await expect(
      runInTransaction(db, async () => {
        throw error;
      }),
    ).rejects.toBe(error);
    expect(statements).toEqual(['begin', 'rollback']);
  });
});
