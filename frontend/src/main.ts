import {
  provideAppInitializer,
  inject,
  importProvidersFrom,
} from '@angular/core';
import {
  BrowserModule,
  bootstrapApplication,
} from '@angular/platform-browser';

import {
  HTTP_INTERCEPTORS,
  provideHttpClient,
  withXhr,
  withInterceptorsFromDi,
} from '@angular/common/http';
import { AuthInterceptor } from './app/interceptors/auth.interceptor';
import { SessionService } from './app/services/session.service';
import { AppRoutingModule } from './app/app-routing.module';
import { AppComponent } from './app/app.component';

bootstrapApplication(AppComponent, {
  providers: [
    importProvidersFrom(BrowserModule, AppRoutingModule),
    {
      provide: HTTP_INTERCEPTORS,
      useClass: AuthInterceptor,
      multi: true,
    },
    provideHttpClient(withXhr(), withInterceptorsFromDi()),
    provideAppInitializer(() => inject(SessionService).init()),
  ],
}).catch((err) => console.error(err));
