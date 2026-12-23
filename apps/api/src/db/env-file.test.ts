import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readDatabaseUrl } from './env-file.js';

describe('readDatabaseUrl', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'liftlog-env-'));
    jest.spyOn(process, 'cwd').mockReturnValue(dir);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const write = (content: string, name = '.env'): void => writeFileSync(join(dir, name), content);

  const errorOf = (name = '.env'): string => {
    try {
      readDatabaseUrl(name);
    } catch (err) {
      return (err as Error).message;
    }
    throw new Error('expected readDatabaseUrl to throw');
  };

  it.each(['postgres://u:p@localhost:5432/db', 'postgresql://u:p@localhost/db'])(
    'returns %s from the file',
    (url) => {
      write(`# comment\nOTHER=1\nDATABASE_URL="${url}"\n`);

      expect(readDatabaseUrl('.env')).toBe(url);
    },
  );

  it('reads only the named file', () => {
    write('DATABASE_URL=postgres://local/db\n');
    write('DATABASE_URL=postgres://vps/db\n', '.env.vps');

    expect(readDatabaseUrl('.env.vps')).toBe('postgres://vps/db');
  });

  it('throws naming a missing file, without falling back to .env', () => {
    write('DATABASE_URL=postgres://local/db\n');

    expect(errorOf('.env.vps')).toContain(join(dir, '.env.vps'));
  });

  it.each([
    ['no DATABASE_URL', 'OTHER=1\n'],
    ['an empty value', 'DATABASE_URL=\n'],
  ])('throws for a file with %s', (_label, content) => {
    write(content);

    expect(errorOf()).toContain(`missing or empty in ${join(dir, '.env')}`);
  });

  it('throws for a non-Postgres URL without echoing the value', () => {
    write('DATABASE_URL=mysql://user:s3cret@host/db\n');

    const message = errorOf();

    expect(message).toContain(join(dir, '.env'));
    expect(message).not.toContain('s3cret');
  });

  it('ignores DATABASE_URL from the shell environment', () => {
    const original = process.env['DATABASE_URL'];
    process.env['DATABASE_URL'] = 'postgres://shell/db';
    try {
      write('OTHER=1\n');
      expect(errorOf()).toContain('missing or empty');

      write('DATABASE_URL=postgres://file/db\n');
      expect(readDatabaseUrl('.env')).toBe('postgres://file/db');
    } finally {
      if (original === undefined) delete process.env['DATABASE_URL'];
      else process.env['DATABASE_URL'] = original;
    }
  });
});
