import {provideHttpClient} from '@angular/common/http';
import {provideHttpClientTesting} from '@angular/common/http/testing';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {of} from 'rxjs';
import {CategorySelectComponent} from './category-select.component';
import {SkillCategoryService} from '../../services/skill-category.service';
import {NotificationService} from '../../services/notification.service';
import {SkillCategory} from '../../models/courses/domain/skill-category';

const SKATE = new SkillCategory('SKATE', 'Skate Skills', 1);
const THEORY = new SkillCategory('THEORY', 'Gameplay & Strategy', 3);

describe('CategorySelectComponent', () => {
  let fixture: ComponentFixture<CategorySelectComponent>;
  let categoryService: any;
  let selected: (SkillCategory | undefined)[];

  function all(selector: string): any[] {
    fixture.detectChanges();
    return Array.from(fixture.nativeElement.querySelectorAll(selector));
  }

  function item(text: string): any {
    return all('.list-item-secondary, .list-item-primary').find(candidate => candidate.textContent.trim() === text);
  }

  beforeEach(() => {
    categoryService = {
      getCategories: vi.fn().mockReturnValue(of([SKATE, THEORY])),
      create: vi.fn().mockReturnValue(of(new SkillCategory('abc', 'Jammer Skills', 4)))
    };
    TestBed.configureTestingModule({
      imports: [CategorySelectComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(), // icons request their SVGs; never answered here
        {provide: SkillCategoryService, useValue: categoryService},
        {provide: NotificationService, useValue: {show: vi.fn()}}
      ]
    });
    fixture = TestBed.createComponent(CategorySelectComponent);
    fixture.componentRef.setInput('selectedCode', 'THEORY');
    selected = [];
    fixture.componentInstance.selectEvent.subscribe(category => selected.push(category));
  });

  it('shows the name of the selected category and offers the others', () => {
    expect(all('.select-text-item').map(text => text.textContent.trim())).toEqual(['Gameplay & Strategy']);
    all('.select')[0].click();
    expect(all('.list-item-secondary, .list-item-primary').map(row => row.textContent.trim())).toEqual([
      'Skate Skills',
      'Gameplay & Strategy',
      'Add new category...'
    ]);
    item('Skate Skills').click();
    expect(selected).toEqual([SKATE]);
  });

  it('adds a new category and selects it', () => {
    all('.select')[0].click();
    item('Add new category...').firstElementChild.click();
    const input = all('input[type=text]')[0];
    input.value = 'Jammer Skills';
    input.dispatchEvent(new Event('input'));
    all('button').find(button => button.textContent.trim() === 'Add').click();
    expect(categoryService.create).toHaveBeenCalledWith('Jammer Skills');
    expect(selected.map(category => category?.displayName)).toEqual(['Jammer Skills']);
    expect(all('form').length).toBe(0);
    fixture.componentRef.setInput('selectedCode', 'abc');
    expect(all('.select-text-item').map(text => text.textContent.trim())).toEqual(['Jammer Skills']);
    all('.select')[0].click();
    expect(all('.list-item-secondary, .list-item-primary').map(row => row.textContent.trim())).toContain('Jammer Skills');
  });
});
