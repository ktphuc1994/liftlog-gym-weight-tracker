import { Pool } from 'pg';
import { createLogger } from '../lib/logger.js';
import { createDb } from './client.js';

jest.mock('pg', () => ({
  Pool: jest.fn(),
  // drizzle-orm reads `pg.types` when it is imported.
  types: { getTypeParser: jest.fn(), builtins: {} },
}));
jest.mock('../lib/logger.js', () => ({ createLogger: jest.fn() }));

describe('createDb', () => {
  const url = 'postgres://user:s3cret@db.invalid:5432/test';
  const end = jest.fn();
  const on = jest.fn();
  const error = jest.fn();

  beforeEach(() => {
    end.mockResolvedValue(undefined);
    jest.mocked(Pool).mockImplementation(() => ({ end, on }) as unknown as Pool);
    jest
      .mocked(createLogger)
      .mockReturnValue({ error } as unknown as ReturnType<typeof createLogger>);
  });

  it('creates one pool from the URL without ending it', () => {
    const handle = createDb(url);

    expect(Pool).toHaveBeenCalledTimes(1);
    expect(Pool).toHaveBeenCalledWith({ connectionString: url });
    expect(handle.db).toBeDefined();
    expect(end).not.toHaveBeenCalled();
  });

  it('ends the pool on close', async () => {
    await createDb(url).close();

    expect(end).toHaveBeenCalledTimes(1);
  });

  it('logs an idle connection error without the attached client', () => {
    createDb(url);
    const [event, listener] = on.mock.calls[0] as [string, (err: Error) => void];

    listener(Object.assign(new Error('terminated'), { code: '57P01', client: { url } }));

    expect(event).toBe('error');
    expect(error).toHaveBeenCalledWith(
      { code: '57P01', reason: 'terminated' },
      'idle database connection failed',
    );
  });
});
