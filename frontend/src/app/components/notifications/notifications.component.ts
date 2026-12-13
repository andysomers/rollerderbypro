import {Component, OnInit, ChangeDetectionStrategy, inject} from '@angular/core';
import {NotificationService} from '../../services/notification.service';
import {Observable} from 'rxjs';
import {NotificationsState} from './notifications.state';
import {Message} from '../../models/message';
import {StateSubject} from '../../tools/state.subject';
import {PageService} from '../../services/page.service';
import {AsyncPipe} from '@angular/common';
import {IconComponent} from '../icon/icon.component';

@Component({
  selector: 'app-notifications',
  templateUrl: './notifications.component.html',
  styleUrls: ['./notifications.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [AsyncPipe, IconComponent]
})
export class NotificationsComponent implements OnInit {
  private notificationService = inject(NotificationService);

  state$: StateSubject<NotificationsState> = new StateSubject<NotificationsState>(NotificationsState.create());
  type$: Observable<string>;
  chromeHidden$: Observable<boolean>;

  constructor() {
    const pageService = inject(PageService);
    this.chromeHidden$ = pageService.page$.get(page => page.data.chromeHidden);
    this.type$ = this.state$.get(state => (!state.message || !state.message.type ? '' : state.message!.type));
  }

  ngOnInit(): void {
    this.notificationService.notifications$.subscribe(notification => {
      this.show(notification);
    });
  }

  public dismiss(): void {
    this.notificationService.hide();
  }

  private show(message: Message | undefined): void {
    const state = this.state$.getValue();
    this.state$.invoke(state => state.withMessage(message));
    setTimeout(() => this.cleanUp(), state.delay);
  }

  private cleanUp(): void {
    const state = this.state$.getValue();
    const notificationTimestamp = state.timestamp;
    if (notificationTimestamp === 0) {
      return;
    }

    const remaining = state.delay - (Date.now() - notificationTimestamp);
    if (remaining <= 0) {
      this.state$.invoke(state => state.withMessage(undefined));
    } else {
      // A newer notification replaced the one this timer was for, or the timer fired early: wait for the rest.
      setTimeout(() => this.cleanUp(), remaining);
    }
  }
}
