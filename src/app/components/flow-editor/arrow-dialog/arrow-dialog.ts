import { Component, Inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { CompositeConditionEditorComponent } from '@components/composite-condition-editor/composite-condition-editor.component';
import { CompositeConditionDataType, FlowAnchorSide, FlowArrowKind } from 'ejfdelgado-common-ts';

export interface FlowArrowValue {
  kind: FlowArrowKind;
  conditions: CompositeConditionDataType;
  originAnchor: FlowAnchorSide;
  destinationAnchor: FlowAnchorSide;
}

export interface FlowArrowDialogData {
  value: FlowArrowValue;
  originName: string;
  destinationName: string;
  // Whether it goes back to the same node
  isLoop: boolean;
  // Json used to pick the variables paths
  json: any;
}

// Edits a copy of the data of an arrow: it is returned only on accept
@Component({
  selector: 'app-flow-arrow-dialog',
  standalone: true,
  imports: [
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIcon,
    CompositeConditionEditorComponent,
  ],
  templateUrl: './arrow-dialog.html',
  styleUrl: './arrow-dialog.scss',
})
export class FlowArrowDialog {
  readonly kinds: { value: FlowArrowKind; label: string }[] = [
    { value: 'onSuccess', label: 'El nodo termina bien' },
    { value: 'onError', label: 'El nodo falla' },
  ];
  readonly sides: { value: FlowAnchorSide; label: string }[] = [
    { value: 'left', label: 'Izquierda' },
    { value: 'top', label: 'Arriba' },
    { value: 'right', label: 'Derecha' },
    { value: 'bottom', label: 'Abajo' },
  ];

  value: FlowArrowValue;

  constructor(
    private dialogRef: MatDialogRef<FlowArrowDialog, FlowArrowValue>,
    @Inject(MAT_DIALOG_DATA) public data: FlowArrowDialogData,
  ) {
    this.value = structuredClone(data.value);
  }

  isValid(): boolean {
    return !this.data.isLoop || this.value.originAnchor !== this.value.destinationAnchor;
  }

  close(): void {
    this.dialogRef.close();
  }

  accept() {
    if (this.isValid()) {
      this.dialogRef.close(this.value);
    }
  }
}
