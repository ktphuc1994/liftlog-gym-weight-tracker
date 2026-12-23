import { z } from 'zod';
import { commaSeparatedList } from './zod-helpers.js';

describe('commaSeparatedList', () => {
  it('splits on commas, trims entries and drops empty ones', () => {
    expect(commaSeparatedList().parse(' a , b ,, c, ')).toEqual(['a', 'b', 'c']);
  });

  it('returns an empty list for a string with no entries', () => {
    expect(commaSeparatedList().parse(' , ')).toEqual([]);
  });

  it('rejects a missing value with "is required"', () => {
    const result = commaSeparatedList().safeParse(undefined);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('is required');
  });

  it('accepts extra rules through pipe at the call site', () => {
    const atLeastOne = commaSeparatedList().pipe(z.array(z.string()).min(1, 'empty'));
    expect(atLeastOne.parse('x')).toEqual(['x']);
    expect(atLeastOne.safeParse(' , ').error?.issues[0]?.message).toBe('empty');
  });
});
