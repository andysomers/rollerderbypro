import { UserState } from './user.state';
import { User } from '../../models/user';
import { Tenant } from '../../models/tenant';

function user(overrides: Partial<User> = {}): User {
  return {
    id: 5,
    username: 'jane',
    displayName: 'Jane Doe',
    pronouns: 'she/her',
    administrator: false,
    skater: true,
    contactSafe: false,
    trainer: false,
    bench: false,
    tenantIds: [1, 2],
    currentTenantId: 1,
    ...overrides,
  };
}

function tenant(id: number, name = 'T' + id): Tenant {
  return {id, name, shortName: '', description: '', primaryColor: '#ff3c93', secondaryColor: '#7d9ab2', logoData: ''};
}

describe('UserState', () => {
  describe('refresh', () => {
    it('copies the user into the form fields and stops loading', () => {
      const state = UserState.create().refresh(user({administrator: true, trainer: true, bench: true}));
      expect(state.data.userId).toBe(5);
      expect(state.data.username).toBe('jane');
      expect(state.data.displayName).toBe('Jane Doe');
      expect(state.data.pronouns).toBe('she/her');
      expect(state.data.isAdministrator).toBe(true);
      expect(state.data.isSkater).toBe(true);
      expect(state.data.isTrainer).toBe(true);
      expect(state.data.isBench).toBe(true);
      expect(state.data.selectedTenantIds).toEqual([1, 2]);
      expect(state.data.currentTenantId).toBe(1);
      expect(state.data.loading).toBe(false);
    });

    it('fills missing optional user fields with empty values', () => {
      const incomplete = {id: 9, username: 'x', displayName: 'Xavier'} as unknown as User;
      const state = UserState.create().refresh(incomplete);
      expect(state.data.pronouns).toBe('');
      expect(state.data.isSkater).toBe(false);
      expect(state.data.selectedTenantIds).toEqual([]);
      expect(state.data.currentTenantId).toBeNull();
    });

    it('is valid and not dirty for an existing user, so it cannot be saved yet', () => {
      const state = UserState.create().refresh(user());
      expect(state.data.valid).toBe(true);
      expect(state.dirty).toBe(false);
      expect(state.canSave).toBe(false);
    });

    it('flags an existing user without any role as invalid', () => {
      const state = UserState.create().refresh(user({skater: false}));
      expect(state.data.isRoleError).toBe('At least one role is required');
      expect(state.data.valid).toBe(false);
    });

    it('starts a new user (undefined) with the default tenant as only membership and current tenant', () => {
      const state = UserState.create().withAllTenants([tenant(3)], 3).refresh(undefined);
      expect(state.data.selectedTenantIds).toEqual([3]);
      expect(state.data.currentTenantId).toBe(3);
      expect(state.data.userId).toBeUndefined();
    });

    it('starts a new user without default tenant with no memberships', () => {
      const state = UserState.create().refresh(undefined);
      expect(state.data.selectedTenantIds).toEqual([]);
      expect(state.data.currentTenantId).toBeNull();
    });
  });

  describe('canDelete', () => {
    it('is false for a new user and true for an existing one', () => {
      expect(UserState.create().refresh(undefined).canDelete).toBe(false);
      expect(UserState.create().refresh(user()).canDelete).toBe(true);
    });
  });

  describe('display name validation', () => {
    const base = () => UserState.create().refresh(user());

    it('requires a display name once it was changed', () => {
      const state = base().withDisplayName('');
      expect(state.data.displayNameError).toBe('Display name is required');
      expect(state.data.valid).toBe(false);
      expect(state.canSave).toBe(false);
    });

    it('rejects two characters and accepts three', () => {
      expect(base().withDisplayName('Jo').data.displayNameError).toBe('Display name must be at least 3 characters');
      const ok = base().withDisplayName('Joe');
      expect(ok.data.displayNameError).toBe('');
      expect(ok.data.valid).toBe(true);
      expect(ok.canSave).toBe(true);
    });

    it('does not complain about a name that was not changed', () => {
      const state = UserState.create().refresh(user({displayName: 'Jo'})).withPronouns('they');
      expect(state.data.displayNameError).toBe('');
      expect(state.data.valid).toBe(true);
    });
  });

  describe('roles', () => {
    const base = () => UserState.create().refresh(user());

    it('requires at least one role', () => {
      const state = base().withIsSkater(false);
      expect(state.data.isRoleError).toBe('At least one role is required');
      expect(state.canSave).toBe(false);
    });

    it('accepts trainer or bench as the only role', () => {
      expect(base().withIsSkater(false).withIsTrainer(true).data.isRoleError).toBe('');
      expect(base().withIsSkater(false).withIsBench(true).data.isRoleError).toBe('');
    });

    it('clears contact safe when the skater role is removed', () => {
      const state = base().withIsContactSafe(true).withIsTrainer(true).withIsSkater(false);
      expect(state.data.isContactSafe).toBe(false);
      expect(state.data.isRoleError).toBe('');
    });

    it('keeps contact safe when the skater role is set', () => {
      const state = base().withIsContactSafe(true).withIsSkater(true);
      expect(state.data.isContactSafe).toBe(true);
      expect(state.data.valid).toBe(true);
    });

    it('rejects contact safe for a non-skater', () => {
      const state = UserState.create().refresh(user({skater: false, trainer: true})).withIsContactSafe(true);
      expect(state.data.isRoleError).toBe('Contact safe can only be set for skaters');
      expect(state.data.valid).toBe(false);
    });
  });

  describe('dirty tracking', () => {
    const base = () => UserState.create().refresh(user());

    it('flags each changed field and returns to clean when reverted', () => {
      expect(base().withPronouns('they/them').pronounsDirty).toBe(true);
      expect(base().withPronouns('they/them').withPronouns('she/her').dirty).toBe(false);
      expect(base().withIsContactSafe(true).isContactSafeDirty).toBe(true);
      expect(base().withIsTrainer(true).isTrainerDirty).toBe(true);
      expect(base().withIsBench(true).isBenchDirty).toBe(true);
      expect(base().withDisplayName('Janet').displayNameDirty).toBe(true);
    });

    it('treats the same memberships in another order as unchanged', () => {
      const state = base().withTenantToggle(1, false).withTenantToggle(2, false).withTenantToggle(2, true).withTenantToggle(1, true);
      expect(state.data.selectedTenantIds).toEqual([2, 1]);
      expect(state.tenantsDirty).toBe(false);
    });

    it('is dirty when memberships differ, even with equal count', () => {
      const state = base().withTenantToggle(2, false).withTenantToggle(3, true);
      expect(state.tenantsDirty).toBe(true);
    });

    it('is dirty when the current tenant changes', () => {
      expect(base().withCurrentTenantId(2).currentTenantDirty).toBe(true);
    });
  });

  describe('tenant memberships', () => {
    const base = () => UserState.create().refresh(user({tenantIds: [1, 2, 3], currentTenantId: 2}));

    it('adds a tenant once, ignoring a repeated check', () => {
      const state = base().withTenantToggle(4, true).withTenantToggle(4, true);
      expect(state.data.selectedTenantIds).toEqual([1, 2, 3, 4]);
    });

    it('keeps the current tenant when another one is removed', () => {
      const state = base().withTenantToggle(3, false);
      expect(state.data.selectedTenantIds).toEqual([1, 2]);
      expect(state.data.currentTenantId).toBe(2);
    });

    it('moves the current tenant to the first remaining membership when it is removed', () => {
      const state = base().withTenantToggle(2, false);
      expect(state.data.selectedTenantIds).toEqual([1, 3]);
      expect(state.data.currentTenantId).toBe(1);
    });

    it('clears the current tenant when the last membership is removed', () => {
      const state = UserState.create().refresh(user({tenantIds: [7], currentTenantId: 7})).withTenantToggle(7, false);
      expect(state.data.selectedTenantIds).toEqual([]);
      expect(state.data.currentTenantId).toBeNull();
    });

    it('does not change the current tenant when none is set', () => {
      const state = UserState.create().refresh(user({tenantIds: [1], currentTenantId: null})).withTenantToggle(2, true);
      expect(state.data.currentTenantId).toBeNull();
    });

    it('does not mutate the previous state', () => {
      const before = base();
      before.withTenantToggle(1, false);
      expect(before.data.selectedTenantIds).toEqual([1, 2, 3]);
    });

    it('reports selection and the selected tenant objects', () => {
      const state = base().withAllTenants([tenant(1), tenant(2), tenant(3), tenant(4)], null).withTenantToggle(1, false);
      expect(state.isTenantSelected(1)).toBe(false);
      expect(state.isTenantSelected(2)).toBe(true);
      expect(state.selectedTenantObjects.map(t => t.id)).toEqual([2, 3]);
    });
  });

  describe('withAllTenants', () => {
    it('applies the default tenant to a new user without memberships', () => {
      const state = UserState.create().refresh(undefined).withAllTenants([tenant(3), tenant(4)], 4);
      expect(state.data.selectedTenantIds).toEqual([4]);
      expect(state.data.currentTenantId).toBe(4);
      expect(state.data.allTenants.length).toBe(2);
    });

    it('does not override the memberships of an existing user', () => {
      const state = UserState.create().refresh(user({tenantIds: [1], currentTenantId: 1})).withAllTenants([tenant(1), tenant(4)], 4);
      expect(state.data.selectedTenantIds).toEqual([1]);
      expect(state.data.currentTenantId).toBe(1);
    });

    it('does not override memberships already chosen for a new user', () => {
      const state = UserState.create().refresh(undefined).withTenantToggle(2, true).withAllTenants([tenant(2), tenant(4)], 4);
      expect(state.data.selectedTenantIds).toEqual([2]);
    });

    it('leaves a new user empty when there is no default tenant', () => {
      const state = UserState.create().refresh(undefined).withAllTenants([tenant(2)], null);
      expect(state.data.selectedTenantIds).toEqual([]);
      expect(state.data.currentTenantId).toBeNull();
    });
  });

  describe('misc', () => {
    it('withLoading and withQueryId change only their field', () => {
      const state = UserState.create().refresh(user());
      expect(state.withLoading(true).data.loading).toBe(true);
      expect(state.withQueryId(42).data.userId).toBe(42);
      expect(state.withQueryId(42).data.displayName).toBe('Jane Doe');
    });
  });
});
