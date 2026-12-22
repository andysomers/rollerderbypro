import {PlanningCrewTotalsComponent} from './planning-crew-totals.component';
import {CrewTotal} from '../../models/planning/planning';

const total = (name: string, gamesWorked: number, extra: Partial<CrewTotal> = {}): CrewTotal => ({
  officialId: gamesWorked + 10,
  name,
  pronouns: '',
  gamesWorked,
  distinctPositions: 0,
  positions: [],
  gamesPerDay: {},
  applied: [],
  kinds: [],
  ...extra
});

describe('PlanningCrewTotalsComponent', () => {
  it('separates the officials who are planned from the applicants who are not planned yet', () => {
    const comp = new PlanningCrewTotalsComponent();
    comp.totals = [total('Quagga', 3), total('Denial', 0)];
    expect(comp.planned.map(t => t.name)).toEqual(['Quagga']);
    expect(comp.unplanned.map(t => t.name)).toEqual(['Denial']);
  });

  it('shows the games per day in date order', () => {
    const comp = new PlanningCrewTotalsComponent();
    expect(comp.days(total('Quagga', 3, {gamesPerDay: {'2026-04-12': 1, '2026-04-11': 2}}))).toBe('2 / 1');
  });

  it('uses the same key as the grid, so hovering a row highlights the cells', () => {
    const comp = new PlanningCrewTotalsComponent();
    expect(comp.keyOf(total('Quagga', 3, {officialId: 7}))).toBe('id:7');
    expect(comp.keyOf(total(' Typed In ', 1, {officialId: null}))).toBe('name:typed in');
  });
});
