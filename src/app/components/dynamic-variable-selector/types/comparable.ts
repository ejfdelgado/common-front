import { ConditionType } from 'src/types/DynamicVariables';
import { SelectOptionString } from 'src/types/fieldsTypes';

export interface ComparableData {
  normalize(a: any): any;
  getCompareOptions(): SelectOptionString[];
  compare(a: ComparableData, type: ConditionType, b: ComparableData): boolean;
}
