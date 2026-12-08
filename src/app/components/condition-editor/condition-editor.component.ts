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
import { MatIconModule } from '@angular/material/icon';
import { DynamicVariableSelectorComponent } from '@components/dynamic-variable-selector/dynamic-variable-selector.component';
import {
    CONDITION_TYPE,
    ConditionDataType,
    ConditionType,
    DynamicVariableRef,
    NEGATION_TYPE
} from 'types/DynamicVariables';
import {
    evaluateCondition,
    resolveDynamicVariable,
    stringifyValue
} from '@components/dynamic-variable-selector/dynamic-variable-tools';

// Edits a condition "a <type> b" where a and b are constants or paths inside json
@Component({
    selector: 'app-condition-editor',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        DynamicVariableSelectorComponent,
        MatIconModule,
    ],
    templateUrl: './condition-editor.component.html',
    providers: [
        {
            provide: NG_VALUE_ACCESSOR,
            useExisting: forwardRef(() => ConditionEditorComponent),
            multi: true
        }
    ],
    styleUrls: ["./condition-editor.component.scss"],
})
export class ConditionEditorComponent implements ControlValueAccessor {

    @Input() placeholder: string | null = '';
    // Json used to pick the variables paths
    @Input() json: any = {};

    readonly conditionTypes = CONDITION_TYPE;
    readonly negationType = NEGATION_TYPE;

    value: ConditionDataType = ConditionEditorComponent.emptyValue();
    disabled = false;

    onChange: any = () => { };
    onTouched: any = () => { };

    constructor(private cdr: ChangeDetectorRef) { }

    static emptyValue(): ConditionDataType {
        return {
            a: DynamicVariableSelectorComponent.emptyValue(),
            type: '==',
            b: DynamicVariableSelectorComponent.emptyValue(),
        };
    }

    writeValue(obj: any): void {
        const empty = ConditionEditorComponent.emptyValue();
        this.value = {
            a: Object.assign(empty.a, obj?.a ?? {}),
            type: obj?.type ?? empty.type,
            b: Object.assign(empty.b, obj?.b ?? {}),
        };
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
    private update(partial: Partial<ConditionDataType>) {
        this.value = { ...this.value, ...partial };
        this.onChange(this.value);
        this.cdr.markForCheck();
    }

    changeA(a: DynamicVariableRef) {
        this.update({ a });
    }

    changeType(type: ConditionType) {
        this.update({ type });
        this.onTouched();
    }

    changeB(b: DynamicVariableRef) {
        this.update({ b });
    }

    // Result of the condition evaluated against json
    isTrue(): boolean {
        return evaluateCondition(this.value, this.json);
    }

    // Tooltip with the evaluated expression, e.g. 41 >= 18
    resultDetail(): string {
        const a = stringifyValue(resolveDynamicVariable(this.value.a, this.json));
        const b = stringifyValue(resolveDynamicVariable(this.value.b, this.json));
        return `${a} ${this.value.type} ${b} → ${this.isTrue()}`;
    }
}
