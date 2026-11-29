import { describe, expect, it } from 'vitest';
import { canOperateMatch, formatScore, scoreFromMatch } from './matches';

describe('match operations', () => {
  it('only allows valid status transitions', () => {
    expect(canOperateMatch('scheduled', 'start')).toBe(true);
    expect(canOperateMatch('scheduled', 'complete')).toBe(false);
    expect(canOperateMatch('live', 'score')).toBe(true);
    expect(canOperateMatch('live', 'complete')).toBe(true);
    expect(canOperateMatch('completed', 'start')).toBe(false);
    expect(canOperateMatch('cancelled', 'score')).toBe(false);
  });

  it('formats scores for public and operator views', () => {
    expect(formatScore({ scoreA: null, scoreB: null })).toBe('– : –');
    expect(formatScore({ scoreA: 0, scoreB: 2 })).toBe('0 : 2');
    expect(scoreFromMatch({ scoreA: null, scoreB: 3 })).toEqual({ scoreA: 0, scoreB: 3 });
  });
});
