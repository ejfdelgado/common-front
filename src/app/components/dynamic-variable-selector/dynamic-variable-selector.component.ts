import {
    ChangeDetectorRef,
    Component,
    Input,
    forwardRef
} from '@angular/core';
import {
    ControlValueAccessor,
    FormsModule,
    NG_VALUE_ACCESSOR
} from '@angular/forms';
import { CommonModule } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { JsonPathEditorComponent } from '@components/json-path-editor/json-path-editor.component';
import { JsonLeafEditorComponent } from '@components/json-editor/json-leaf-editor/json-leaf-editor.component';
import { JSON_VALUE_TYPES, JsonValueType } from '@components/json-editor/json-value-tools';
import { DynamicVariableRef, DynamicVariableType, VARIABLE_TYPE, dynamicVariableToText, resolveJsonPath, stringifyValue } from 'ejfdelgado-common-ts';
import { FunctionDialog, FunctionDialogData, FunctionDialogResult } from './function-dialog/function-dialog';

// Edits a constant, a path inside json, or a function, which is edited in a dialog
@Component({
    selector: 'dynamic-variable-selector',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        JsonPathEditorComponent,
        JsonLeafEditorComponent,
        MatIconModule,
    ],
    templateUrl: './dynamic-variable-selector.component.html',
    providers: [
        {
            provide: NG_VALUE_ACCESSOR,
            useExisting: forwardRef(() => DynamicVariableSelectorComponent),
            multi: true
        }
    ],
    styleUrls: ["./dynamic-variable-selector.component.scss"],
})
export class DynamicVariableSelectorComponent implements ControlValueAccessor {

    @Input() placeholder: string | null = '';
    // Json used to pick the path when the type is VAR
    @Input() json: any = {};
    // When true the VAR path can also point to objects and arrays, not only leafs
    @Input() allowNonLeaf: boolean = false;
    // Types of constant the user can pick. Objects and arrays are edited in a dialog.
    @Input() leafTypes: JsonValueType[] = JSON_VALUE_TYPES;

    readonly variableTypes = VARIABLE_TYPE;

    value: DynamicVariableRef = DynamicVariableSelectorComponent.emptyValue();
    disabled = false;

    onChange: any = () => { };
    onTouched: any = () => { };

    constructor(
        private cdr: ChangeDetectorRef,
        private dialog: MatDialog,
    ) { }

    static emptyValue(): DynamicVariableRef {
        return {
            type: 'CONS',
            constant: null,
            variable: '',
        };
    }

    writeValue(obj: any): void {
        this.value = Object.assign(DynamicVariableSelectorComponent.emptyValue(), obj ?? {});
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

    // Each change emits a new object so that forms detect it
    private update(partial: Partial<DynamicVariableRef>) {
        this.value = { ...this.value, ...partial };
        this.onChange(this.value);
        this.cdr.markForCheck();
    }

    changeType(type: DynamicVariableType) {
        this.update({ type });
        this.onTouched();
    }

    changeConstant(constant: any) {
        this.update({ constant });
    }

    // JSON.stringify of the value found at the selected path inside json
    previewValue(): string {
        const path = this.value.variable;
        if (!path) {
            return '';
        }
        return stringifyValue(resolveJsonPath(this.json, path));
    }

    changeVariable(variable: string | null) {
        this.update({ variable: variable ?? '' });
        this.onTouched();
    }

    // E.g. sum(person.age, 5)
    functionText(): string {
        return dynamicVariableToText(this.value);
    }

    editFunction() {
        if (this.disabled) {
            return;
        }
        const data: FunctionDialogData = {
            json: this.json ?? {},
            value: this.value.func ?? null,
            title: this.placeholder,
        };
        const dialogRef = this.dialog.open<FunctionDialog, FunctionDialogData, FunctionDialogResult>(FunctionDialog, {
            width: '800px',
            maxWidth: '95vw',
            autoFocus: false,
            // Avoid losing the edition with a click outside: use Accept or Cancel
            disableClose: true,
            data,
        });
        dialogRef.afterClosed().subscribe((result) => {
            this.onTouched();
            if (result) {
                this.update({ func: result.value });
            }
            // afterClosed runs outside any template event and the app is zoneless
            this.cdr.markForCheck();
        });
    }
}
