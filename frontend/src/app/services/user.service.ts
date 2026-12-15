import {Injectable, inject} from '@angular/core';
import {Observable, tap} from 'rxjs';
import {User} from '../models/user';
import {HttpClient} from '@angular/common/http';
import {environment} from '../../environment';
import {SessionService} from './session.service';
import {UserPayload} from '../models/user-payload';
import {UserEvent} from '../models/user-event';

@Injectable({
  providedIn: 'root'
})
export class UserService {
  private http = inject(HttpClient);
  private sessionService = inject(SessionService);

  private userApiUrl = environment.backendUrl + '/user';

  public getCurrentUser(): Observable<User> {
    return this.http.get<User>(this.userApiUrl + '/current/');
  }

  public postCurrentUser(user: UserPayload): Observable<User> {
    return this.http.post<User>(this.userApiUrl + '/current/', user).pipe(tap(() => this.sessionService.refresh()));
  }

  public setCurrentTenant(currentTenantId: number | null): Observable<User> {
    return this.http.post<User>(this.userApiUrl + '/current/', {
      currentTenantId: currentTenantId
    });
  }

  public getUsers(): Observable<User[]> {
    return this.http.get<User[]>(this.userApiUrl + '/users/');
  }

  public getUser(id: number): Observable<User> {
    return this.http.get<User>(this.userApiUrl + '/users/?id=' + id);
  }

  public getUserByUsername(username: string): Observable<User> {
    return this.http.get<User>(this.userApiUrl + '/users/?username=' + username);
  }

  public updateUser(id: number, user: UserPayload): Observable<User> {
    return this.http.put<User>(this.userApiUrl + '/users/?id=' + id, user);
  }

  /** Disables or enables the account, and its Keycloak account with it. */
  public setUserActive(id: number, active: boolean): Observable<User> {
    return this.http.put<User>(this.userApiUrl + '/users/?id=' + id, {active});
  }

  /** Deletes the account for good, with its Keycloak account. The username confirms it. */
  public deleteUser(id: number, username: string): Observable<User> {
    return this.http.delete<User>(this.userApiUrl + '/users/', {params: {id, confirm: username}});
  }

  public getUserEvents(userId: number): Observable<UserEvent[]> {
    return this.http.get<UserEvent[]>(this.userApiUrl + '/users/events/?userId=' + userId);
  }

  /** Disables the accounts whose Keycloak account is gone or disabled there. */
  public syncUsers(): Observable<{disabled: string[]; deleted: string[]}> {
    return this.http.post<{disabled: string[]; deleted: string[]}>(this.userApiUrl + '/users/sync/', {});
  }
}
