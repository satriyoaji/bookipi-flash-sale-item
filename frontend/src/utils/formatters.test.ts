import { describe, it, expect } from 'vitest';
import { diffToParts, pad2, cn } from './formatters';

describe('formatters', () => {
  it('pads single digits to two characters', () => {
    expect(pad2(3)).toBe('03');
    expect(pad2(42)).toBe('42');
  });

  it('computes time parts and clamps negatives to zero', () => {
    const base = new Date('2030-01-01T00:00:00Z').getTime();
    const target = new Date('2030-01-01T01:02:03Z').toISOString();
    const parts = diffToParts(target, base);
    expect(parts.hours).toBe(1);
    expect(parts.minutes).toBe(2);
    expect(parts.seconds).toBe(3);

    const past = diffToParts('2020-01-01T00:00:00Z', base);
    expect(past.totalMs).toBe(0);
  });

  it('merges class names and dedupes tailwind conflicts', () => {
    expect(cn('px-2', 'px-4')).toBe('px-4');
    expect(cn('text-fg', false && 'hidden', 'font-bold')).toBe('text-fg font-bold');
  });
});
