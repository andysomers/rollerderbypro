import { SkaterState } from './skater.state';
import { Action } from '../../models/action';
import { League } from '../../models/league';
import { Team } from '../../models/team';
import { Skater } from '../../models/skater';

const league: League = { id: 1, displayName: 'Rose City' };
const team: Team = { id: 10, leagueId: 1, displayName: 'Thorns' };
const skater: Skater = {
  id: 5,
  teamId: 10,
  derbyName: 'Rosie',
  derbyNumber: '42',
  isActive: false,
  isJammer: true,
  isCaptain: true,
  isPivot: false,
};

describe('SkaterState', () => {
  describe('actions', () => {
    it('canEdit and canDelete come from the allowed actions, independently', () => {
      const edit = SkaterState.create().refresh(league, team, skater, [Action.EDIT]);
      expect([edit.canEdit, edit.canDelete]).toEqual([true, false]);
      const del = SkaterState.create().refresh(league, team, skater, [Action.DELETE]);
      expect([del.canEdit, del.canDelete]).toEqual([false, true]);
    });

    it('canAddAnother is offered only for a new skater and only with edit', () => {
      expect(SkaterState.create().refresh(league, team, undefined, [Action.EDIT]).canAddAnother).toBe(true);
      expect(SkaterState.create().refresh(league, team, skater, [Action.EDIT]).canAddAnother).toBe(false);
      expect(SkaterState.create().refresh(league, team, undefined, [Action.READ]).canAddAnother).toBe(false);
    });
  });

  describe('refresh', () => {
    it('loads every field of an existing skater, clean and valid', () => {
      const state = SkaterState.create().refresh(league, team, skater, [Action.EDIT]);
      expect(state.data.derbyName).toBe('Rosie');
      expect(state.data.derbyNumber).toBe('42');
      expect(state.data.isActive).toBe(false);
      expect(state.data.isJammer).toBe(true);
      expect(state.data.isCaptain).toBe(true);
      expect(state.data.isPivot).toBe(false);
      expect(state.data.dirty).toBe(false);
      expect(state.data.valid).toBe(true);
      expect(state.data.loading).toBe(false);
      expect(state.canSave).toBe(false);
    });

    it('a new skater starts active, with no position flags, empty fields and cannot be saved', () => {
      const state = SkaterState.create().refresh(league, team, undefined, [Action.EDIT]);
      expect(state.data.isActive).toBe(true);
      expect([state.data.isJammer, state.data.isCaptain, state.data.isPivot]).toEqual([false, false, false]);
      expect(state.data.derbyName).toBe('');
      expect(state.data.derbyNumber).toBe('');
      expect(state.data.valid).toBe(false);
      expect(state.canSave).toBe(false);
    });

    it('accepts a skater whose number is 0', () => {
      const state = SkaterState.create().refresh(league, team, { ...skater, derbyNumber: '0' }, []);
      expect(state.data.derbyNumber).toBe('0');
      expect(state.data.valid).toBe(true);
    });
  });

  describe('derby name validation', () => {
    const edited = (name: string) => SkaterState.create().refresh(league, team, skater, [Action.EDIT]).withDerbyName(name);

    it('requires a name', () => {
      expect(edited('').data.derbyNameError).toBe('Derby name is required');
      expect(edited('').canSave).toBe(false);
    });

    it('requires at least 3 characters', () => {
      expect(edited('ab').data.derbyNameError).toBe('Derby name must be at least 3 characters');
      expect(edited('ab').canSave).toBe(false);
    });

    it('accepts 3 characters and allows saving', () => {
      const state = edited('Abc');
      expect(state.data.derbyNameError).toBe('');
      expect(state.data.dirty).toBe(true);
      expect(state.canSave).toBe(true);
    });
  });

  describe('derby number validation', () => {
    const edited = (value: string) =>
      SkaterState.create().refresh(league, team, skater, [Action.EDIT]).withDerbyNumber(value);

    it('requires a number', () => {
      expect(edited('').data.derbyNumberError).toBe('Derby number is required');
      expect(edited('').canSave).toBe(false);
    });

    it('rejects letters', () => {
      expect(edited('4a').data.derbyNumberError).toBe('Derby number must only contain numbers');
      expect(edited('abc').canSave).toBe(false);
    });

    it('accepts digits, also with a leading zero', () => {
      for (const value of ['7', '007', '1234']) {
        const state = edited(value);
        expect(state.data.derbyNumberError).toBe('');
        expect(state.canSave).toBe(true);
      }
    });

    it('reports name and number errors together and blocks the save on either', () => {
      const state = edited('x').withDerbyName('');
      expect(state.data.derbyNameError).toBe('Derby name is required');
      expect(state.data.derbyNumberError).toBe('Derby number must only contain numbers');
      expect(state.data.valid).toBe(false);
      const fixedName = state.withDerbyName('Rosie');
      expect(fixedName.data.derbyNameError).toBe('');
      expect(fixedName.canSave).toBe(false);
    });
  });

  describe('flags', () => {
    const base = () => SkaterState.create().refresh(league, team, skater, [Action.EDIT]);

    it('each flag changes only itself and marks the form dirty', () => {
      const active = base().withIsActive(true);
      expect([active.data.isActive, active.data.isJammer, active.data.isCaptain, active.data.isPivot]).toEqual([true, true, true, false]);
      const jammer = base().withIsJammer(false);
      expect([jammer.data.isActive, jammer.data.isJammer, jammer.data.isCaptain, jammer.data.isPivot]).toEqual([false, false, true, false]);
      const captain = base().withIsCaptain(false);
      expect([captain.data.isJammer, captain.data.isCaptain]).toEqual([true, false]);
      const pivot = base().withIsPivot(true);
      expect([pivot.data.isJammer, pivot.data.isPivot]).toEqual([true, true]);
      for (const s of [active, jammer, captain, pivot]) {
        expect(s.data.dirty).toBe(true);
        expect(s.canSave).toBe(true);
      }
    });

    it('an invalid name keeps blocking the save after a flag change', () => {
      expect(base().withDerbyName('ab').withIsPivot(true).canSave).toBe(false);
    });
  });

  it('withQueryIds and withLoading set only their values', () => {
    const state = SkaterState.create().refresh(league, team, skater, []).withQueryIds(1, 10, 5).withLoading(true);
    expect([state.data.leagueId, state.data.teamId, state.data.skaterId, state.data.loading]).toEqual([1, 10, 5, true]);
    expect(state.data.derbyName).toBe('Rosie');
  });
});
