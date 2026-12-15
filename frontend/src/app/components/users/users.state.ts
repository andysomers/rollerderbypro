import {User} from '../../models/user';
import {SearchTools} from '../../tools/search.tools';
import {Tenant} from '../../models/tenant';

export interface UsersData {
  users: User[];
  filteredUsers: User[];
  tenants: Tenant[];
  search?: string;
  loading: boolean;
}

export class UsersState {
  readonly data: UsersData;

  constructor(data: UsersData) {
    this.data = data;
  }

  public static create(): UsersState {
    return new UsersState({
      users: [],
      filteredUsers: [],
      tenants: [],
      loading: true
    });
  }

  public roleNames(user: User): string {
    const roles = [];
    if (user.administrator) {
      roles.push('Administrator');
    }
    if (user.skater) {
      let skater = 'Skater';
      if (user.contactSafe) {
        skater += ' (CS)';
      }
      roles.push(skater);
    }
    if (user.trainer) {
      roles.push('Trainer');
    }
    if (user.bench) {
      roles.push('Bench');
    }
    return roles.join(', ');
  }

  /** The leagues of a user, in order, with whether each is the active one. */
  public tenantEntries(user: User): {name: string; active: boolean}[] {
    return (user.tenantIds ?? []).map(id => ({
      name: this.data.tenants.find(tenant => tenant.id === id)?.name ?? 'Unknown league',
      active: id === user.currentTenantId
    }));
  }

  /** The league names as plain text (for the search); "No league" for someone without any. */
  public tenantNames(user: User): string {
    const names = this.tenantEntries(user).map(entry => entry.name);
    return names.length ? names.join(', ') : 'No league';
  }

  public withTenants(tenants: Tenant[]): UsersState {
    return new UsersState({
      ...this.data,
      tenants: tenants
    }).filterUsers();
  }

  public refresh(users: User[]): UsersState {
    return new UsersState({
      ...this.data,
      users: users,
      loading: false
    }).filterUsers();
  }

  public withLoading(loading: boolean): UsersState {
    return new UsersState({
      ...this.data,
      loading: loading
    });
  }

  public withSearch(value: string | undefined) {
    return new UsersState({
      ...this.data,
      search: value
    }).filterUsers();
  }

  private filterUsers(): UsersState {
    const textF = (user: User) => user.displayName + user.username + this.roleNames(user) + this.tenantNames(user);
    return new UsersState({
      ...this.data,
      filteredUsers: SearchTools.filter(this.data.users, textF, this.data.search)
    });
  }
}
