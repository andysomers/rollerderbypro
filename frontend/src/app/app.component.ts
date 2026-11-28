import {Component, ChangeDetectionStrategy} from '@angular/core';
import {Observable} from "rxjs";
import {SessionService} from "./services/session.service";

@Component({
    selector: 'app-root',
    templateUrl: './app.component.html',
    styleUrls: ['./app.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class AppComponent {

  loggedIn$: Observable<boolean>;
  signInFailed$: Observable<boolean>;

  constructor(private sessionService: SessionService) {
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
