import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges,
  ViewChild
} from '@angular/core';
import {Editor} from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {Table, TableCell, TableHeader, TableRow} from '@tiptap/extension-table';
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
      extensions: [
        StarterKit.configure({
          heading: {levels: [2, 3]}, link: {openOnClick: false, protocols: ['mailto'], defaultProtocol: 'https'},
          blockquote: false, codeBlock: false, code: false, strike: false, horizontalRule: false
        }),
        Table, TableRow, TableHeader, TableCell
      ],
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

  public toggle(name: 'bold' | 'italic' | 'underline' | 'bulletList' | 'orderedList'): void {
    const chain = this.editor?.chain().focus();
    if (name === 'bold') {
      chain?.toggleBold().run();
    } else if (name === 'italic') {
      chain?.toggleItalic().run();
    } else if (name === 'underline') {
      chain?.toggleUnderline().run();
    } else if (name === 'bulletList') {
      chain?.toggleBulletList().run();
    } else {
      chain?.toggleOrderedList().run();
    }
  }

  /** The heading level at the cursor, or 0 for normal text. */
  public get heading(): number {
    return [2, 3].find(level => this.editor?.isActive('heading', {level})) ?? 0;
  }

  public setHeading(event: Event): void {
    const level = Number((event.target as HTMLSelectElement).value);
    const chain = this.editor?.chain().focus();
    if (level) {
      chain?.setHeading({level: level as 2 | 3}).run();
    } else {
      chain?.setParagraph().run();
    }
  }

  public setLink(): void {
    if (!this.editor) {
      return;
    }
    const url = window.prompt('Link address (leave empty to remove the link)', this.editor.getAttributes('link')['href'] ?? 'https://');
    if (url === null) {
      return;
    }
    const chain = this.editor.chain().focus().extendMarkRange('link');
    (url.trim() && url.trim() !== 'https://' ? chain.setLink({href: url.trim()}) : chain.unsetLink()).run();
  }

  public get inTable(): boolean {
    return !!this.editor?.isActive('table');
  }

  public table(action: 'insert' | 'addRow' | 'addColumn' | 'deleteRow' | 'deleteColumn' | 'delete'): void {
    const chain = this.editor?.chain().focus();
    const actions = {
      insert: () => chain?.insertTable({rows: 3, cols: 2, withHeaderRow: true}),
      addRow: () => chain?.addRowAfter(),
      addColumn: () => chain?.addColumnAfter(),
      deleteRow: () => chain?.deleteRow(),
      deleteColumn: () => chain?.deleteColumn(),
      delete: () => chain?.deleteTable()
    };
    actions[action]()?.run();
  }
}
