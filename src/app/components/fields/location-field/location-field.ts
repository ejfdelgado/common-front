import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  forwardRef,
  Input,
  Output,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { CustomLocation } from '@mytypes/fieldsTypes';
import { TranslatePipe } from 'src/app/pipes/translate.pipe';
import { LocationFieldDialogComponent, LocationFieldDialogData } from './location-field-dialog';

/**
 * Read-only view of a CustomLocation (address + complement) with a pencil that opens
 * LocationFieldDialogComponent. Works with [formControl], [(ngModel)] or
 * [value] + (valueChange).
 */
@Component({
  selector: 'app-location-field',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, TranslatePipe],
  templateUrl: './location-field.html',
  styleUrl: './location-field.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => LocationFieldComponent),
      multi: true,
    },
  ],
})
export class LocationFieldComponent implements ControlValueAccessor {
  // Nullable so it can be bound straight from `| translate | async`
  @Input() label: string | null = '';
  // Title of the dialog; falls back to label, then to the translated default
  @Input() dialogTitle: string | null = '';
  @Input() set value(val: CustomLocation | null) {
    this._value = val;
    this.cdr.markForCheck();
  }
  get value(): CustomLocation | null {
    return this._value;
  }
  @Output() valueChange = new EventEmitter<CustomLocation>();

  disabled = false;
  private _value: CustomLocation | null = null;
  private onChange: (value: CustomLocation | null) => void = () => {};
  private onTouched: () => void = () => {};

  constructor(
    private cdr: ChangeDetectorRef,
    private dialog: MatDialog,
  ) {}

  writeValue(value: CustomLocation | null): void {
    this._value = value;
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (value: CustomLocation | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
    this.cdr.markForCheck();
  }

  openEditor() {
    if (this.disabled) {
      return;
    }
    const data: LocationFieldDialogData = {
      location: this._value,
      title: this.dialogTitle || this.label || undefined,
    };
    const ref = this.dialog.open<LocationFieldDialogComponent, LocationFieldDialogData, CustomLocation | null>(
      LocationFieldDialogComponent,
      {
        data,
        disableClose: true,
        width: '560px',
        maxWidth: '95vw',
      },
    );
    ref.afterClosed().subscribe((result) => {
      this.onTouched();
      // null / undefined means Cancel: keep the original value untouched
      if (!result) {
        return;
      }
      this._value = result;
      this.onChange(result);
      this.valueChange.emit(result);
      this.cdr.markForCheck();
    });
  }
}
