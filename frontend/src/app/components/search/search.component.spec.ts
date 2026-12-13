import { TestBed, ComponentFixture } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SearchComponent } from './search.component';

describe('SearchComponent', () => {
  let fixture: ComponentFixture<SearchComponent>;
  let emitted: (string | undefined)[];

  const root = () => fixture.nativeElement as HTMLElement;
  const input = () => root().querySelector('input') as HTMLInputElement;
  const button = () => root().querySelector('button') as HTMLButtonElement;

  function type(value: string) {
    input().value = value;
    input().dispatchEvent(new Event('input'));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [CommonModule, SearchComponent],
      schemas: [NO_ERRORS_SCHEMA],
    })
      // children are stubbed out by NO_ERRORS_SCHEMA before; keep the component's own imports out
      .overrideComponent(SearchComponent, { set: { imports: [CommonModule], schemas: [NO_ERRORS_SCHEMA] } });
    fixture = TestBed.createComponent(SearchComponent);
    emitted = [];
    fixture.componentInstance.searchEvent.subscribe((v) => emitted.push(v));
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('starts collapsed with a single open button', () => {
    expect(root().querySelector('.search-visible')).toBeNull();
    expect(root().querySelectorAll('button').length).toBe(1);
  });

  it('opens the field and focuses it after the button is clicked', () => {
    button().click();
    fixture.detectChanges();
    vi.runAllTimers();
    expect(root().querySelector('.search-visible')).not.toBeNull();
    expect(document.activeElement).toBe(input());
  });

  it('emits the typed text trimmed', () => {
    type('  derby ');
    expect(emitted).toEqual(['derby']);
  });

  it('emits undefined for empty or blank input', () => {
    type('abc');
    type('   ');
    type('');
    expect(emitted).toEqual(['abc', undefined, undefined]);
  });

  it('the close button clears the field, emits undefined and collapses', () => {
    button().click();
    fixture.detectChanges();
    type('abc');
    emitted.length = 0;
    button().click();
    fixture.detectChanges();
    expect(emitted).toEqual([undefined]);
    expect(input().value).toBe('');
    expect(root().querySelector('.search-visible')).toBeNull();
  });

  it('Escape clears an open search', () => {
    button().click();
    fixture.detectChanges();
    type('abc');
    emitted.length = 0;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(emitted).toEqual([undefined]);
    expect(input().value).toBe('');
    expect(fixture.componentInstance.visible).toBe(false);
  });

  it('Escape does nothing while the search is collapsed', () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(emitted).toEqual([]);
  });
});
