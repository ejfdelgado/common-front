import { Component, Input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { ConditionResult, conditionResultText } from '@components/condition-editor/condition-tools';

// Green check when a condition is true, red cross when it is false, gray question mark when it
// is only known when the flow runs
@Component({
    selector: 'app-condition-result',
    standalone: true,
    imports: [MatIconModule],
    template: `
        <mat-icon [class.is_true]="value === true" [class.is_false]="value === false"
            [title]="detail || label + ': ' + resultText(value)">
            {{ value === null ? 'help' : value ? 'check_circle' : 'cancel' }}
        </mat-icon>
    `,
    styles: [`
        :host {
            display: flex;
            flex: none;
            cursor: default;
            color: gray;
        }

        .is_true {
            color: rgb(46, 160, 67);
        }

        .is_false {
            color: rgb(218, 54, 51);
        }
    `],
})
export class ConditionResultComponent {
    @Input() value: ConditionResult = false;
    // Tooltip, e.g. 41 >= 18 → true. When missing, the label and the result.
    @Input() detail: string | null = null;
    @Input() label = 'Result with the current data';

    readonly resultText = conditionResultText;
}
