import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  forwardRef,
  Input,
  OnChanges,
  Output,
} from '@angular/core';
import {
  AbstractControl,
  ControlValueAccessor,
  FormsModule,
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  ValidationErrors,
  Validator,
} from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { CustomDate, CustomDateTime, getCurentIANAZone, IANAType } from '@mytypes/fieldsTypes';
import { IANA_TIME_ZONES } from '@mytypes/IANATimeZones';
import { TranslatePipe } from 'src/app/pipes/translate.pipe';
import { DateFieldComponent } from '../date-field/date-field';
import {
  buildWallClock,
  describeCustomDateTime,
  epochToCustomDate,
  epochToWallClock,
  isValidCustomDateTime,
  resolveZone,
  wallClockToEpoch,
} from './custom-date-time.utils';

export type Meridiem = 'AM' | 'PM';

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = Math.trunc(Number(value));
  if (value === null || value === '' || !Number.isFinite(n)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, n));
};

/**
 * Edits a CustomDateTime: the date with app-date-field, hour / minute / second number
 * inputs, AM/PM and the IANA time zone. minDate / maxDate (both included) are instants
 * and may carry any zone: they are compared by epoch and shown in the selected zone.
 * Changing the zone keeps the wall clock on screen and recomputes the instant.
 */
@Component({
  selector: 'app-date-time-field',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    DateFieldComponent,
    TranslatePipe,
  ],
  templateUrl: './date-time-field.html',
  styleUrl: './date-time-field.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DateTimeFieldComponent),
      multi: true,
    },
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => DateTimeFieldComponent),
      multi: true,
    },
  ],
})
export class DateTimeFieldComponent implements ControlValueAccessor, Validator, OnChanges {
  // Nullable so it can be bound straight from `| translate | async`
  @Input() label: string | null = '';
  // Both included; each one may use its own time zone
  @Input() minDate: CustomDateTime | null = null;
  @Input() maxDate: CustomDateTime | null = null;
  @Input() set value(val: CustomDateTime | null) {
    this.writeValue(val);
  }
  @Output() valueChange = new EventEmitter<CustomDateTime | null>();

  readonly timeZones = IANA_TIME_ZONES;

  date: CustomDate | null = null;
  hour = 12; // 1..12
  minute = 0;
  second = 0;
  meridiem: Meridiem = 'AM';
  timeZone: IANAType = getCurentIANAZone();
  disabled = false;

  // minDate / maxDate seen as calendar days in the selected zone, for app-date-field
  dateMin: CustomDate | null = null;
  dateMax: CustomDate | null = null;
  minText = '';
  maxText = '';

  private current: CustomDateTime | null = null;
  private onChange: (value: CustomDateTime | null) => void = () => {};
  private onTouched: () => void = () => {};
  private onValidatorChange: () => void = () => {};

  constructor(private cdr: ChangeDetectorRef) {}

  ngOnChanges(): void {
    this.refreshLimits();
    this.onValidatorChange();
  }

  // ControlValueAccessor

  writeValue(value: CustomDateTime | null): void {
    // A missing zone falls back to the runtime zone
    this.timeZone = resolveZone(value?.timeZone);
    if (isValidCustomDateTime(value)) {
      this.current = { epoch: value.epoch, timeZone: this.timeZone };
      this.showEpoch(value.epoch);
    } else {
      this.current = null;
      this.date = null;
      this.hour = 12;
      this.minute = 0;
      this.second = 0;
      this.meridiem = 'AM';
    }
    this.refreshLimits();
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (value: CustomDateTime | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
    this.cdr.markForCheck();
  }

  // Validator: flags values written from outside the range (user edits get clamped)

  validate(_control: AbstractControl): ValidationErrors | null {
    const value = this.current;
    if (!value) {
      return null;
    }
    if (isValidCustomDateTime(this.minDate) && value.epoch < this.minDate.epoch) {
      return { customDateTimeMin: { min: this.minDate } };
    }
    if (isValidCustomDateTime(this.maxDate) && value.epoch > this.maxDate.epoch) {
      return { customDateTimeMax: { max: this.maxDate } };
    }
    return null;
  }

  registerOnValidatorChange(fn: () => void): void {
    this.onValidatorChange = fn;
  }

  // User changes

  onDateChange(date: CustomDate | null) {
    this.date = date;
    this.commit();
  }

  // Bound to (change): runs on blur, Enter or the spinner, not on every keystroke
  onTimeChange() {
    this.hour = clampInt(this.hour, 1, 12, 12);
    this.minute = clampInt(this.minute, 0, 59, 0);
    this.second = clampInt(this.second, 0, 59, 0);
    this.commit();
  }

  onMeridiemChange(meridiem: Meridiem) {
    this.meridiem = meridiem;
    this.commit();
  }

  onTimeZoneChange(zone: IANAType) {
    this.timeZone = zone;
    // Limits are instants: their calendar days depend on the zone
    this.refreshLimits();
    this.commit();
  }

  formatZone(zone: string): string {
    return zone.replace(/_/g, ' ');
  }

  // Internals

  private get hour24(): number {
    return (this.hour % 12) + (this.meridiem === 'PM' ? 12 : 0);
  }

  private showEpoch(epoch: number) {
    const wall = epochToWallClock(epoch, this.timeZone);
    this.date = { yearMonthDay: epochToCustomDate(epoch, this.timeZone).yearMonthDay };
    this.meridiem = wall.hour >= 12 ? 'PM' : 'AM';
    this.hour = wall.hour % 12 === 0 ? 12 : wall.hour % 12;
    this.minute = wall.minute;
    this.second = wall.second;
  }

  private commit() {
    const wall = buildWallClock(this.date, this.hour24, this.minute, this.second);
    let value: CustomDateTime | null = null;
    if (wall) {
      let epoch = wallClockToEpoch(wall, this.timeZone);
      // Keep user edits inside [minDate, maxDate], comparing instants whatever their zones
      if (isValidCustomDateTime(this.minDate) && epoch < this.minDate.epoch) {
        epoch = this.minDate.epoch;
      }
      if (isValidCustomDateTime(this.maxDate) && epoch > this.maxDate.epoch) {
        epoch = this.maxDate.epoch;
      }
      // Re-read the fields: reflects clamping and DST-skipped times
      this.showEpoch(epoch);
      value = { epoch, timeZone: this.timeZone };
    }
    this.current = value;
    this.onChange(value);
    this.onTouched();
    this.valueChange.emit(value);
    this.cdr.markForCheck();
  }

  private refreshLimits() {
    const min = isValidCustomDateTime(this.minDate) ? this.minDate : null;
    const max = isValidCustomDateTime(this.maxDate) ? this.maxDate : null;
    this.dateMin = min ? epochToCustomDate(min.epoch, this.timeZone) : null;
    this.dateMax = max ? epochToCustomDate(max.epoch, this.timeZone) : null;
    this.minText = min ? describeCustomDateTime({ epoch: min.epoch, timeZone: this.timeZone }) : '';
    this.maxText = max ? describeCustomDateTime({ epoch: max.epoch, timeZone: this.timeZone }) : '';
  }
}
