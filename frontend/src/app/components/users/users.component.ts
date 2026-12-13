import {Component, ChangeDetectionStrategy, OnInit} from "@angular/core";
import {StateSubject} from "../../tools/state.subject";
import {NotificationService} from "../../services/notification.service";
import {Router} from "@angular/router";
import {Message} from "../../models/message";
import {UserService} from "../../services/user.service";
import {UsersState} from "./users.state";
import {RouterTools} from "../../tools/router.tools";
import {PageService} from "../../services/page.service";
import {Tab} from "../../models/tab";
import {Tabs} from "../../models/tabs";

@Component({
    selector: 'app-users',
    templateUrl: './users.component.html',
    styleUrls: ['./users.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class UsersComponent implements OnInit {

  state$: StateSubject<UsersState> = new StateSubject<UsersState>(UsersState.create());

  constructor(private userService: UserService,
              private notificationService: NotificationService,
              private pageService: PageService,
              private router: Router) {
    this.pageService.invoke(page => page.reset('Administration')
      .withShowMenu(true)
      .withBackButton(() => RouterTools.goHome(this.router))
      .withTabs(Tabs.of([
        Tab.of('Users', true),
        Tab.of('Tenants', true, () => RouterTools.goToTenants(this.router)),
        Tab.of('Colors', true, () => RouterTools.goToColors(this.router)),
      ], 0))
      .withSearch((query?: string) => this.search(query))
    );
  }

  ngOnInit(): void {
    this.refresh();
  }

  public refresh(): void {
    this.userService.getUsers().subscribe({
      next: users => this.state$.invoke(state => state.refresh(users)),
      error: () => {
        this.notificationService.show(Message.error('Failed to load users'));
        this.state$.invoke(state => state.withLoading(false));
      }
    });
  }

  public search(value: string | undefined): void {
    this.state$.invoke(state => state.withSearch(value));
  }

  public goToUser(userId: number): void {
    RouterTools.goToUser(this.router, userId);
  }
}
