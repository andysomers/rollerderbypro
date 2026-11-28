import {Tenant} from "../../models/tenant";
import {SearchTools} from "../../tools/search.tools";


export interface TenantsData {
  tenants: Tenant[];
  filteredTenants: Tenant[];
  search?: string;
  loading: boolean;
}

export class TenantsState {
  readonly data: TenantsData;

  constructor(data: TenantsData) {
    this.data = data;
  }

  public static create(): TenantsState {
    return new TenantsState({
      tenants: [],
      filteredTenants: [],
      loading: true,
    });
  }

  public refresh(tenants: Tenant[]): TenantsState {
    return new TenantsState({
      ...this.data,
      tenants: tenants,
      loading: false,
    }).filterTenants();
  }

  public withLoading(loading: boolean): TenantsState {
    return new TenantsState({
      ...this.data,
      loading: loading,
    });
  }

  public withSearch(value: string | undefined) {
    return new TenantsState({
      ...this.data,
      search: value,
    }).filterTenants();
  }

  private filterTenants(): TenantsState {
    const textF = (tenant: Tenant) => tenant.name + tenant.description;
    return new TenantsState({
      ...this.data,
      filteredTenants: SearchTools.filter(this.data.tenants, textF, this.data.search),
    });
  }
}
