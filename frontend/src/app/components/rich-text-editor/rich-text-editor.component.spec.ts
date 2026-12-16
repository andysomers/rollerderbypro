import {Component, signal} from '@angular/core';
import {By} from '@angular/platform-browser';
import {TestBed} from '@angular/core/testing';
import {RichTextEditorComponent} from './rich-text-editor.component';

@Component({
  template: '<app-rich-text-editor [value]="value()" [disabled]="disabled()" (valueChange)="changes.push($event)"></app-rich-text-editor>',
  imports: [RichTextEditorComponent]
})
class HostComponent {
  value = signal('<p>Lean <strong>forward</strong></p>');
  disabled = signal(false);
  changes: string[] = [];
}

describe('RichTextEditorComponent', () => {
  function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    return {fixture, host: fixture.componentInstance, el, content: el.querySelector('.ProseMirror') as HTMLElement};
  }

  it('shows the formatted description', () => {
    const {content} = setup();
    expect(content.querySelector('strong')?.textContent).toBe('forward');
  });

  it('shows a description that arrives after the editor was created, without emitting a change', () => {
    const {fixture, host, content} = setup();
    host.value.set('<ul><li>Knees bent</li></ul>');
    fixture.detectChanges();
    expect(content.querySelector('li')?.textContent).toBe('Knees bent');
    expect(host.changes).toEqual([]);
  });

  it('emits HTML while typing, and an empty string instead of an empty paragraph', () => {
    const {fixture, host, el} = setup();
    const editor = fixture.debugElement.query(By.directive(RichTextEditorComponent)).componentInstance.editor;
    (el.querySelector('[title="Bold"]') as HTMLButtonElement).click();
    editor.commands.insertContent('Hi');
    editor.commands.clearContent(true);
    expect(host.changes).toEqual(['<p><strong>Hi</strong>Lean <strong>forward</strong></p>', '']);
  });

  it('hides the toolbar when disabled', () => {
    const {fixture, host, el} = setup();
    host.disabled.set(true);
    fixture.detectChanges();
    expect(el.querySelector('.rte-toolbar')).toBeNull();
  });
});
