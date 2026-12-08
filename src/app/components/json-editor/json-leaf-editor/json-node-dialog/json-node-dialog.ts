import { Component, Inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { JsonNodeComponent } from '../../json-node.component';

export interface JsonNodeDialogData {
  // Object or array to edit; it is cloned so cancel leaves it untouched
  value: any;
  title?: string | null;
}

// Edits an object or array with json-node; closes with { value } on accept, undefined on cancel
@Component({
  selector: 'app-json-node-dialog',
  standalone: true,
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatIcon,
    JsonNodeComponent,
  ],
  templateUrl: './json-node-dialog.html',
  styleUrl: './json-node-dialog.scss',
})
export class JsonNodeDialog {

  // json-node edits in place, so it works on a copy
  model: any;

  constructor(
    private dialogRef: MatDialogRef<JsonNodeDialog>,
    @Inject(MAT_DIALOG_DATA) public data: JsonNodeDialogData,
  ) {
    this.model = structuredClone(data.value ?? {});
  }

  close(): void {
    this.dialogRef.close();
  }

  accept() {
    this.dialogRef.close({ value: this.model });
  }
}
