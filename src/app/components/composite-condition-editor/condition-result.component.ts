import { Component, Input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

// Green check when a condition is true, red cross when it is false
@Component({
    selector: 'app-condition-result',
    standalone: true,
    imports: [MatIconModule],
    template: `
        <mat-icon [class.is_true]="value" [class.is_false]="!value" [title]="detail || 'Result: ' + value">
            {{ value ? 'check_circle' : 'cancel' }}
        </mat-icon>
    `,
    styles: [`
        :host {
            display: flex;
            flex: none;
            cursor: default;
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
    @Input() value = false;
    // Tooltip, e.g. 41 >= 18 → true
    @Input() detail: string | null = null;
}
