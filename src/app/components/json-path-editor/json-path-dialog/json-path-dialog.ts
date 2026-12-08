import { Component, Inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { JsonPathNodeComponent } from '../json-path-node.component';

export interface JsonPathDialogData {
  json: any;
  path: string | null;
  title?: string | null;
  // When true objects and arrays can also be selected, not only leafs
  allowNonLeaf?: boolean;
}

@Component({
  selector: 'app-json-path-dialog',
  standalone: true,
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatIcon,
    JsonPathNodeComponent,
  ],
  templateUrl: './json-path-dialog.html',
  styleUrl: './json-path-dialog.scss',
})
export class JsonPathDialog {

  selectedPath: string | null;

  constructor(
    private dialogRef: MatDialogRef<JsonPathDialog>,
    @Inject(MAT_DIALOG_DATA) public data: JsonPathDialogData,
  ) {
    this.selectedPath = data.path || null;
  }

  onSelect(path: string | null) {
    this.selectedPath = path;
  }

  close(): void {
    this.dialogRef.close();
  }

  accept() {
    // Return an object so that "no selection" (null) can be told apart from "cancel" (undefined)
    this.dialogRef.close({ path: this.selectedPath });
  }
}
