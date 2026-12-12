import { TenantsState } from './tenants.state';
import { Tenant } from '../../models/tenant';

function tenant(id: number, name: string, description = ''): Tenant {
  return {id, name, shortName: '', description, primaryColor: '#ff3c93', secondaryColor: '#7d9ab2', logoData: ''};
}

describe('TenantsState', () => {
  const tenants = [
    tenant(1, 'Rainy City Roller Derby', 'Founded in 2010'),
    tenant(2, 'Sunny Rollers', 'Beach league'),
  ];

  it('starts loading and shows all tenants after refresh', () => {
    expect(TenantsState.create().data.loading).toBe(true);
    const state = TenantsState.create().refresh(tenants);
    expect(state.data.loading).toBe(false);
    expect(state.data.filteredTenants).toEqual(tenants);
  });

  it('filters on name, case-insensitive', () => {
    expect(TenantsState.create().refresh(tenants).withSearch('RAINY').data.filteredTenants.map(t => t.id)).toEqual([1]);
  });

  it('filters on description', () => {
    expect(TenantsState.create().refresh(tenants).withSearch('beach').data.filteredTenants.map(t => t.id)).toEqual([2]);
  });

  it('returns nothing when no tenant matches', () => {
    expect(TenantsState.create().refresh(tenants).withSearch('zzz').data.filteredTenants).toEqual([]);
  });

  it('shows all tenants again when the search is cleared', () => {
    const state = TenantsState.create().refresh(tenants).withSearch('sunny').withSearch(undefined);
    expect(state.data.filteredTenants).toEqual(tenants);
  });

  it('applies the active search to freshly loaded tenants', () => {
    const state = TenantsState.create().withSearch('sunny').refresh(tenants);
    expect(state.data.filteredTenants.map(t => t.id)).toEqual([2]);
  });

  it('withLoading changes only the loading flag', () => {
    const state = TenantsState.create().refresh(tenants).withLoading(true);
    expect(state.data.loading).toBe(true);
    expect(state.data.filteredTenants).toEqual(tenants);
  });
});
