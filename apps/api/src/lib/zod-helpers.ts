import { z } from 'zod';

/**
 * Schema for a comma-separated string (e.g. an env var such as `a, b,,c`) parsed into a list:
 * entries are trimmed and empty entries dropped. Add further rules with `.pipe()` at the call site,
 * e.g. `.pipe(z.array(z.string()).min(1))`.
 *
 * @returns A schema that accepts a string and outputs `string[]`; a missing value fails with "is required".
 */
export function commaSeparatedList() {
  return z.string({ error: 'is required' }).transform((value) =>
    value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean),
  );
}
