import {
  BehaviorSubject,
  catchError,
  finalize,
  firstValueFrom,
  from,
  map,
  Observable,
  of,
  share,
  switchMap,
} from 'rxjs';
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import Keycloak from 'keycloak-js';
import { SessionResponse, UserSession } from '../models/user-session';
import { environment } from '../../environment';
import { Scope } from '../models/scope';
import { SessionTools } from '../tools/session.tools';

/**
 * Sign-in goes through Keycloak (authorization code flow with PKCE, see keycloak-js).
 * Keycloak owns the identity and the tokens; the API's /auth/session/ endpoint adds the
 * app's own view of the user: role flags, scopes and tenants.
 */
@Injectable({
  providedIn: 'root',
})
export class SessionService {
  private http = inject(HttpClient);

  public static readonly SESSION_URL =
    environment.backendUrl + '/auth/session/';

  private readonly keycloak = new Keycloak({
    url: SessionService.absoluteUrl(environment.keycloak.url),
    realm: environment.keycloak.realm,
    clientId: environment.keycloak.clientId,
  });
  private _session$ = new BehaviorSubject<UserSession | undefined>(undefined);
  private _signInFailed$ = new BehaviorSubject<boolean>(false);
  private refresh$?: Observable<boolean>;

  /**
   * Runs once before the app starts (see app.module.ts): sends a signed-out visitor to the
   * Keycloak login page and loads the session once they are back.
   */
  public async init(): Promise<void> {
    try {
      const authenticated = await this.keycloak.init({
        onLoad: 'login-required',
        pkceMethod: 'S256',
        checkLoginIframe: false,
      });
      this.keycloak.onTokenExpired = () => this.refresh();
      if (authenticated) {
        await firstValueFrom(this.loadSession());
      }
    } catch (error) {
      console.error('Could not reach the sign-in service', error);
      this._signInFailed$.next(true);
    }
  }

  public get session$(): Observable<UserSession | undefined> {
    return this._session$.asObservable();
  }

  public get session(): UserSession | undefined {
    return this._session$.getValue();
  }

  /** True when Keycloak or the API could not be reached at start-up. */
  public get signInFailed$(): Observable<boolean> {
    return this._signInFailed$.asObservable();
  }

  public get loggedIn$(): Observable<boolean> {
    return this.session$.pipe(map((session) => !!session));
  }

  public hasScope(scope: Scope): Observable<boolean> {
    return this.session$.pipe(
      map((session) => SessionTools.hasScope(session, scope)),
    );
  }

  public getAccessToken(): string | undefined {
    return this.keycloak.token;
  }

  public isLoggedIn(): boolean {
    return !!this._session$.getValue();
  }

  public login(): void {
    this.keycloak.login({ redirectUri: window.location.href });
  }

  public logout(): void {
    this._session$.next(undefined);
    this.keycloak.logout({ redirectUri: window.location.origin + '/' });
  }

  /** Opens the Keycloak account console (password, email, sessions). */
  public manageAccount(): void {
    this.keycloak.accountManagement();
  }

  public clearSession(): void {
    this._session$.next(undefined);
  }

  /**
   * Renews the access token when it is about to expire and reloads the session, so
   * role or tenant changes show up. Emits false when the Keycloak login is gone.
   */
  public refreshToken(): Observable<boolean> {
    if (!this.keycloak.authenticated) {
      return of(false);
    }
    if (!this.refresh$) {
      this.refresh$ = from(this.keycloak.updateToken(60)).pipe(
        switchMap(() => this.loadSession()),
        map(() => true),
        catchError((error) => {
          console.debug('Session refresh failed', error);
          this.clearSession();
          this.login();
          return of(false);
        }),
        finalize(() => (this.refresh$ = undefined)),
        share(),
      );
    }
    return this.refresh$;
  }

  public refresh(): void {
    this.refreshToken().subscribe();
  }

  public withCurrentTenant(currentTenantId: number | null): void {
    const session = this._session$.getValue();
    if (!session) {
      return;
    }
    this._session$.next({
      ...session,
      currentTenantId: currentTenantId,
    });
  }

  private loadSession(): Observable<UserSession> {
    return this.http.get<SessionResponse>(SessionService.SESSION_URL).pipe(
      map((response) => {
        const session: UserSession = {
          userId: Number(response.userId),
          displayName: response.displayName,
          pronouns: response.pronouns,
          administrator: response.administrator,
          skater: response.skater,
          trainer: response.trainer,
          bench: response.bench,
          contactSafe: response.contactSafe,
          scopes: response.scopes,
          tenantIds: response.tenantIds || [],
          currentTenantId: response.currentTenantId ?? null,
          derbyNumbers: response.derbyNumbers || {},
        };
        this._session$.next(session);
        return session;
      }),
    );
  }

  private static absoluteUrl(url: string): string {
    return url.startsWith('http') ? url : window.location.origin + url;
  }
}
