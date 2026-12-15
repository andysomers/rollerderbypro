import {provideHttpClient, HttpErrorResponse} from '@angular/common/http';
import {provideHttpClientTesting} from '@angular/common/http/testing';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {CommonModule} from '@angular/common';
import {NO_ERRORS_SCHEMA} from '@angular/core';
import {Router} from '@angular/router';
import {of, throwError} from 'rxjs';
import {CategoriesComponent} from './categories.component';
import {CategoryDialogComponent} from '../category-dialog/category-dialog.component';
import {SkillCategoryService} from '../../services/skill-category.service';
import {DialogService} from '../../services/dialog.service';
import {NotificationService} from '../../services/notification.service';
import {PageService} from '../../services/page.service';
import {DialogOptions} from '../../models/dialog-options';
import {Message} from '../../models/message';
import {SkillCategory} from '../../models/courses/domain/skill-category';

const SKATE = new SkillCategory('SKATE', 'Skate Skills', 1);
const THEORY = new SkillCategory('THEORY', 'Gameplay & Strategy', 3);

describe('CategoriesComponent', () => {
  let fixture: ComponentFixture<CategoriesComponent>;
  let categoryService: any, dialogService: any, notificationService: any;

  function all(selector: string): any[] {
    fixture.detectChanges();
    return Array.from(fixture.nativeElement.querySelectorAll(selector));
  }

  function row(name: string): any {
    return all('.category-row').find(candidate => candidate.textContent.trim() === name);
  }

  function button(text: string): any {
    return all('button').find(candidate => candidate.textContent.trim() === text);
  }

  function rename(name: string): void {
    const input = all('input[type=text]')[0];
    input.value = name;
    input.dispatchEvent(new Event('input'));
  }

  beforeEach(() => {
    categoryService = {
      getCategories: vi.fn().mockName('SkillCategoryService.getCategories'),
      create: vi.fn().mockName('SkillCategoryService.create'),
      update: vi.fn().mockName('SkillCategoryService.update'),
      delete: vi.fn().mockName('SkillCategoryService.delete')
    };
    categoryService.getCategories.mockReturnValue(of([SKATE, THEORY]));
    categoryService.update.mockReturnValue(of(SKATE));
    categoryService.create.mockReturnValue(of(SKATE));
    categoryService.delete.mockReturnValue(of(undefined));
    dialogService = {show: vi.fn().mockName('DialogService.show')};
    notificationService = {show: vi.fn().mockName('NotificationService.show')};
    TestBed.configureTestingModule({
      imports: [CommonModule, CategoriesComponent, CategoryDialogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(), // icons request their SVGs; never answered here
        {provide: SkillCategoryService, useValue: categoryService},
        {provide: DialogService, useValue: dialogService},
        {provide: NotificationService, useValue: notificationService},
        {provide: PageService, useValue: {invoke: vi.fn().mockName('PageService.invoke')}},
        {provide: Router, useValue: {}}
      ],
      schemas: [NO_ERRORS_SCHEMA]
    });
    fixture = TestBed.createComponent(CategoriesComponent);
  });

  it('lists the categories and filters them', () => {
    expect(all('.category-row').map(row => row.textContent.trim())).toEqual(['Skate Skills', 'Gameplay & Strategy']);
    fixture.componentInstance.search('skate');
    expect(all('.category-row').map(row => row.textContent.trim())).toEqual(['Skate Skills']);
  });

  it('renames a category', () => {
    row('Skate Skills').click();
    rename('Skating');
    button('Save').click();
    expect(categoryService.update).toHaveBeenCalledWith(1, 'Skating');
    expect(categoryService.getCategories).toHaveBeenCalledTimes(2);
    expect(all('form').length).toBe(0);
  });

  it('can save a category under its own name, but not under that of another', () => {
    row('Skate Skills').click();
    rename('gameplay & strategy');
    button('Save').click();
    expect(categoryService.update).not.toHaveBeenCalled();
    expect(all('.category-error')[0].textContent).toContain('already a category with this name');
    rename('SKATE SKILLS');
    button('Save').click();
    expect(categoryService.update).toHaveBeenCalledWith(1, 'SKATE SKILLS');
  });

  it('adds a category', () => {
    fixture.detectChanges();
    fixture.componentInstance.showDialog();
    expect(button('Delete')).toBeUndefined();
    rename('Jammer Skills');
    button('Add').click();
    expect(categoryService.create).toHaveBeenCalledWith('Jammer Skills');
  });

  it('only deletes a category after confirmation', () => {
    row('Skate Skills').click();
    button('Delete').click();
    expect(categoryService.delete).not.toHaveBeenCalled();
    (vi.mocked(dialogService.show).mock.lastCall[0] as DialogOptions).onConfirm();
    expect(categoryService.delete).toHaveBeenCalledWith(1);
    expect(categoryService.getCategories).toHaveBeenCalledTimes(2);
    expect(notificationService.show).toHaveBeenCalledWith(Message.success('Category deleted'));
  });

  it('explains that a category that is still used is kept', () => {
    categoryService.delete.mockReturnValue(throwError(() => new HttpErrorResponse({status: 409})));
    row('Skate Skills').click();
    button('Delete').click();
    (vi.mocked(dialogService.show).mock.lastCall[0] as DialogOptions).onConfirm();
    expect(notificationService.show).toHaveBeenCalledWith(Message.error('This category is still used by courses or skills'));
    expect(categoryService.getCategories).toHaveBeenCalledTimes(1);
  });
});
