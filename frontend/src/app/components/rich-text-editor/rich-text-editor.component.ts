import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges,
  ViewChild
} from '@angular/core';
import {Editor} from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {HtmlTools} from '../../tools/html.tools';

/** A small WYSIWYG editor (Tiptap) for formatted text: bold, italic, lists. Emits HTML, '' when empty. */
@Component({
  selector: 'app-rich-text-editor',
  templateUrl: './rich-text-editor.component.html',
  styleUrls: ['./rich-text-editor.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager
})
export class RichTextEditorComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input()
  value: string = '';

  @Input()
  disabled: boolean = false;

  @Output()
  valueChange: EventEmitter<string> = new EventEmitter<string>();

  @ViewChild('host', {static: true})
  host!: ElementRef<HTMLElement>;

  protected editor?: Editor;

  public ngAfterViewInit(): void {
    this.editor = new Editor({
      element: this.host.nativeElement,
      extensions: [StarterKit.configure({link: false, underline: false, heading: false, blockquote: false, codeBlock: false, code: false, strike: false, horizontalRule: false})],
      content: this.value,
      editable: !this.disabled,
      onUpdate: ({editor}) => this.valueChange.emit(HtmlTools.normalize(editor.getHTML()))
    });
  }

  public ngOnChanges(changes: SimpleChanges): void {
    if (!this.editor) {
      return;
    }
    if (changes['disabled']) {
      this.editor.setEditable(!this.disabled);
    }
    // Only replace the content for outside changes, not for the text that was just typed.
    if (changes['value'] && HtmlTools.normalize(this.editor.getHTML()) !== HtmlTools.normalize(this.value)) {
      this.editor.commands.setContent(this.value, {emitUpdate: false});
    }
  }

  public ngOnDestroy(): void {
    this.editor?.destroy();
  }

  public isActive(name: string): boolean {
    return !!this.editor?.isActive(name);
  }

  public toggle(name: 'bold' | 'italic' | 'bulletList' | 'orderedList'): void {
    const chain = this.editor?.chain().focus();
    if (name === 'bold') {
      chain?.toggleBold().run();
    } else if (name === 'italic') {
      chain?.toggleItalic().run();
    } else if (name === 'bulletList') {
      chain?.toggleBulletList().run();
    } else {
      chain?.toggleOrderedList().run();
    }
  }
}
