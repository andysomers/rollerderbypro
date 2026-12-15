import {ChangeDetectionStrategy, Component, OnInit, inject} from '@angular/core';
import {Router} from '@angular/router';
import {HttpErrorResponse} from '@angular/common/http';
import {DialogOptions} from '../../models/dialog-options';
import {Message} from '../../models/message';
import {SkillCategory} from '../../models/courses/domain/skill-category';
import {Tab} from '../../models/tab';
import {Tabs} from '../../models/tabs';
import {SkillCategoryService} from '../../services/skill-category.service';
import {DialogService} from '../../services/dialog.service';
import {NotificationService} from '../../services/notification.service';
import {PageService} from '../../services/page.service';
import {RouterTools} from '../../tools/router.tools';
import {StateSubject} from '../../tools/state.subject';
import {CategoriesState} from './categories.state';
import {LoadingComponent} from '../loading/loading.component';
import {CategoryDialogComponent} from '../category-dialog/category-dialog.component';
import {AsyncPipe} from '@angular/common';

@Component({
  selector: 'app-categories',
  templateUrl: './categories.component.html',
  styleUrls: ['./categories.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent, CategoryDialogComponent, AsyncPipe]
})
export class CategoriesComponent implements OnInit {
  private categoryService = inject(SkillCategoryService);
  private notificationService = inject(NotificationService);
  private dialogService = inject(DialogService);
  private pageService = inject(PageService);
  private router = inject(Router);

  state$: StateSubject<CategoriesState> = new StateSubject<CategoriesState>(CategoriesState.create());

  public dialogVisible: boolean = false;
  public editedCategory?: SkillCategory;

  constructor() {
    this.pageService.invoke(page =>
      page
        .reset('Administration')
        .withShowMenu(true)
        .withBackButton(() => RouterTools.goHome(this.router))
        .withTabs(
          Tabs.of(
            [
              Tab.of('Users', true, () => RouterTools.goToUsers(this.router)),
              Tab.of('Tenants', true, () => RouterTools.goToTenants(this.router)),
              Tab.of('Colors', true, () => RouterTools.goToColors(this.router)),
              Tab.of('Categories', true)
            ],
            3
          )
        )
        .withSearch((query?: string) => this.search(query))
        .withActions([
          {
            text: 'Add Category',
            icon: 'add',
            visible: true,
            enabled: true,
            active: true,
            primary: true,
            onClick: () => this.showDialog()
          }
        ])
    );
  }

  ngOnInit(): void {
    this.refresh();
  }

  public refresh(): void {
    this.categoryService.getCategories().subscribe({
      next: categories => this.state$.invoke(state => state.refresh(categories)),
      error: () => {
        this.notificationService.show(Message.error('Failed to load categories'));
        this.state$.invoke(state => state.withLoading(false));
      }
    });
  }

  public search(value: string | undefined): void {
    this.state$.invoke(state => state.withSearch(value));
  }

  public showDialog(category?: SkillCategory): void {
    this.editedCategory = category;
    this.dialogVisible = true;
  }

  public closeDialog(): void {
    this.dialogVisible = false;
  }

  public onSaved(): void {
    this.closeDialog();
    this.refresh();
  }

  public delete(category: SkillCategory): void {
    this.closeDialog();
    this.dialogService.show(
      DialogOptions.create('Delete Category', `Delete ${category.displayName} from the list? Only categories that no course or skill uses can be deleted.`).withConfirm(
        () => this.doDelete(category),
        'Delete'
      )
    );
  }

  private doDelete(category: SkillCategory): void {
    this.categoryService.delete(category.id!).subscribe({
      next: () => {
        this.notificationService.show(Message.success('Category deleted'));
        this.refresh();
      },
      error: (error: HttpErrorResponse) =>
        this.notificationService.show(
          Message.error(error.status === 409 ? 'This category is still used by courses or skills' : 'Failed to delete category')
        )
    });
  }
}
