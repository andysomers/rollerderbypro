import {Component, OnInit, ChangeDetectionStrategy} from "@angular/core";
import {Router} from "@angular/router";
import {SessionService} from "../../services/session.service";
import {SessionTools} from "../../tools/session.tools";
import {Scope} from "../../models/scope";
import {RouterTools} from "../../tools/router.tools";

@Component({
  selector: 'app-admin-redirect',
  template: '',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class AdminRedirectComponent implements OnInit {

  constructor(private sessionService: SessionService,
              private router: Router) {
  }

  ngOnInit(): void {
    const session = this.sessionService.session;
    if (!session) {
      this.router.navigate(['/access-denied']);
      return;
    }

    if (SessionTools.hasScope(session, Scope.USERS_WRITE)) {
      RouterTools.goToUsers(this.router);
      return;
    }

    if (SessionTools.hasScope(session, Scope.TENANT_WRITE)) {
      RouterTools.goToTenants(this.router);
      return;
    }

    this.router.navigate(['/access-denied']);
  }
}
