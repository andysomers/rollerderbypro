import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
} from '@angular/core';
import { Router } from '@angular/router';
import { Color } from '../../models/color';
import { DialogOptions } from '../../models/dialog-options';
import { Message } from '../../models/message';
import { Tab } from '../../models/tab';
import { Tabs } from '../../models/tabs';
import { ColorService } from '../../services/color.service';
import { DialogService } from '../../services/dialog.service';
import { NotificationService } from '../../services/notification.service';
import { PageService } from '../../services/page.service';
import { RouterTools } from '../../tools/router.tools';
import { StateSubject } from '../../tools/state.subject';
import { ColorsState } from './colors.state';
import { LoadingComponent } from '../loading/loading.component';
import { ColorDialogComponent } from '../color-dialog/color-dialog.component';
import { AsyncPipe } from '@angular/common';

@Component({
  selector: 'app-colors',
  templateUrl: './colors.component.html',
  styleUrls: ['./colors.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent, ColorDialogComponent, AsyncPipe],
})
export class ColorsComponent implements OnInit {
  private colorService = inject(ColorService);
  private notificationService = inject(NotificationService);
  private dialogService = inject(DialogService);
  private pageService = inject(PageService);
  private router = inject(Router);

  state$: StateSubject<ColorsState> = new StateSubject<ColorsState>(
    ColorsState.create(),
  );

  public dialogVisible: boolean = false;
  public editedColor?: Color;

  constructor() {
    this.pageService.invoke((page) =>
      page
        .reset('Administration')
        .withShowMenu(true)
        .withBackButton(() => RouterTools.goHome(this.router))
        .withTabs(
          Tabs.of(
            [
              Tab.of('Users', true, () => RouterTools.goToUsers(this.router)),
              Tab.of('Tenants', true, () =>
                RouterTools.goToTenants(this.router),
              ),
              Tab.of('Colors', true),
            ],
            2,
          ),
        )
        .withSearch((query?: string) => this.search(query))
        .withActions([
          {
            text: 'Add Color',
            icon: 'add',
            visible: true,
            enabled: true,
            active: true,
            primary: true,
            onClick: () => this.showDialog(),
          },
        ]),
    );
  }

  ngOnInit(): void {
    this.refresh();
  }

  public refresh(): void {
    this.colorService.getColors().subscribe({
      next: (colors) => this.state$.invoke((state) => state.refresh(colors)),
      error: () => {
        this.notificationService.show(Message.error('Failed to load colors'));
        this.state$.invoke((state) => state.withLoading(false));
      },
    });
  }

  public search(value: string | undefined): void {
    this.state$.invoke((state) => state.withSearch(value));
  }

  public showDialog(color?: Color): void {
    this.editedColor = color;
    this.dialogVisible = true;
  }

  public closeDialog(): void {
    this.dialogVisible = false;
  }

  public onSaved(): void {
    this.closeDialog();
    this.refresh();
  }

  public delete(color: Color): void {
    this.closeDialog();
    this.dialogService.show(
      DialogOptions.create(
        'Delete Color',
        `Delete ${color.name} from the list? Games that use it keep their color.`,
      ).withConfirm(() => this.doDelete(color), 'Delete'),
    );
  }

  private doDelete(color: Color): void {
    this.colorService.delete(color.id!).subscribe({
      next: () => {
        this.notificationService.show(Message.success('Color deleted'));
        this.refresh();
      },
      error: () =>
        this.notificationService.show(Message.error('Failed to delete color')),
    });
  }
}
