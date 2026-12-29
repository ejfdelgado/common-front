import {
    ChangeDetectorRef,
    Component,
    Input,
    forwardRef
} from '@angular/core';
import {
    ControlValueAccessor,
    NG_VALUE_ACCESSOR
} from '@angular/forms';
import { CommonModule } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import {
    CompositeConditionDataType,
    compositeConditionToText,
} from 'ejfdelgado-common-ts';
import { ConditionResult, compositeConditionResult } from '@components/condition-editor/condition-tools';
import { ConditionResultComponent } from './condition-result.component';
import {
    CompositeConditionDialog,
    CompositeConditionDialogData,
    CompositeConditionDialogResult
} from './composite-condition-dialog/composite-condition-dialog';

// Shows a tree of conditions as read only text, e.g. a > 1 AND (b == 2 OR c == 3),
// and edits it in a dialog
@Component({
    selector: 'app-composite-condition-editor',
    standalone: true,
    imports: [
        CommonModule,
        MatIconModule,
        ConditionResultComponent,
    ],
    templateUrl: './composite-condition-editor.component.html',
    providers: [
        {
            provide: NG_VALUE_ACCESSOR,
            useExisting: forwardRef(() => CompositeConditionEditorComponent),
            multi: true
        }
    ],
    styleUrls: ['./composite-condition-editor.component.scss'],
})
export class CompositeConditionEditorComponent implements ControlValueAccessor {

    @Input() placeholder: string | null = '';
    // Json used to pick the variables paths
    @Input() json: any = {};

    value: CompositeConditionDataType | null = null;
    text = '';
    disabled = false;

    onChange: any = () => { };
    onTouched: any = () => { };

    constructor(
        private dialog: MatDialog,
        private cdr: ChangeDetectorRef,
    ) { }

    writeValue(obj: any): void {
        this.setValue(obj?.kind === 'LEAF' || obj?.kind === 'GROUP' ? obj : null);
        this.cdr.markForCheck();
    }

    registerOnChange(fn: any): void {
        this.onChange = fn;
    }

    registerOnTouched(fn: any): void {
        this.onTouched = fn;
    }

    setDisabledState(isDisabled: boolean): void {
        this.disabled = isDisabled;
        this.cdr.markForCheck();
    }

    // Result against json, which may change while the value does not
    result(): ConditionResult {
        return compositeConditionResult(this.value, this.json);
    }

    private setValue(value: CompositeConditionDataType | null) {
        this.value = value;
        this.text = compositeConditionToText(value);
    }

    edit() {
        if (this.disabled) {
            return;
        }
        const data: CompositeConditionDialogData = {
            json: this.json ?? {},
            value: this.value,
            title: this.placeholder,
        };
        const dialogRef = this.dialog.open<CompositeConditionDialog, CompositeConditionDialogData, CompositeConditionDialogResult>(
            CompositeConditionDialog, {
            // As wide as the display allows; maxWidth overrides the 80vw default of Material
            width: '95vw',
            maxWidth: '95vw',
            autoFocus: false,
            // Avoid losing the edition with a click outside: use Accept or Cancel
            disableClose: true,
            data,
        });
        dialogRef.afterClosed().subscribe((result) => {
            this.onTouched();
            if (result) {
                this.setValue(result.value);
                this.onChange(this.value);
            }
            // afterClosed runs outside any template event and the app is zoneless:
            // mark this view and its ancestors dirty so the next tick refreshes them
            this.cdr.markForCheck();
        });
    }
}
