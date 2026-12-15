import { UsersState } from './users.state';
import { User } from '../../models/user';

function user(id: number, overrides: Partial<User> = {}): User {
  return {
    id,
    username: 'user' + id,
    displayName: 'Name' + id,
    pronouns: '',
    administrator: false,
    skater: false,
    contactSafe: false,
    trainer: false,
    bench: false,
    ...overrides,
  };
}

describe('UsersState leagues', () => {
  const tenants: any[] = [{id: 1, name: 'Home League'}, {id: 2, name: 'Away League'}];
  const state = UsersState.create().withTenants(tenants);

  it('lists the leagues of a user and flags the active one', () => {
    expect(state.tenantEntries(user(1, {tenantIds: [1, 2], currentTenantId: 2}))).toEqual([
      {name: 'Home League', active: false},
      {name: 'Away League', active: true}
    ]);
  });

  it('says so when a user has no league', () => {
    expect(state.tenantNames(user(1, {tenantIds: []}))).toBe('No league');
    expect(state.tenantNames(user(1))).toBe('No league');
    expect(state.tenantEntries(user(1))).toEqual([]);
  });

  it('finds users by league name', () => {
    const found = state.refresh([user(1, {tenantIds: [1]}), user(2, {tenantIds: [2]})]).withSearch('away');
    expect(found.data.filteredUsers.map(u => u.id)).toEqual([2]);
  });
});

describe('UsersState', () => {
  describe('roleNames', () => {
    const state = UsersState.create();

    it('is empty for a user without roles', () => {
      expect(state.roleNames(user(1))).toBe('');
    });

    it('lists all roles in a fixed order', () => {
      const all = user(1, {administrator: true, skater: true, trainer: true, bench: true});
      expect(state.roleNames(all)).toBe('Administrator, Skater, Trainer, Bench');
    });

    it('marks a contact safe skater', () => {
      expect(state.roleNames(user(1, {skater: true, contactSafe: true}))).toBe('Skater (CS)');
    });

    it('ignores contact safe when the user is no skater', () => {
      expect(state.roleNames(user(1, {trainer: true, contactSafe: true}))).toBe('Trainer');
    });
  });

  describe('refresh and search', () => {
    const users = [
      user(1, {displayName: 'Jane Doe', username: 'jdoe', skater: true}),
      user(2, {displayName: 'Bob', username: 'bobby', trainer: true}),
      user(3, {displayName: 'Cleo', username: 'cleo', administrator: true}),
    ];

    it('starts loading and stops after refresh, showing all users', () => {
      expect(UsersState.create().data.loading).toBe(true);
      const state = UsersState.create().refresh(users);
      expect(state.data.loading).toBe(false);
      expect(state.data.filteredUsers).toEqual(users);
    });

    it('filters on display name, case-insensitive', () => {
      const state = UsersState.create().refresh(users).withSearch('JANE');
      expect(state.data.filteredUsers.map(u => u.id)).toEqual([1]);
    });

    it('filters on user name', () => {
      expect(UsersState.create().refresh(users).withSearch('bobby').data.filteredUsers.map(u => u.id)).toEqual([2]);
    });

    it('filters on role names', () => {
      expect(UsersState.create().refresh(users).withSearch('trainer').data.filteredUsers.map(u => u.id)).toEqual([2]);
      expect(UsersState.create().refresh(users).withSearch('administrator').data.filteredUsers.map(u => u.id)).toEqual([3]);
    });

    it('returns nothing when no user matches', () => {
      expect(UsersState.create().refresh(users).withSearch('zzz').data.filteredUsers).toEqual([]);
    });

    it('shows everyone again when the search is cleared', () => {
      const state = UsersState.create().refresh(users).withSearch('jane').withSearch(undefined);
      expect(state.data.filteredUsers).toEqual(users);
    });

    it('applies the active search to freshly loaded users', () => {
      const state = UsersState.create().withSearch('bob').refresh(users);
      expect(state.data.filteredUsers.map(u => u.id)).toEqual([2]);
    });

    it('withLoading changes only the loading flag', () => {
      const state = UsersState.create().refresh(users).withLoading(true);
      expect(state.data.loading).toBe(true);
      expect(state.data.filteredUsers).toEqual(users);
    });
  });
});
