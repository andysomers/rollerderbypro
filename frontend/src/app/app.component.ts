import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { SessionService } from './services/session.service';
import { PageComponent } from './components/page/page.component';
import { IconComponent } from './components/icon/icon.component';
import { RouterOutlet } from '@angular/router';
import { NotificationsComponent } from './components/notifications/notifications.component';
import { DialogComponent } from './components/dialog/dialog.component';
import { AsyncPipe } from '@angular/common';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    PageComponent,
    IconComponent,
    RouterOutlet,
    NotificationsComponent,
    DialogComponent,
    AsyncPipe,
  ],
})
export class AppComponent {
  private sessionService = inject(SessionService);

  loggedIn$: Observable<boolean>;
  signInFailed$: Observable<boolean>;

  constructor() {
    const sessionService = this.sessionService;

    this.loggedIn$ = sessionService.loggedIn$;
    this.signInFailed$ = sessionService.signInFailed$;
    // Keeps the token fresh and picks up role or tenant changes.
    setInterval(() => {
      this.sessionService.refresh();
    }, 60000);
  }

  retry(): void {
    window.location.reload();
  }

  currentYear(): string {
    return new Date().getFullYear().toString();
  }
}
