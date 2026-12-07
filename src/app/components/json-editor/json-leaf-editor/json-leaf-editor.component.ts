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
import {
    coerceToJsonType,
    convertToJsonType,
    detectJsonType,
    JSON_LEAF_TYPES,
    JsonValueType
} from '../json-value-tools';

// Editor of a single primitive json value (the leaf editor of json-editor) with its type selector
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

    constructor(private cdr: ChangeDetectorRef) { }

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
