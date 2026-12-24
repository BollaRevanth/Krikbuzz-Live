import { z } from 'zod';
import { HttpError } from './errorHandler.js';

export function validate(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError(400, result.error.issues.map(issue => issue.message).join(', '));
  return result.data;
}

export const sequence = z.string().regex(/^\d+$/, 'since must be a non-negative integer')
  .transform(Number).pipe(z.int().nonnegative());

export const matchId = z.string().regex(/^[a-z0-9_-]{1,64}$/i, 'Invalid match ID');
export const storedText = z.string().regex(/^[^\u0000]*$/, 'Text contains an invalid character');
