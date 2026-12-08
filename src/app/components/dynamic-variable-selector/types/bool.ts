import { ConditionType } from 'src/types/DynamicVariables';
import { SelectOptionString } from 'src/types/fieldsTypes';

export class BoolComparable {
  static normalize(a: any): any {
    return !!a;
  }

  static getCompareOptions(): SelectOptionString[] {
    return [
      { label: 'EQUALS', value: '==' },
    ];
  }
  static compare(aRaw: any, type: ConditionType, bRaw: any): boolean {
    const a = BoolComparable.normalize(aRaw);
    const b = BoolComparable.normalize(bRaw);
    switch (type) {
      case '==':
        return a === b;
      default:
        return false;
    }
  }
}
