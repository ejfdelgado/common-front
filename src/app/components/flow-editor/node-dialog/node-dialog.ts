import { ChangeDetectorRef, Component, Inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import {
  FunctionDialog,
  FunctionDialogData,
  FunctionDialogResult,
} from '@components/dynamic-variable-selector/function-dialog/function-dialog';
import { executionToText } from '@tools/FlowTools';
import { FunctionType } from 'ejfdelgado-common-ts';
import { firstValueFrom } from 'rxjs';

export interface FlowNodeValue {
  name: string;
  isStart: boolean;
  isEnd: boolean;
  executions: FunctionType[];
}

export interface FlowNodeDialogData {
  value: FlowNodeValue;
  // Json used to pick the variables paths
  json: any;
}

interface ExecutionRow {
  execution: FunctionType;
  text: string;
}

// Edits a copy of the data of a node: it is returned only on accept
@Component({
  selector: 'app-flow-node-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatCheckboxModule, MatIcon],
  templateUrl: './node-dialog.html',
  styleUrl: './node-dialog.scss',
})
export class FlowNodeDialog {
  name: string;
  isStart: boolean;
  isEnd: boolean;
  // In the order they run
  rows: ExecutionRow[];

  constructor(
    private dialogRef: MatDialogRef<FlowNodeDialog, FlowNodeValue>,
    @Inject(MAT_DIALOG_DATA) public data: FlowNodeDialogData,
    private dialog: MatDialog,
    private cdr: ChangeDetectorRef,
  ) {
    const { name, isStart, isEnd, executions } = data.value;
    this.name = name;
    this.isStart = isStart;
    this.isEnd = isEnd;
    this.rows = structuredClone(executions).map((execution) => this.buildRow(execution));
  }

  private buildRow(execution: FunctionType): ExecutionRow {
    return { execution, text: executionToText(execution) };
  }

  async addFunction() {
    const execution = await this.openFunction(null);
    if (execution) {
      this.rows.push(this.buildRow(execution));
      this.cdr.markForCheck();
    }
  }

  async editFunction(row: ExecutionRow) {
    const execution = await this.openFunction(row.execution);
    if (execution) {
      this.rows = this.rows.map((item) => (item === row ? this.buildRow(execution) : item));
      this.cdr.markForCheck();
    }
  }

  private async openFunction(value: FunctionType | null): Promise<FunctionType | undefined> {
    const data: FunctionDialogData = { json: this.data.json, value, title: this.name, forNode: true };
    const dialogRef = this.dialog.open<FunctionDialog, FunctionDialogData, FunctionDialogResult>(
      FunctionDialog,
      // Without disableClose, a click outside would lose the edition
      { width: '800px', maxWidth: '95vw', autoFocus: false, disableClose: true, data },
    );
    return (await firstValueFrom(dialogRef.afterClosed()))?.value;
  }

  removeFunction(index: number) {
    this.rows.splice(index, 1);
  }

  moveFunction(index: number, step: 1 | -1) {
    const [row] = this.rows.splice(index, 1);
    this.rows.splice(index + step, 0, row);
  }

  isValid(): boolean {
    return this.name.trim() !== '';
  }

  close(): void {
    this.dialogRef.close();
  }

  accept() {
    if (!this.isValid()) {
      return;
    }
    this.dialogRef.close({
      name: this.name.trim(),
      isStart: this.isStart,
      isEnd: this.isEnd,
      executions: this.rows.map(({ execution }) => execution),
    });
  }
}
