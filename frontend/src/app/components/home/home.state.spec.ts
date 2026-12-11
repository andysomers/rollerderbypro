import {HomeState} from './home.state';

describe('HomeState derby number', () => {
  const session: any = {derbyNumbers: {1: '7', 2: '8', 3: ''}};

  function derbyNumber(tenantId?: number): string {
    const tenant: any = tenantId ? {id: tenantId} : undefined;
    return HomeState.create().withSession(session).withCurrentTenant(tenant).derbyNumber;
  }

  it('is the number in the current tenant', () => {
    expect(derbyNumber(1)).toBe('7');
    expect(derbyNumber(2)).toBe('8');
  });

  it('is empty without a number, a tenant or a session', () => {
    expect(derbyNumber(3)).toBe('');
    expect(derbyNumber(4)).toBe('');
    expect(derbyNumber(undefined)).toBe('');
    expect(HomeState.create().withCurrentTenant({id: 1} as any).derbyNumber).toBe('');
  });
});
