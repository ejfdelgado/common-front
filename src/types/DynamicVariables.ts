import { SelectOptionString } from "./fieldsTypes";

export const VARIABLE_TYPE: SelectOptionString[] = [
    { label: 'Constant', value: 'CONS' },
    { label: 'Variable', value: 'VAR' },
];

export type DynamicVariableType = "VAR" | "CONS";

export interface DynamicVariableRef {
    type: DynamicVariableType;
    constant: any;
    variable: string;
}

export const NEGATION_TYPE: SelectOptionString[] = [
    { label: '', value: '' },
    { label: 'NOT', value: '!' },
];

export const CONDITION_TYPE: SelectOptionString[] = [
    { label: '==', value: '==' },
    { label: '>', value: '>' },
    { label: '>=', value: '>=' },
    { label: '<', value: '<' },
    { label: '<=', value: '<=' },
];

export type ConditionType = "==" | ">" | ">=" | "<" | "<=" | "CONTAINS" | "STARTS_WITH" | "ENDS_WITH" | "CONTAINS";

export interface ConditionDataType {
    a: DynamicVariableRef,
    type: ConditionType,
    b: DynamicVariableRef,
}