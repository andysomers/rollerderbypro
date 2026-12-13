import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { Tabs } from '../../models/tabs';
import { Tab } from '../../models/tab';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-tabs',
  templateUrl: './tabs.component.html',
  styleUrls: ['./tabs.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IconComponent],
})
export class TabsComponent {
  @Input() tabs: Tabs = Tabs.of([]);

  constructor() {}

  public goBack(): void {
    if (this.tabs.goBack) {
      this.tabs.goBack();
    }
  }

  onClick(tab: Tab) {
    if (tab.enabled && tab.onClick) {
      tab.onClick();
    }
  }
}
