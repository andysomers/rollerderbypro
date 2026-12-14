import {ApplicationConfig, importProvidersFrom, inject, provideAppInitializer, provideZoneChangeDetection} from '@angular/core';
import {HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi, withXhr} from '@angular/common/http';
import {AuthInterceptor} from './interceptors/auth.interceptor';
import {SessionService} from './services/session.service';
import {AppRoutingModule} from './app-routing.module';

export const appConfig: ApplicationConfig = {
  providers: [
    // Zone.js change detection: the components update fields from timers and HTTP callbacks and rely on
    // Zone.js to refresh the view. Without this provider Angular 21+ runs zoneless (see app.config.spec.ts).
    provideZoneChangeDetection(),
    // bootstrapApplication already provides what BrowserModule did.
    importProvidersFrom(AppRoutingModule),
    {
      provide: HTTP_INTERCEPTORS,
      useClass: AuthInterceptor,
      multi: true
    },
    provideHttpClient(withXhr(), withInterceptorsFromDi()),
    provideAppInitializer(() => inject(SessionService).init())
  ]
};
