import { Injectable, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { User } from '../models/user';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environment';
import { SessionService } from './session.service';
import { UserPayload } from '../models/user-payload';

@Injectable({
  providedIn: 'root',
})
export class UserService {
  private http = inject(HttpClient);
  private sessionService = inject(SessionService);

  private userApiUrl = environment.backendUrl + '/user';

  public getCurrentUser(): Observable<User> {
    return this.http.get<User>(this.userApiUrl + '/current/');
  }

  public postCurrentUser(user: UserPayload): Observable<User> {
    return this.http
      .post<User>(this.userApiUrl + '/current/', user)
      .pipe(tap(() => this.sessionService.refresh()));
  }

  public setCurrentTenant(currentTenantId: number | null): Observable<User> {
    return this.http.post<User>(this.userApiUrl + '/current/', {
      currentTenantId: currentTenantId,
    });
  }

  public getUsers(): Observable<User[]> {
    return this.http.get<User[]>(this.userApiUrl + '/users/');
  }

  public getUser(id: number): Observable<User> {
    return this.http.get<User>(this.userApiUrl + '/users/?id=' + id);
  }

  public getUserByUsername(username: string): Observable<User> {
    return this.http.get<User>(
      this.userApiUrl + '/users/?username=' + username,
    );
  }

  public updateUser(id: number, user: UserPayload): Observable<User> {
    return this.http.put<User>(this.userApiUrl + '/users/?id=' + id, user);
  }

  public deleteUser(id: number): Observable<User> {
    return this.http.delete<User>(this.userApiUrl + '/users/?id=' + id);
  }
}
