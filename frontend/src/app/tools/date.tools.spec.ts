import {DateTools} from './date.tools';

describe('DateTools', () => {
  describe('fromUtcString', () => {
    const expected = new Date(Date.UTC(2024, 2, 5, 10, 20, 30));

    it('reads a space-separated timestamp as UTC', () => {
      expect(DateTools.fromUtcString('2024-03-05 10:20:30')).toEqual(expected);
    });

    it('reads a T-separated timestamp without zone as UTC', () => {
      expect(DateTools.fromUtcString('2024-03-05T10:20:30')).toEqual(expected);
    });

    it('keeps a timestamp that already ends in Z', () => {
      expect(DateTools.fromUtcString('2024-03-05T10:20:30Z')).toEqual(expected);
      expect(DateTools.fromUtcString('2024-03-05 10:20:30Z')).toEqual(expected);
    });

    it('returns undefined for undefined', () => {
      expect(DateTools.fromUtcString(undefined)).toBeUndefined();
    });
  });

  describe('toUtcString', () => {
    it('formats as ISO 8601 UTC with milliseconds', () => {
      expect(DateTools.toUtcString(new Date(Date.UTC(2024, 2, 5, 10, 20, 30)))).toBe('2024-03-05T10:20:30.000Z');
    });

    it('returns undefined for undefined', () => {
      expect(DateTools.toUtcString(undefined)).toBeUndefined();
    });

    it('round-trips with fromUtcString', () => {
      const date = new Date(Date.UTC(2023, 11, 31, 23, 59, 59));
      expect(DateTools.fromUtcString(DateTools.toUtcString(date))).toEqual(date);
    });
  });

  describe('toMonthYear', () => {
    it('combines the month name and year', () => {
      expect(DateTools.toMonthYear(new Date(2024, 0, 15))).toBe('January 2024');
      expect(DateTools.toMonthYear(new Date(2023, 11, 31))).toBe('December 2023');
    });

    it('is empty for undefined', () => {
      expect(DateTools.toMonthYear(undefined)).toBe('');
    });
  });

  describe('toMonthName', () => {
    it('names all twelve months by zero-based index', () => {
      const names = [];
      for (let m = 0; m < 12; m++) {
        names.push(DateTools.toMonthName(m));
      }
      expect(names).toEqual([
        'January',
        'February',
        'March',
        'April',
        'May',
        'June',
        'July',
        'August',
        'September',
        'October',
        'November',
        'December'
      ]);
    });

    it('is empty out of range', () => {
      expect(DateTools.toMonthName(-1)).toBe('');
      expect(DateTools.toMonthName(12)).toBe('');
    });
  });
});
