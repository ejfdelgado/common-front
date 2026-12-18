import { Component, Inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { ConditionDataType } from 'ejfdelgado-common-ts';
import { ConditionEditorComponent } from '../condition-editor.component';

export interface ConditionDialogData {
  // Json used to pick the variables paths
  json: any;
  // Condition to edit, null to create a new one
  value: ConditionDataType | null;
  title?: string | null;
}

export interface ConditionDialogResult {
  value: ConditionDataType;
}

// Edits a copy of a single condition: it is returned only on accept
@Component({
  selector: 'app-condition-dialog',
  standalone: true,
  imports: [
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIcon,
    ConditionEditorComponent,
  ],
  templateUrl: './condition-dialog.html',
})
export class ConditionDialog {

  value: ConditionDataType;

  constructor(
    private dialogRef: MatDialogRef<ConditionDialog, ConditionDialogResult>,
    @Inject(MAT_DIALOG_DATA) public data: ConditionDialogData,
  ) {
    this.value = data.value ? structuredClone(data.value) : ConditionEditorComponent.emptyValue();
  }

  change(value: ConditionDataType) {
    this.value = value;
  }

  close(): void {
    this.dialogRef.close();
  }

  accept() {
    this.dialogRef.close({ value: this.value });
  }
}
