import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  forwardRef,
  inject,
  Input,
  OnChanges,
  Output,
} from '@angular/core';
import {
  AbstractControl,
  ControlValueAccessor,
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  ValidationErrors,
  Validator,
} from '@angular/forms';
import { provideMomentDateAdapter } from '@angular/material-moment-adapter';
import { MAT_DATE_LOCALE } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { CustomDate } from '@mytypes/fieldsTypes';
import { TranslateService } from '@services/translate.service';
import moment, { Moment } from 'moment';
import { TranslatePipe } from 'src/app/pipes/translate.pipe';
import {
  compareYearMonthDay,
  daysInMonth,
  formatCustomDate,
  parseCustomDate,
  todayYearMonthDay,
  YearMonthDay,
} from './custom-date.utils';

const range = (from: number, to: number): number[] =>
  from > to ? [] : Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * Edits a CustomDate with three selects (year, month by name, day) plus a calendar.
 * Day options follow the selected month/year, and every option respects
 * minDate / maxDate (both included). Selects and calendar stay in sync both ways.
 * The value is null until year, month and day are all chosen.
 */
@Component({
  selector: 'app-date-field',
  standalone: true,
  imports: [CommonModule, MatFormFieldModule, MatSelectModule, MatDatepickerModule, TranslatePipe],
  templateUrl: './date-field.html',
  styleUrl: './date-field.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DateFieldComponent),
      multi: true,
    },
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => DateFieldComponent),
      multi: true,
    },
    // Own adapter so the calendar speaks the user's language without touching the app-wide one
    provideMomentDateAdapter(),
    { provide: MAT_DATE_LOCALE, useFactory: () => inject(TranslateService).getCurrentLanguage() },
  ],
})
export class DateFieldComponent implements ControlValueAccessor, Validator, OnChanges {
  // Nullable so it can be bound straight from `| translate | async`
  @Input() label: string | null = '';
  // Both included. Without them the range is yearsBefore / yearsAfter around today
  @Input() minDate: CustomDate | null = null;
  @Input() maxDate: CustomDate | null = null;
  @Input() yearsBefore = 100;
  @Input() yearsAfter = 20;
  @Input() set value(val: CustomDate | null) {
    this.writeValue(val);
  }
  @Output() valueChange = new EventEmitter<CustomDate | null>();

  year: number | null = null;
  month: number | null = null;
  day: number | null = null;
  disabled = false;

  yearOptions: number[] = [];
  monthOptions: number[] = [];
  dayOptions: number[] = [];
  min!: YearMonthDay;
  max!: YearMonthDay;
  minMoment: Moment | null = null;
  maxMoment: Moment | null = null;
  calendarValue: Moment | null = null;
  calendarStartAt: Moment | null = null;

  private onChange: (value: CustomDate | null) => void = () => {};
  private onTouched: () => void = () => {};
  private onValidatorChange: () => void = () => {};

  constructor(private cdr: ChangeDetectorRef) {
    this.refresh();
  }

  ngOnChanges(): void {
    this.refresh();
    this.onValidatorChange();
  }

  // ControlValueAccessor

