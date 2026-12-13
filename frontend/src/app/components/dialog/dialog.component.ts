import {
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { DialogService } from '../../services/dialog.service';
import { BehaviorSubject } from 'rxjs';
import { DialogOptions } from '../../models/dialog-options';
import { Subscriptions } from '../../tools/subscriptions';
import { IconComponent } from '../icon/icon.component';
import { AsyncPipe } from '@angular/common';

@Component({
  selector: 'app-dialog',
  templateUrl: './dialog.component.html',
  styleUrls: ['./dialog.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IconComponent, AsyncPipe],
})
export class DialogComponent implements OnDestroy {
  private dialogService = inject(DialogService);

  @ViewChild('dialog') dialog!: ElementRef;
  @ViewChild('glassPane') glassPane!: ElementRef;
  @ViewChild('confirm') confirm!: ElementRef;

  dialogOptions$: BehaviorSubject<DialogOptions | undefined> =
    new BehaviorSubject<DialogOptions | undefined>(undefined);
  private subscriptions: Subscriptions = new Subscriptions();

  constructor() {
    this.subscriptions.add(
      this.dialogService.dialogOptions$.subscribe((dialogOptions) => {
        this.dialogOptions$.next(dialogOptions);
        if (!dialogOptions) {
          return;
        }
        setTimeout(() => this.confirm.nativeElement.focus());
      }),
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  public onConfirm(): void {
    const onConfirm = this.dialogOptions$.getValue()?.onConfirm;
    this.dialogService.reset();
    if (onConfirm) {
      onConfirm();
    }
  }

  public onCancel(): void {
    const onCancel = this.dialogOptions$.getValue()?.onCancel;
    this.dialogService.reset();
    if (onCancel) {
      onCancel();
    }
  }

  @HostListener('document:mouseup', ['$event'])
  handleDocumentClick(event: MouseEvent): void {
    if (!this.dialog || !this.glassPane) {
      return;
    }
    const glassClick = this.glassPane.nativeElement.contains(event.target);
    const dialogClick = this.dialog.nativeElement.contains(event.target);
    if (glassClick && !dialogClick) {
      this.onCancel();
    }
  }

  @HostListener('document:keydown.escape')
  handleEscapePress(): void {
    if (!this.dialog || !this.glassPane) {
      return;
    }
    this.onCancel();
  }

  @HostListener('document:keydown.enter')
  handleEnterPress(): void {
    if (!this.dialog || !this.glassPane) {
      return;
    }
    this.onConfirm();
  }
}
