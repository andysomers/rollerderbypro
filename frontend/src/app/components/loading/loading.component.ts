import { Component, OnDestroy, ChangeDetectionStrategy } from '@angular/core';

@Component({
  selector: 'app-loading',
  templateUrl: './loading.component.html',
  styleUrls: ['./loading.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class LoadingComponent implements OnDestroy {
  visible: boolean = false;

  private timeout: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.timeout = setTimeout(() => (this.visible = true), 100);
  }

  ngOnDestroy(): void {
    clearTimeout(this.timeout);
  }
}
