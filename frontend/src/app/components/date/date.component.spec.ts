import { TestBed, ComponentFixture } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DateComponent } from './date.component';

describe('DateComponent', () => {
  let fixture: ComponentFixture<DateComponent>;
  let emitted: (Date | undefined)[];

  const inputs = () =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('input'),
    ) as HTMLInputElement[];
  const values = () => inputs().map((i) => i.value);
  const buttons = () =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ) as HTMLButtonElement[];

  function enter(index: number, value: string) {
    inputs()[index].value = value;
    inputs()[index].dispatchEvent(new Event('input'));
  }

  function enterAll(y: string, mo: string, d: string, h: string, mi: string) {
    [y, mo, d, h, mi].forEach((v, i) => enter(i, v));
  }

  function setDate(date: Date | undefined) {
    fixture.componentInstance.date = date;
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    TestBed.configureTestingModule({
      imports: [CommonModule, DateComponent],
      schemas: [NO_ERRORS_SCHEMA],
    })
      // children are stubbed out by NO_ERRORS_SCHEMA before; keep the component's own imports out
      .overrideComponent(DateComponent, { set: { imports: [CommonModule], schemas: [NO_ERRORS_SCHEMA] } });
    fixture = TestBed.createComponent(DateComponent);
    emitted = [];
    fixture.componentInstance.dateEvent.subscribe((d) => emitted.push(d));
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('showing a date', () => {
    it('splits the date into zero padded fields', () => {
      setDate(new Date(2025, 2, 4, 9, 5));
      expect(values()).toEqual(['2025', '03', '04', '09', '05']);
      expect(fixture.componentInstance.dateString).toBe('2025-03-04 09:05');
    });

    it('shows two digit values unpadded', () => {
      setDate(new Date(2025, 11, 31, 23, 59));
      expect(values()).toEqual(['2025', '12', '31', '23', '59']);
    });

    it('accepts an ISO string as date', () => {
      setDate(new Date(2025, 0, 2, 3, 4).toISOString() as unknown as Date);
      expect(values()).toEqual(['2025', '01', '02', '03', '04']);
    });

    it('empties all fields for undefined', () => {
      setDate(new Date(2025, 2, 4, 9, 5));
      setDate(undefined);
      expect(values()).toEqual(['', '', '', '', '']);
      expect(fixture.componentInstance.dateString).toBe('');
    });

    it('does not emit when the date is set from outside', () => {
      setDate(new Date(2025, 2, 4, 9, 5));
      expect(emitted).toEqual([]);
    });
  });

  describe('typing a date', () => {
    it('emits the date once all five fields hold a valid value', () => {
      enterAll('2025', '3', '4', '9', '5');
      expect(emitted.length).toBe(1);
      expect(emitted[0]).toEqual(new Date(2025, 2, 4, 9, 5));
    });

    it('does not emit while a field is still empty', () => {
      enter(0, '2025');
      enter(1, '3');
      enter(2, '4');
      enter(3, '9');
      expect(emitted).toEqual([]);
    });

    it.each([
      ['year below 1000', ['999', '3', '4', '9', '5']],
      ['year above 9999', ['10000', '3', '4', '9', '5']],
      ['month 0', ['2025', '0', '4', '9', '5']],
      ['month 13', ['2025', '13', '4', '9', '5']],
      ['day 0', ['2025', '3', '0', '9', '5']],
      ['day 32', ['2025', '3', '32', '9', '5']],
      ['hour 24', ['2025', '3', '4', '24', '5']],
      ['hour -1', ['2025', '3', '4', '-1', '5']],
      ['minute 60', ['2025', '3', '4', '9', '60']],
    ])('does not emit for %s', (_name, v) => {
      const [y, mo, d, h, mi] = v as string[];
      enterAll(y, mo, d, h, mi);
      expect(emitted).toEqual([]);
    });

    it('accepts the boundaries 1000-12-31 00:00 and 9999-01-01 23:59', () => {
      enterAll('1000', '12', '31', '0', '0');
      expect(emitted.at(-1)).toEqual(new Date(1000, 11, 31, 0, 0));
      enterAll('9999', '1', '1', '23', '59');
      expect(emitted.at(-1)).toEqual(new Date(9999, 0, 1, 23, 59));
    });

    it('does not emit again for the date that was just set from outside', () => {
      setDate(new Date(2025, 2, 4, 9, 5));
      enter(4, '05');
      expect(emitted).toEqual([]);
    });

    it('emits when one field of a shown date is changed', () => {
      setDate(new Date(2025, 2, 4, 9, 5));
      enter(2, '20');
      expect(emitted.length).toBe(1);
      expect(emitted[0]).toEqual(new Date(2025, 2, 20, 9, 5));
    });
  });

  describe('buttons', () => {
    it('today emits today at noon and shows it', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2025, 5, 15, 8, 30, 45));
      try {
        buttons()[0].click();
        fixture.detectChanges();
      } finally {
        vi.useRealTimers();
      }
      expect(emitted.length).toBe(1);
      expect(emitted[0]).toEqual(new Date(2025, 5, 15, 12, 0, 0, 0));
      expect(values()).toEqual(['2025', '06', '15', '12', '00']);
    });

    it('clear empties the fields and emits undefined', () => {
      setDate(new Date(2025, 2, 4, 9, 5));
      buttons()[1].click();
      fixture.detectChanges();
      expect(values()).toEqual(['', '', '', '', '']);
      expect(emitted).toEqual([undefined]);
    });
  });

  describe('disabled', () => {
    it('disables all fields and hides the buttons', () => {
      fixture.componentInstance.disabled = true;
      fixture.detectChanges();
      expect(inputs().every((i) => i.disabled)).toBe(true);
      expect(buttons().length).toBe(0);
    });

    it('is enabled with buttons by default', () => {
      expect(inputs().every((i) => !i.disabled)).toBe(true);
      expect(buttons().length).toBe(2);
    });
  });
});