  writeValue(value: CustomDate | null): void {
    const ymd = parseCustomDate(value);
    this.year = ymd?.year ?? null;
    this.month = ymd?.month ?? null;
    this.day = ymd?.day ?? null;
    this.refresh();
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (value: CustomDate | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
    this.cdr.markForCheck();
  }

  // Validator: Validators.required covers "nothing chosen"; this covers the rest

  validate(_control: AbstractControl): ValidationErrors | null {
    const chosen = [this.year, this.month, this.day].filter((v) => v != null).length;
    if (chosen === 0) {
      return null;
    }
    const ymd = this.selected();
    if (!ymd) {
      return { customDateIncomplete: true };
    }
    if (compareYearMonthDay(ymd, this.min) < 0) {
      return { customDateMin: { min: formatCustomDate(this.min).yearMonthDay } };
    }
    if (compareYearMonthDay(ymd, this.max) > 0) {
      return { customDateMax: { max: formatCustomDate(this.max).yearMonthDay } };
    }
    return null;
  }

  registerOnValidatorChange(fn: () => void): void {
    this.onValidatorChange = fn;
  }

  // Select changes

  onYearChange(year: number) {
    this.year = year;
    this.clampToRange();
    this.commit();
  }

  onMonthChange(month: number) {
    this.month = month;
    this.clampToRange();
    this.commit();
  }

  onDayChange(day: number) {
    this.day = day;
    this.commit();
  }

  // Calendar change
  onCalendarChange(date: Moment | null) {
    if (!date || !date.isValid()) {
      return;
    }
    this.year = date.year();
    this.month = date.month() + 1;
    this.day = date.date();
    this.commit();
  }

  onSelectClosed() {
    this.onTouched();
  }

  // Internals

  private selected(): YearMonthDay | null {
    if (this.year == null || this.month == null || this.day == null) {
      return null;
    }
    return { year: this.year, month: this.month, day: this.day };
  }

  /**
   * After the year or month changes, pull month and day back inside what is allowed,
   * e.g. 31 March -> February gives 28/29, or a month before minDate gives minDate's month.
   */
  private clampToRange() {
    this.refresh();
    if (this.month != null && this.monthOptions.length && !this.monthOptions.includes(this.month)) {
      this.month = this.month < this.monthOptions[0] ? this.monthOptions[0] : this.monthOptions[this.monthOptions.length - 1];
      this.refresh();
    }
    if (this.day != null && this.dayOptions.length && !this.dayOptions.includes(this.day)) {
      this.day = this.day < this.dayOptions[0] ? this.dayOptions[0] : this.dayOptions[this.dayOptions.length - 1];
      this.refresh();
    }
  }

  private commit() {
    this.refresh();
    const ymd = this.selected();
    const value = ymd ? formatCustomDate(ymd) : null;
    this.onChange(value);
    this.onTouched();
    this.valueChange.emit(value);
    this.cdr.markForCheck();
  }

  /** Recomputes limits, option lists and the calendar state from year / month / day. */
  private refresh() {
    const today = todayYearMonthDay();
    this.min = parseCustomDate(this.minDate) ?? { year: today.year - this.yearsBefore, month: 1, day: 1 };
    this.max = parseCustomDate(this.maxDate) ?? { year: today.year + this.yearsAfter, month: 12, day: 31 };
    const { min, max } = this;

    // Newest first, the usual order for year pickers
    this.yearOptions = range(min.year, max.year).reverse();

    let firstMonth = 1;
    let lastMonth = 12;
    if (this.year === min.year) firstMonth = min.month;
    if (this.year === max.year) lastMonth = max.month;
    this.monthOptions = range(firstMonth, lastMonth);

    let firstDay = 1;
    let lastDay = this.month == null ? 31 : daysInMonth(this.year, this.month);
    if (this.year === min.year && this.month === min.month) firstDay = min.day;
    if (this.year === max.year && this.month === max.month) lastDay = Math.min(lastDay, max.day);
    this.dayOptions = range(firstDay, lastDay);

    // A value written from outside the range is still shown (the validator flags it)
    this.yearOptions = this.withSelected(this.yearOptions, this.year, true);
    this.monthOptions = this.withSelected(this.monthOptions, this.month);
    this.dayOptions = this.withSelected(this.dayOptions, this.day);

    this.minMoment = this.toMoment(min);
    this.maxMoment = this.toMoment(max);
    const selected = this.selected();
    this.calendarValue = selected ? this.toMoment(selected) : null;
    // With a partial choice the calendar opens on it, otherwise on today kept inside the range
    let startAt: YearMonthDay = {
      year: this.year ?? today.year,
      month: this.month ?? (this.year == null ? today.month : 1),
      day: 1,
    };
    if (compareYearMonthDay(startAt, min) < 0) startAt = min;
    if (compareYearMonthDay(startAt, max) > 0) startAt = max;
    this.calendarStartAt = this.calendarValue ?? this.toMoment(startAt);
  }

  private withSelected(options: number[], selected: number | null, descending = false): number[] {
    if (selected == null || options.includes(selected)) {
      return options;
    }
    return [...options, selected].sort((a, b) => (descending ? b - a : a - b));
  }

  private toMoment(ymd: YearMonthDay): Moment {
    return moment({ year: ymd.year, month: ymd.month - 1, date: ymd.day });
  }
}
