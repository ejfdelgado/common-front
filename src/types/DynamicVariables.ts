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