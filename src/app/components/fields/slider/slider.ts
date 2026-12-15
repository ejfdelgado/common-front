import { CommonModule } from '@angular/common';
import {
  Component,
  forwardRef,
  ChangeDetectionStrategy,
  Input,
  ChangeDetectorRef
} from '@angular/core';
import {
  ControlValueAccessor,
  NG_VALUE_ACCESSOR
} from '@angular/forms';
import { DomSanitizer } from '@angular/platform-browser';
import { CommonComponent } from '@components/common.component';
import { SliderDetailDataType } from '@mytypes/fieldsTypes';
import { FullscreenService } from '@services/fullscreen.service';

@Component({
  selector: 'app-slider',
  standalone: true,
  imports: [
    CommonModule,
  ],
  templateUrl: './slider.html',
  styleUrls: ['./slider.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => SliderComponent),
      multi: true
    }
  ]
})
export class SliderComponent extends CommonComponent implements ControlValueAccessor {

  @Input() label: string | null = "Value";
  @Input() config!: SliderDetailDataType;
  value: number | null = 0;
  disabled = false;

  constructor(
    public cdr: ChangeDetectorRef,
    public override sanitizer: DomSanitizer,
    public override fullScreenSrv: FullscreenService,
  ) {
    super(sanitizer, fullScreenSrv);
  }

  writeValue(value: number | null): void {
    this.value = value;
    try {
      this.cdr.detectChanges();
    } catch (err) { }
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  onSliderChange(event: Event): void {
    if (this.disabled) return;
    const input = event.target as HTMLInputElement;
    this.value = Number(input.value);
    this.onChange(this.value);
    this.onTouched();
  }

  /**
   * Live update while typing in the number box. Only applied when the text is
   * already a final value (in range, canonical form): the [value] binding then
   * writes back the same text, so partial input such as "1." or "-" is never
   * overwritten mid-typing. Anything else waits for commit.
   */
  onNumberInput(event: Event): void {
    if (this.disabled) return;
    const input = event.target as HTMLInputElement;
    const typed = input.valueAsNumber;
    if (!Number.isFinite(typed) || String(typed) !== input.value) return;
    if (this.clamp(typed) !== typed) return;
    this.setValueAndEmit(typed);
  }

  /**
   * On change (Enter, blur, spinner): clamp to [min, max] keeping any precision
   * (step is not enforced) and rewrite the box. Empty or invalid text reverts
   * to the current value.
   */
  onNumberCommit(event: Event): void {
    if (this.disabled) return;
    const input = event.target as HTMLInputElement;
    const typed = input.valueAsNumber;
    if (Number.isFinite(typed)) {
      this.setValueAndEmit(this.clamp(typed));
    }
    // Written directly: when the value did not change, the binding would not
    input.value = String(this.value ?? this.getMin());
    this.onTouched();
  }

  private setValueAndEmit(next: number): void {
    if (next === this.value) return;
    this.value = next;
    this.onChange(this.value);
  }

  private clamp(raw: number): number {
    return Math.min(this.getMax(), Math.max(this.getMin(), raw));
  }

  getStep() {
    if (this.config && typeof this.config.step == 'number' && this.config.step > 0) {
      return this.config.step;
    }
    return 1;
  }

  getMin() {
    if (this.config) {
      return this.config.min;
    }
    return 0;
  }

  getMax() {
    if (this.config) {
      return this.config.max;
    }
    return 100;
  }
}
