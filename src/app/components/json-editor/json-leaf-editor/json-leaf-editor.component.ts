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
import { sortify } from 'ejfdelgado-common-ts';
import { JsonNodeDialog, JsonNodeDialogData } from './json-node-dialog/json-node-dialog';
import {
    coerceToJsonType,
    convertToJsonType,
    detectJsonType,
    JSON_LEAF_TYPES,
    JsonValueType
} from '../json-value-tools';

// Editor of a single json value with its type selector.
// Primitives are edited inline; objects and arrays (when in types) show their sortify
// representation, and clicking it opens a dialog with json-node to edit them.
@Component({
    selector: 'json-leaf-editor',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
    ],
    templateUrl: './json-leaf-editor.component.html',
    providers: [
        {
            provide: NG_VALUE_ACCESSOR,
            useExisting: forwardRef(() => JsonLeafEditorComponent),
            multi: true
        }
    ],
    styleUrls: ["./json-leaf-editor.component.scss"],
})
export class JsonLeafEditorComponent implements ControlValueAccessor {

    @Input() placeholder: string | null = '';
    // Types the user can pick
    @Input() types: JsonValueType[] = JSON_LEAF_TYPES;

    value: any = null;
    disabled = false;

    onChange: any = () => { };
    onTouched: any = () => { };

    constructor(
        private cdr: ChangeDetectorRef,
        private dialog: MatDialog,
    ) { }

    writeValue(obj: any): void {
        this.value = obj === undefined ? null : obj;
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

    detectType(v: any) {
        return detectJsonType(v);
    }

    // Canonical json of an object or array (sorted keys)
    previewJson(): string {
        return sortify(this.value);
    }

    editJson() {
        if (this.disabled) {
            return;
        }
        const data: JsonNodeDialogData = {
            value: this.value,
            title: this.placeholder,
        };
        const dialogRef = this.dialog.open(JsonNodeDialog, {
            width: '800px',
            maxWidth: '95vw',
            autoFocus: false,
            data,
        });
        dialogRef.afterClosed().subscribe((result: { value: any } | undefined) => {
            this.onTouched();
            if (result) {
                this.value = result.value;
                this.onChange(this.value);
            }
            // afterClosed runs outside any template event and the app is zoneless
            this.cdr.markForCheck();
        });
    }

    updateValue(value: any) {
        const type = this.detectType(this.value);
        if (type === "number" && (value === null || value === '')) {
            // Empty number input
            value = 0;
        }
        this.value = coerceToJsonType(type, value);
        this.onChange(this.value);
    }

    changeType(type: JsonValueType) {
        this.value = convertToJsonType(this.value, type);
        this.onChange(this.value);
        this.onTouched();
    }
}
