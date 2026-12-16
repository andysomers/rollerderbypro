import {ChangeDetectionStrategy, Component, EventEmitter, Input, OnInit, Output, inject} from '@angular/core';
import {SkillCategory} from '../../models/courses/domain/skill-category';
import {Message} from '../../models/message';
import {NotificationService} from '../../services/notification.service';
import {SkillCategoryService} from '../../services/skill-category.service';
import {RendererTools} from '../../tools/renderer.tools';
import {SelectComponent} from '../select/select.component';
import {CategoryDialogComponent} from '../category-dialog/category-dialog.component';

/**
 * A select for course categories, with an option to add a category that is not in the list yet.
 * It loads the list itself and selects by code.
 */
@Component({
  selector: 'app-category-select',
  templateUrl: './category-select.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [SelectComponent, CategoryDialogComponent]
})
export class CategorySelectComponent implements OnInit {
  private categoryService = inject(SkillCategoryService);
  private notificationService = inject(NotificationService);

  protected readonly renderer = RendererTools.skillCategoryRenderer();

  /** The code of the selected category. */
  @Input()
  public selectedCode?: string;

  @Input()
  public disabled: boolean = false;

  @Output()
  public selectEvent: EventEmitter<SkillCategory | undefined> = new EventEmitter<SkillCategory | undefined>();

  public categories: SkillCategory[] = [];
  public dialogVisible: boolean = false;

  ngOnInit(): void {
    this.categoryService.getCategories().subscribe({
      next: categories => (this.categories = categories),
      error: () => this.notificationService.show(Message.error('Failed to load categories'))
    });
  }

  public get selection(): SkillCategory | undefined {
    return this.categories.find(category => category.code === this.selectedCode);
  }

  public onAdded(category: SkillCategory): void {
    this.dialogVisible = false;
    this.categories = [...this.categories, category];
    this.selectEvent.emit(category);
  }
}
