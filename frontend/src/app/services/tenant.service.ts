import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Tenant } from '../models/tenant';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environment';

export interface TenantPayload {
  name: string;
  shortName: string;
  description: string;
  primaryColor: string;
  secondaryColor: string;
  logoData: string;
}

@Injectable({
  providedIn: 'root',
})
export class TenantService {
  private http = inject(HttpClient);

  private userApiUrl = environment.backendUrl + '/user';

  public getTenants(): Observable<Tenant[]> {
    return this.http.get<Tenant[]>(this.userApiUrl + '/tenants/');
  }

  public getTenant(id: number): Observable<Tenant> {
    return this.http.get<Tenant>(this.userApiUrl + '/tenants/?id=' + id);
  }

  public createTenant(tenant: TenantPayload): Observable<Tenant> {
    return this.http.post<Tenant>(this.userApiUrl + '/tenants/', tenant);
  }

  public updateTenant(id: number, tenant: TenantPayload): Observable<Tenant> {
    return this.http.put<Tenant>(
      this.userApiUrl + '/tenants/?id=' + id,
      tenant,
    );
  }

  public deleteTenant(id: number): Observable<Tenant> {
    return this.http.delete<Tenant>(this.userApiUrl + '/tenants/?id=' + id);
  }
}
