import { inject, Injectable } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  Router,
} from '@angular/router';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { SessionService } from './session.service';
import { Scope } from '../models/scope';
import { SessionTools } from '../tools/session.tools';

@Injectable({
  providedIn: 'root',
})
class PermissionsService {
  private router = inject(Router);
  private sessionService = inject(SessionService);

  checkScope(
    route: ActivatedRouteSnapshot,
  ): Observable<boolean> {
    const scope = route.data['scope'] as Scope;
    return this.sessionService.session$.pipe(
      map((session) => {
        // Check session
        if (!session) {
          return false;
        }

        // Check scope
        const hasAccess = !scope ? true : SessionTools.hasScope(session, scope);
        if (!hasAccess) {
          this.router.navigate(['/access-denied']);
          return false;
        }
        return true;
      }),
    );
  }
}

export const AuthGuard: CanActivateFn = (
  next: ActivatedRouteSnapshot,
): Observable<boolean> => {
  return inject(PermissionsService).checkScope(next);
};
