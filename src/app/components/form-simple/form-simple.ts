import { ChangeDetectorRef } from '@angular/core';
import { FormArray, FormBuilder, FormControl, FormGroup, Validators } from '@angular/forms';
import { MatSnackBar } from '@angular/material/snack-bar';
import { DifferedStore } from '@components/differedStore';
import { Subject, Subscription } from 'rxjs';
import {
  AllFieldsDataType,
  ChipDataType,
  ContenteditableDataType,
  ContentEditableDetailDataType,
  FieldDataType,
  FieldImageDataType,
  FieldFileDataType,
  FieldJSONDataType,
  FieldJSONPathDataType,
  FieldJSONPathDetailDataType,
  FieldDynamicVariableDataType,
  FieldConditionDataType,
  FieldCompositeConditionDataType,
  FieldSelectDataType,
  FieldSelectDetailDataType,
  FieldToggleDataType,
  FieldToggleDetailDataType,
  ImageGalleryDataType,
  MDDataType,
  MDDetailDataType,
  SliderDataType,
  DateDataType,
  DateTimeDataType
} from 'types/fieldsTypes';

// Shared empty json so template bindings keep a stable reference (avoids NG0100)
const EMPTY_JSON = Object.freeze({});

export type FlatJsonDataType = { [key: string]: any };

export type ChangeFieldType = {
  name: string,
  val: any,
};

export abstract class FormSimple implements DifferedStore {
  form: FormGroup;
  formControlMap: { [key: string]: FormControl } = {};
  fieldNames: string[] = [];
  changeSubscription: Subscription | null = null;
  fieldSubscriptions: Subscription[] = [];
  changeSubject: Subject<FlatJsonDataType> = new Subject<FlatJsonDataType>();
  changeField: Subject<ChangeFieldType> = new Subject<ChangeFieldType>();

  _model: FlatJsonDataType = {};

  constructor(
    public fb: FormBuilder,
    public cdr: ChangeDetectorRef,
    public snackBar: MatSnackBar,
  ) {
    this.form = this.fb.group({
      dynamicFields: this.fb.array([]),
    });
  }

  abstract saveAllChangedData(): Promise<void>;

  ngOnInitInternal(fields: AllFieldsDataType[], model: FlatJsonDataType): void {
    this._model = model;
    const dynamicFields = this.form.get('dynamicFields') as FormArray;
    fields.forEach((field) => {
      const newField = new FormControl(model[field.key]);
      if (field.required === true) {
        newField.addValidators(Validators.required);
      }
      dynamicFields.push(newField);
      this.fieldNames.push(field.key);
      this.formControlMap[field.key] = newField;
      this.fieldSubscriptions.push(newField.valueChanges.subscribe(nextVal => {
        const event = {
          name: field.key,
          val: nextVal,
        };
        this.changeField.next(event);
      }));
    });

    this.changeSubscription = this.form.valueChanges.subscribe(newValue => {
      const list = newValue.dynamicFields;
      if (!this._model) {
        this._model = {};
      }
      for (let i = 0; i < list.length; i++) {
        const name = this.fieldNames[i];
        this._model[name] = list[i];
      }
      this.changeSubject.next(this._model);
    });
  }

  onModelChange(fun: any) {
    return this.changeSubject.asObservable()
      .subscribe(fun);
  }

  ngOnDestroyInternal() {
    if (this.changeSubscription) {
      this.changeSubscription.unsubscribe();
    }
    this.fieldSubscriptions.forEach(el => el.unsubscribe());
  }

  setFormValue(key: string, value: any) {
    if (key in this.formControlMap) {
      this.formControlMap[key].setValue(value);
      this.formControlMap[key].markAsPristine();
      this.formControlMap[key].markAsUntouched();
    } else {
      console.log(`Key "${key}" not found on field list ${JSON.stringify(Object.keys(this.formControlMap))}`);
    }
  }

  get dynamicFields() {
    return this.form.get('dynamicFields') as FormArray;
  }

  async save(): Promise<{
    valid: boolean,
    data: { [key: string]: any },
  }> {
    if (this.form.valid) {
      const dataArray = this.form.value.dynamicFields;
      const data: { [key: string]: any } = {};
      // Add id if provided
      const PASSTRHU = ["id"];
      PASSTRHU.forEach((key) => {
        if (this._model[key] !== undefined) {
          data[key] = this._model[key];
        }
      });

      for (let i = 0; i < this.fieldNames.length; i++) {
        const fieldName = this.fieldNames[i];
        if (!data["id"] || this.formControlMap[fieldName].dirty) {
          data[fieldName] = dataArray[i];
        }
      }

      await this.saveAllChangedData();

      return {
        valid: true,
        data,
      };
    } else {
      this.snackBar.open("Invalid form", 'Close', {
        duration: 5000,
        panelClass: ['error-snackbar']
      });
    }
    return {
      valid: false,
      data: {},
    };
  }

