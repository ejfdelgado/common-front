import { ChangeDetectorRef, Component, Inject, forwardRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import {
  DynamicVariableRef,
  FunConnectorType,
  FunValueType,
  FunctionType,
  dynamicVariableToText,
  hasValue,
  matchesValueType,
  stringifyValue,
} from 'ejfdelgado-common-ts';
import {
  JSON_VALUE_TYPES,
  JsonValueType,
  detectJsonType,
} from '@components/json-editor/json-value-tools';
import { FunctionCatalogService } from '@services/function-catalog.service';
import { executionToText, isVariablePath, listPaths } from '@tools/FlowTools';
import { DynamicVariableSelectorComponent } from '../dynamic-variable-selector.component';

export interface FunctionDialogData {
  // Json used to pick the variables paths
  json: any;
  // Function to edit, null to choose one
  value: FunctionType | null;
  title?: string | null;
  // For the functions that a node runs: offers also the ones without outputs, and the variable
  // where each output is saved
  forNode?: boolean;
}

export interface FunctionDialogResult {
  value: FunctionType;
}

// An input of the chosen function. Computed once per function, so the template bindings keep
// stable references.
interface InputRow {
  input: FunConnectorType;
  // E.g. "number, required"
  hint: string;
  // Types of constant the input accepts
  constantTypes: JsonValueType[];
  // Whether its variable can be an object or an array
  allowNonLeaf: boolean;
}

interface TestResult {
  ok: boolean;
  // The value returned by the function, or its error
  text: string;
}

const CONSTANT_TYPES: { [type in FunValueType]: JsonValueType[] } = {
  any: JSON_VALUE_TYPES,
  number: ['number', 'null'],
  string: ['string', 'null'],
  boolean: ['boolean', 'null'],
  list: ['array', 'null'],
  object: ['object', 'null'],
};

// Chooses a function and the value of each of its inputs, which can be other functions (each
// one edited in its own dialog). Edits a copy: it is returned only on accept.
@Component({
  selector: 'app-function-dialog',
  standalone: true,
  imports: [
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIcon,
    // The selector opens this dialog, so both files import each other
    forwardRef(() => DynamicVariableSelectorComponent),
  ],
  templateUrl: './function-dialog.html',
  styleUrl: './function-dialog.scss',
})
export class FunctionDialog {

  functions: FunctionType[];
  // The chosen function as the catalog describes it
  spec: FunctionType | null = null;
  rows: InputRow[] = [];
  // Value of each input by name. Inputs of other functions are kept, so changing the function
  // back and forth doesn't lose them.
  sources: { [name: string]: DynamicVariableRef } = {};
  // Variable where each output is saved by name, empty when it isn't. Only with forNode.
  targets: { [name: string]: string } = {};
  // Variables suggested for the outputs
  paths: string[] = [];
  testing = false;
  // Of the last test, null once the function is edited
  testResult: TestResult | null = null;
  // Changes with each test and edition, to discard a test that ends after an edition
  private testId = 0;

  constructor(
    private dialogRef: MatDialogRef<FunctionDialog, FunctionDialogResult>,
    @Inject(MAT_DIALOG_DATA) public data: FunctionDialogData,
    private catalog: FunctionCatalogService,
    private cdr: ChangeDetectorRef,
  ) {
    this.functions = data.forNode ? catalog.getFunctions() : catalog.getValueFunctions();
    this.paths = data.forNode ? listPaths(data.json) : [];
    const value = data.value;
    if (!value?.name) {
      return;
    }
    if (!this.functions.some((item) => item.name === value.name)) {
      // Not registered in this app: offered as it was saved, so it is not silently lost
      this.functions = [...this.functions, value];
    }
    for (const { name, source } of value.inputs ?? []) {
      this.sources[name] = structuredClone(source);
    }
    for (const { name, source } of value.outputs ?? []) {
      this.targets[name] = source?.variable ?? '';
    }
    this.setFunction(value.name);
  }

  selectFunction(name: string) {
    this.clearTest();
    this.setFunction(name);
    // A constant kept from the previous function may not suit an input with the same name
    for (const { input } of this.rows) {
      if (this.isWrongType(input)) {
        this.sources[input.name] = DynamicVariableSelectorComponent.emptyValue();
      }
    }
    this.rows = this.buildRows();
  }

  private setFunction(name: string) {
    this.spec = this.functions.find((item) => item.name === name) ?? null;
    for (const input of this.spec?.inputs ?? []) {
      this.sources[input.name] ??= DynamicVariableSelectorComponent.emptyValue();
    }
    this.rows = this.buildRows();
  }

  private buildRows(): InputRow[] {
    return (this.spec?.inputs ?? []).map((input) => {
      const type = input.valueType ?? 'any';
      const hint: string[] = [type];
      if (hasValue(input.defaultValue)) {
        hint.push(`default ${JSON.stringify(input.defaultValue)}`);
      } else if (input.required) {
        hint.push('required');
      }
      // A saved constant of another type stays visible, with its error
      const constantTypes = [...CONSTANT_TYPES[type]];
      const current = detectJsonType(this.sources[input.name].constant);
      if (!constantTypes.includes(current)) {
        constantTypes.push(current);
      }
      return {
        input,
        hint: hint.join(', '),
        constantTypes,
        allowNonLeaf: ['any', 'list', 'object'].includes(type),
      };
    });
  }

  changeSource(name: string, source: DynamicVariableRef) {
    this.clearTest();
    this.sources[name] = source;
  }

  private isWrongType(input: FunConnectorType): boolean {
    const { type, constant } = this.sources[input.name];
    return type === 'CONS' && hasValue(constant) && !matchesValueType(input.valueType, constant);
  }

  // Why the function would fail with the value of an input, null when it is fine. The type of
  // variables and functions is only known when the flow runs.
  inputError(input: FunConnectorType): string | null {
    const { type, constant, variable, func } = this.sources[input.name];
    if (type === 'FUN' && !func?.name) {
      return 'Choose a function';
    }
    if (this.isWrongType(input)) {
      return `Must be ${input.valueType}`;
    }
    const empty = type === 'CONS' ? !hasValue(constant) : type === 'VAR' && !variable;
    return empty && input.required && !hasValue(input.defaultValue) ? 'Needs a value' : null;
  }

  // The outputs to edit, none for a function used as a value
  outputs(): FunConnectorType[] {
    return this.data.forNode ? this.spec?.outputs ?? [] : [];
  }

  outputError({ name }: FunConnectorType): string | null {
    const path = this.targets[name]?.trim();
    return path && !isVariablePath(path) ? 'Use names separated by dots, without spaces' : null;
  }

  isValid(): boolean {
    return (
      !!this.spec &&
      this.rows.every(({ input }) => !this.inputError(input)) &&
      this.outputs().every((output) => !this.outputError(output))
    );
  }

  // The test shows the value returned by the function
  canTest(): boolean {
    return !this.spec || this.spec.outputs.length > 0;
  }

  // E.g. sum(person.age, 5), or total = sum(person.age, 5) in a node
  text(): string {
    if (this.data.forNode) {
      const func = this.buildFunction();
      return func ? executionToText(func) : '';
    }
    const ref = this.buildRef();
    return ref ? dynamicVariableToText(ref) : '';
  }

  // Runs the function once with the current data. Only when the user asks for it: it may do
  // more than return a value.
  async test() {
    const ref = this.buildRef();
    if (!ref || this.testing || !this.isValid()) {
      return;
    }
    this.clearTest();
    this.testing = true;
    const id = this.testId;
    let result: TestResult;
    try {
      const value = await this.catalog.run(ref, this.data.json);
      result = { ok: true, text: stringifyValue(value) };
    } catch (error) {
      result = { ok: false, text: error instanceof Error ? error.message : String(error) };
    }
    if (id === this.testId) {
      this.testing = false;
      this.testResult = result;
      // The function ends outside any template event and the app is zoneless
      this.cdr.markForCheck();
    }
  }

  private clearTest() {
    this.testId++;
    this.testing = false;
    this.testResult = null;
  }

  private buildRef(): DynamicVariableRef | null {
    const func = this.buildFunction();
    return func ? { type: 'FUN', constant: null, variable: '', func } : null;
  }

  private buildFunction(): FunctionType | null {
    if (!this.spec) {
      return null;
    }
    const { name, inputs } = this.spec;
    return {
      name,
      inputs: (inputs ?? []).map((input) => ({ name: input.name, source: this.sources[input.name] })),
      outputs: this.data.forNode ? this.buildOutputs() : this.valueOutputs(name),
    };
  }

  // Empty means the first output of the function. Saved ones choose another output.
  private valueOutputs(name: string): FunConnectorType[] {
    return name === this.data.value?.name ? this.data.value.outputs ?? [] : [];
  }

  private buildOutputs(): FunConnectorType[] {
    return this.outputs()
      .map(({ name }) => ({ name, variable: this.targets[name]?.trim() }))
      .filter(({ variable }) => !!variable)
      .map(({ name, variable }) => ({ name, source: { type: 'VAR', variable, constant: null } }));
  }

  close(): void {
    this.dialogRef.close();
  }

  accept() {
    const value = this.buildFunction();
    if (value && this.isValid()) {
      this.dialogRef.close({ value });
    }
  }
}
