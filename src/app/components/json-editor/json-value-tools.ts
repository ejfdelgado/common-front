export type JsonValueType = "string" | "number" | "boolean" | "object" | "array" | "null";

export const JSON_VALUE_TYPES: JsonValueType[] = ["string", "number", "boolean", "object", "array", "null"];
export const JSON_LEAF_TYPES: JsonValueType[] = ["string", "number", "boolean", "null"];

export function detectJsonType(v: any): JsonValueType {
    if (v === null || v === undefined) return "null";
    if (Array.isArray(v)) return "array";
    if (typeof v === "object") return "object";
    if (typeof v === "number" || typeof v === "boolean") return typeof v as JsonValueType;
    return "string";
}

// Coerces a value typed by the user to the type of the current value
export function coerceToJsonType(type: JsonValueType, value: any): any {
    if (type === "number")
        return Number(value);
    if (type === "boolean")
        return value === 'true' || value === true;
    return value;
}

// Converts the current value to a new type, keeping it when possible
export function convertToJsonType(current: any, type: JsonValueType): any {
    switch (type) {
        case "string":
            return [null, undefined].indexOf(current) >= 0 ? "" : `${current}`;
        case "number":
            return isNaN(parseFloat(current)) ? 0 : parseFloat(current);
        case "boolean":
            return false;
        case "object":
            return {};
        case "array":
            return [];
        case "null":
        default:
            return null;
    }
}
