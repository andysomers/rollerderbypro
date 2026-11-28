import {ChangeDetectionStrategy, Component, DestroyRef, inject, Input, signal} from "@angular/core";
import {DomSanitizer, SafeHtml} from "@angular/platform-browser";
import {takeUntilDestroyed} from "@angular/core/rxjs-interop";
import {SvgService} from "../../services/svg.service";

@Component({
    selector: 'app-icon',
    templateUrl: './icon.component.html',
    styleUrls: ['./icon.component.scss'],
    standalone: false,
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class IconComponent {
  @Input()
  public set name(name: string) {
    if (name && name !== this._name) {
      this._name = name;
      this.loadIcon();
    }
  }

  public svgContent = signal<SafeHtml>('');

  private _name = '';
  private destroyRef = inject(DestroyRef);

  constructor(
    private svgService: SvgService,
    private sanitizer: DomSanitizer
  ) {}

  private loadIcon(): void {
    this.svgService.oneByName(this._name)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(svg => {
        this.svgContent.set(this.sanitizer.bypassSecurityTrustHtml(svg));
      });
  }
}
