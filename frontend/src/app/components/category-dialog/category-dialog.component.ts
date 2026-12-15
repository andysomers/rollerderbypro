import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnInit,
  Output,
  ViewChild,
  inject
} from '@angular/core';
import {SkillCategory} from '../../models/courses/domain/skill-category';
import {Message} from '../../models/message';
import {SkillCategoryService} from '../../services/skill-category.service';
import {NotificationService} from '../../services/notification.service';
import {IconComponent} from '../icon/icon.component';

/**
 * A dialog to add a course category, or to rename the given one.
 */
@Component({
  selector: 'app-category-dialog',
  templateUrl: './category-dialog.component.html',
  styleUrls: ['./category-dialog.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IconComponent]
})
export class CategoryDialogComponent implements OnInit, AfterViewInit {
  private categoryService = inject(SkillCategoryService);
  private notificationService = inject(NotificationService);

  @ViewChild('glassPane') glassPane?: ElementRef;
  @ViewChild('nameInput') nameInput?: ElementRef;

  @Input()
  public category?: SkillCategory;

  /** The categories in the list, whose names are taken. */
  @Input()
  public categories: SkillCategory[] = [];

  /** Whether the dialog offers to delete the category (administrators only). */
  @Input()
  public canDelete: boolean = false;

  @Output()
  public saveEvent: EventEmitter<SkillCategory> = new EventEmitter<SkillCategory>();

  @Output()
  public deleteEvent: EventEmitter<void> = new EventEmitter<void>();

  @Output()
  public closeEvent: EventEmitter<void> = new EventEmitter<void>();

  public saving: boolean = false;
  public name: string = '';
  public error: string = '';

  ngOnInit(): void {
    if (this.category) {
      this.name = this.category.displayName;
    }
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.nameInput?.nativeElement.focus());
  }

  public withName(event: Event): void {
    this.name = (event.target as HTMLInputElement).value;
    this.error = '';
  }

  public save(): void {
    const name = this.name.trim();
    if (!name || this.saving) {
      return;
    }
    if (this.categories.some(category => category.id !== this.category?.id && category.displayName.toLowerCase() === name.toLowerCase())) {
      this.error = 'There is already a category with this name';
      return;
    }

    this.saving = true;
    const request = this.category ? this.categoryService.update(this.category.id!, name) : this.categoryService.create(name);
    request.subscribe({
      next: category => {
        this.saving = false;
        this.saveEvent.emit(category);
      },
      error: () => {
        this.saving = false;
        this.notificationService.show(Message.error('Failed to save category'));
      }
    });
  }

  @HostListener('document:mouseup', ['$event'])
  handleDocumentClick(event: MouseEvent): void {
    // Only the pane around the dialog closes it.
    if (this.glassPane && event.target === this.glassPane.nativeElement) {
      this.closeEvent.emit();
    }
  }

  @HostListener('document:keydown.escape')
  handleEscapePress(): void {
    this.closeEvent.emit();
  }
}
