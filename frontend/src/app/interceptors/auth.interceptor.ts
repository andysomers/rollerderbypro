import { Injectable, inject } from '@angular/core';
import {
  HttpErrorResponse,
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpRequest,
} from '@angular/common/http';
import { Observable, switchMap, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { SessionService } from '../services/session.service';
import { NotificationService } from '../services/notification.service';
import { environment } from '../../environment';

/** Adds the Keycloak access token to API calls; on a 401 it renews the token once and retries. */
@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  private sessionService = inject(SessionService);
  private notificationService = inject(NotificationService);

  intercept(
    req: HttpRequest<unknown>,
    next: HttpHandler,
  ): Observable<HttpEvent<unknown>> {
    return next.handle(this.addToken(req)).pipe(
      catchError((error: HttpErrorResponse) => {
        if (error.status !== 401 || this.isSessionRequest(req)) {
          return throwError(() => error);
        }
        return this.sessionService.refreshToken().pipe(
          switchMap((success) => {
            if (success) {
              return next.handle(this.addToken(req));
            }
            this.notificationService.hide();
            return throwError(() => error);
          }),
        );
      }),
    );
  }

  private addToken(request: HttpRequest<unknown>): HttpRequest<unknown> {
    const token = this.sessionService.getAccessToken();
    if (!token || !request.url.startsWith(environment.backendUrl)) {
      return request;
    }
    return request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }

  private isSessionRequest(request: HttpRequest<unknown>): boolean {
    return request.url.startsWith(SessionService.SESSION_URL);
  }
}
