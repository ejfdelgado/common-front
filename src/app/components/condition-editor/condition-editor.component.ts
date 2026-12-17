import {
    ChangeDetectorRef,
    Component,
    Input,
    OnChanges,
    SimpleChanges,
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
import { ComparableFamily } from '@components/dynamic-variable-selector/types/family';
import { SelectOptionString } from 'src/types/SelectOptionTypes';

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
export class ConditionEditorComponent implements ControlValueAccessor, OnChanges {

    @Input() placeholder: string | null = '';
    // Json used to pick the variables paths
    @Input() json: any = {};

    // Comparisons supported by the data type of a, see refreshConditionTypes
    conditionTypes: SelectOptionString[] = CONDITION_TYPE;
    readonly negationType = NEGATION_TYPE;

    value: ConditionDataType = ConditionEditorComponent.emptyValue();
    disabled = false;

    onChange: any = () => { };
    onTouched: any = () => { };

    constructor(private cdr: ChangeDetectorRef) { }

    ngOnChanges(changes: SimpleChanges): void {
        // a may be a variable, so its data type depends on json
        if (changes['json']) {
            this.refreshConditionTypes();
        }
    }

    static emptyValue(): ConditionDataType {
        return {
            negated: false,
            a: DynamicVariableSelectorComponent.emptyValue(),
            type: '==',
            b: DynamicVariableSelectorComponent.emptyValue(),
        };
    }

    writeValue(obj: any): void {
        const empty = ConditionEditorComponent.emptyValue();
        this.value = {
            negated: obj?.negated === true,
            a: Object.assign(empty.a, obj?.a ?? {}),
            type: obj?.type ?? empty.type,
            b: Object.assign(empty.b, obj?.b ?? {}),
        };
        this.refreshConditionTypes();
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
        this.value = { ...this.value, a };
        this.refreshConditionTypes();
        // When the new data type of a does not support the current type, use its first option
        const valid = this.conditionTypes.some((option) => option.value === this.value.type);
        const type = valid ? this.value.type : this.conditionTypes[0].value as ConditionType;
        this.update({ type });
    }

    // Recomputes conditionTypes given the data type of the resolved value of a.
    // A stored type not supported by a is kept as an option, so it is not silently lost.
    private refreshConditionTypes() {
        const a = resolveDynamicVariable(this.value.a, this.json);
        let options: SelectOptionString[];
        if (a === undefined) {
            // a not resolved yet (e.g. variable path missing in json): allow every type
            options = CONDITION_TYPE;
        } else {
            try {
                options = ComparableFamily.getComparable(a).getCompareOptions();
            } catch (err) {
                options = CONDITION_TYPE;
            }
        }
        const type = this.value.type;
        if (type && !options.some((option) => option.value === type)) {
            options = [...options, { label: type, value: type }];
        }
        this.conditionTypes = options;
    }

    // NEGATION_TYPE uses '' and '!' while value.negated is a boolean
    negationValue(): string {
        return this.value.negated ? '!' : '';
    }

    changeNegation(negation: string) {
        this.update({ negated: negation === '!' });
        this.onTouched();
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
        const expression = `${a} ${this.value.type} ${b}`;
        const detail = this.value.negated ? `NOT (${expression})` : expression;
        return `${detail} → ${this.isTrue()}`;
    }
}
