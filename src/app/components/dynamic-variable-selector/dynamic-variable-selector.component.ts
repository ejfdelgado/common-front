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
import { JsonPathEditorComponent } from '@components/json-path-editor/json-path-editor.component';
import { JsonLeafEditorComponent } from '@components/json-editor/json-leaf-editor/json-leaf-editor.component';
import { JSON_VALUE_TYPES } from '@components/json-editor/json-value-tools';
import { DynamicVariableRef, DynamicVariableType, VARIABLE_TYPE } from 'types/DynamicVariables';
import { resolveJsonPath, stringifyValue } from './dynamic-variable-tools';

@Component({
    selector: 'dynamic-variable-selector',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        JsonPathEditorComponent,
        JsonLeafEditorComponent,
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

    readonly variableTypes = VARIABLE_TYPE;
    // Constants can also be objects and arrays, edited in a dialog
    readonly leafTypes = JSON_VALUE_TYPES;

    value: DynamicVariableRef = DynamicVariableSelectorComponent.emptyValue();
    disabled = false;

    onChange: any = () => { };
    onTouched: any = () => { };

    constructor(private cdr: ChangeDetectorRef) { }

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
}
