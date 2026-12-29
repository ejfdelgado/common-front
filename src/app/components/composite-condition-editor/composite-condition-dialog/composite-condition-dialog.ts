import { Component, Inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import {
  CompositeConditionDataType,
  GroupConditionDataType,
  compositeConditionToText,
} from 'ejfdelgado-common-ts';
import { ConditionResult, compositeConditionResult } from '@components/condition-editor/condition-tools';
import { CompositeConditionGroupComponent } from '../composite-condition-group.component';
import { ConditionResultComponent } from '../condition-result.component';

export interface CompositeConditionDialogData {
  // Json used to pick the variables paths
  json: any;
  value: CompositeConditionDataType | null;
  title?: string | null;
}

export interface CompositeConditionDialogResult {
  value: GroupConditionDataType;
}

// Edits a copy of the condition: it is returned only on accept
@Component({
  selector: 'app-composite-condition-dialog',
  standalone: true,
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatIcon,
    CompositeConditionGroupComponent,
    ConditionResultComponent,
  ],
  templateUrl: './composite-condition-dialog.html',
  styleUrl: './composite-condition-dialog.scss',
})
export class CompositeConditionDialog {

  // The edited tree, always a group: a single leaf is wrapped in one
  root: GroupConditionDataType;

  constructor(
    private dialogRef: MatDialogRef<CompositeConditionDialog, CompositeConditionDialogResult>,
    @Inject(MAT_DIALOG_DATA) public data: CompositeConditionDialogData,
  ) {
    this.root = CompositeConditionDialog.toRootGroup(data.value);
  }

  static toRootGroup(value: CompositeConditionDataType | null | undefined): GroupConditionDataType {
    if (!value) {
      return CompositeConditionGroupComponent.emptyGroup();
    }
    const copy = structuredClone(value);
    if (copy.kind === 'GROUP') {
      copy.list = copy.list ?? [];
      return copy;
    }
    return { ...CompositeConditionGroupComponent.emptyGroup(), list: [copy] };
  }

  text(): string {
    return compositeConditionToText(this.root);
  }

  result(): ConditionResult {
    return compositeConditionResult(this.root, this.data.json);
  }

  close(): void {
    this.dialogRef.close();
  }

  accept() {
    this.dialogRef.close({ value: this.root });
  }
}
