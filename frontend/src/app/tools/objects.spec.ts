import {Objects} from './objects';

describe('Objects', () => {
  it('isNull / isNotNull treat only null and undefined as null', () => {
    expect(Objects.isNull(null)).toBe(true);
    expect(Objects.isNull(undefined)).toBe(true);
    expect(Objects.isNull(0)).toBe(false);
    expect(Objects.isNull('')).toBe(false);
    expect(Objects.isNull(false)).toBe(false);
    expect(Objects.isNotNull(0)).toBe(true);
    expect(Objects.isNotNull(null)).toBe(false);
  });

  it('ifNull falls back only for null/undefined', () => {
    expect(Objects.ifNull(undefined, 5)).toBe(5);
    expect(Objects.ifNull(null, 5)).toBe(5);
    expect(Objects.ifNull(0, 5)).toBe(0);
    expect(Objects.ifNull('', 'x')).toBe('');
  });

  it('isEqual compares deeply', () => {
    expect(Objects.isEqual({a: [1, {b: 2}]}, {a: [1, {b: 2}]})).toBe(true);
    expect(Objects.isEqual({a: [1, {b: 2}]}, {a: [1, {b: 3}]})).toBe(false);
  });

  it('toNumber parses numbers and gives undefined for null and non-numbers', () => {
    expect(Objects.toNumber('42')).toBe(42);
    expect(Objects.toNumber(3.5)).toBe(3.5);
    expect(Objects.toNumber('abc')).toBeUndefined();
    expect(Objects.toNumber(null)).toBeUndefined();
    expect(Objects.toNumber(undefined)).toBeUndefined();
  });

  it('isEmpty is true for null, undefined and blank strings', () => {
    expect(Objects.isEmpty(undefined)).toBe(true);
    expect(Objects.isEmpty('')).toBe(true);
    expect(Objects.isEmpty('   ')).toBe(true);
    expect(Objects.isEmpty(' a ')).toBe(false);
  });

  it('stripSortPrefix removes a leading "[n] " and nothing else', () => {
    expect(Objects.stripSortPrefix('[1] Sort by name')).toBe('Sort by name');
    expect(Objects.stripSortPrefix('[10] [x] y')).toBe('[x] y');
    expect(Objects.stripSortPrefix('No prefix')).toBe('No prefix');
    expect(Objects.stripSortPrefix('Name [1] x')).toBe('Name [1] x');
    expect(Objects.stripSortPrefix('[1]no space')).toBe('[1]no space');
    expect(Objects.stripSortPrefix(undefined)).toBe('');
    expect(Objects.stripSortPrefix('')).toBe('');
  });

  it('shuffle keeps all elements without changing the input', () => {
    const input = [1, 2, 3, 4, 5, 6];
    const result = Objects.shuffle(input);
    expect([...result].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(input).toEqual([1, 2, 3, 4, 5, 6]);
    expect(Objects.shuffle([])).toEqual([]);
  });

  it('random is in [0, 1)', () => {
    for (let i = 0; i < 50; i++) {
      const r = Objects.random();
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThan(1);
    }
  });
});