  getCurrentValues() {
    const dataArray = this.form.value.dynamicFields;
    const data: { [key: string]: any } = {};
    for (let i = 0; i < this.fieldNames.length; i++) {
      const fieldName = this.fieldNames[i];
      if (!data["id"] || this.formControlMap[fieldName].dirty) {
        data[fieldName] = dataArray[i];
      }
    }
    return data;
  }

  castImageType(el: FieldDataType): FieldImageDataType {
    return (el as FieldImageDataType);
  }

  castFileType(el: FieldDataType): FieldFileDataType {
    return (el as FieldFileDataType);
  }

  castContenteditableType(el: FieldDataType): ContenteditableDataType {
    return (el as ContenteditableDataType);
  }

  getContentEditable(el: FieldDataType): ContentEditableDetailDataType {
    const temp: any = this.castContenteditableType(el);
    return Object.assign({
      minHeight: "6em",
      maxHeight: "10em",
    }, temp.contenteditable);
  }

  castMDType(el: FieldDataType): MDDataType {
    return (el as MDDataType);
  }

  getMD(el: FieldDataType): MDDetailDataType {
    const temp: any = this.castMDType(el);
    return Object.assign({
      minHeight: "6em",
    }, temp.md);
  }

  castJSONType(el: FieldDataType): FieldJSONDataType {
    return (el as FieldJSONDataType);
  }

  castJSONPathType(el: FieldDataType): FieldJSONPathDataType {
    return (el as FieldJSONPathDataType);
  }

  // Json to pick the path from: the live value of the referenced field (jsonKey) or the static json
  private resolveJsonSource(detail?: FieldJSONPathDetailDataType): any {
    if (!detail) {
      return EMPTY_JSON;
    }
    if (detail.jsonKey && detail.jsonKey in this.formControlMap) {
      return this.formControlMap[detail.jsonKey].value ?? EMPTY_JSON;
    }
    return detail.json ?? EMPTY_JSON;
  }

  getJsonPathSource(el: FieldDataType): any {
    return this.resolveJsonSource(this.castJSONPathType(el).jsonPath);
  }

  castDynamicVariableType(el: FieldDataType): FieldDynamicVariableDataType {
    return (el as FieldDynamicVariableDataType);
  }

  getDynamicVariableSource(el: FieldDataType): any {
    return this.resolveJsonSource(this.castDynamicVariableType(el).dynamicVariable);
  }

  castConditionType(el: FieldDataType): FieldConditionDataType {
    return (el as FieldConditionDataType);
  }

  getConditionSource(el: FieldDataType): any {
    return this.resolveJsonSource(this.castConditionType(el).condition);
  }

  castCompositeConditionType(el: FieldDataType): FieldCompositeConditionDataType {
    return (el as FieldCompositeConditionDataType);
  }

  getCompositeConditionSource(el: FieldDataType): any {
    return this.resolveJsonSource(this.castCompositeConditionType(el).compositeCondition);
  }

  castChipType(el: FieldDataType): ChipDataType {
    return (el as ChipDataType);
  }

  castSliderType(el: FieldDataType): SliderDataType {
    return (el as SliderDataType);
  }

  castDateType(el: FieldDataType): DateDataType {
    return (el as DateDataType);
  }

  castDateTimeType(el: FieldDataType): DateTimeDataType {
    return (el as DateTimeDataType);
  }

  castImageGalleryType(el: FieldDataType): ImageGalleryDataType {
    return (el as ImageGalleryDataType);
  }

  getToggle(el: FieldDataType): FieldToggleDetailDataType {
    const temp: any = this.castToggleType(el);
    return Object.assign({
      iconName: "checkbox",
    }, temp.toggle);
  }

  getSelect(el: FieldDataType): FieldSelectDetailDataType {
    const temp: any = this.castSelectType(el);
    return Object.assign({
      options: [],
    }, temp.select);
  }

  castToggleType(el: FieldDataType): FieldToggleDataType {
    return (el as FieldToggleDataType);
  }

  castSelectType(el: FieldDataType): FieldSelectDataType {
    return (el as FieldSelectDataType);
  }

  getForm() {
    return this.form;
  }

  charCount(control: FormControl): number {
    return control.value?.length || 0;
  }
}
