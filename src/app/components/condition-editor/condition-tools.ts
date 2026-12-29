import {
    CompositeConditionDataType,
    ConditionDataType,
    DynamicVariableRef,
    dynamicVariableToText,
    evaluateCompositeCondition,
    evaluateCondition,
    resolveDynamicVariable,
    stringifyValue,
} from 'ejfdelgado-common-ts';

// Result of a condition against the current data. null when it has functions: they are
// asynchronous and may do more than return a value, so they only run when the user tests them.
export type ConditionResult = boolean | null;

function usesFunction(condition: ConditionDataType): boolean {
    return condition.a?.type === 'FUN' || condition.b?.type === 'FUN';
}

function treeUsesFunction(node: CompositeConditionDataType | null | undefined): boolean {
    if (node?.kind === 'GROUP') {
        return (node.list ?? []).some(treeUsesFunction);
    }
    return node?.kind === 'LEAF' && usesFunction(node);
}

export function conditionResult(condition: ConditionDataType, json: any): ConditionResult {
    return usesFunction(condition) ? null : evaluateCondition(condition, json);
}

export function compositeConditionResult(
    node: CompositeConditionDataType | null | undefined,
    json: any,
): ConditionResult {
    return treeUsesFunction(node) ? null : evaluateCompositeCondition(node, json);
}

export function conditionResultText(result: ConditionResult): string {
    return result === null ? 'known when the flow runs, it uses functions' : `${result}`;
}

// The condition with its resolved values and its result, e.g. 41 >= 18 → true
export function conditionDetail(condition: ConditionDataType, json: any): string {
    const operand = (ref: DynamicVariableRef) =>
        ref?.type === 'FUN' ? dynamicVariableToText(ref) : stringifyValue(resolveDynamicVariable(ref, json));
    const expression = `${operand(condition.a)} ${condition.type} ${operand(condition.b)}`;
    const detail = condition.negated ? `NOT (${expression})` : expression;
    return `${detail} → ${conditionResultText(conditionResult(condition, json))}`;
}
