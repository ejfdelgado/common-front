import { Component, Input } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { FormArray, FormBuilder, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatTabChangeEvent, MatTabsModule } from '@angular/material/tabs';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatCardModule } from '@angular/material/card';
import { TranslatePipe } from 'src/app/pipes/translate.pipe';
import { GameMesh, GameMode, GameScenario } from '@mytypes/WorldAvatar';

@Component({
  selector: 'app-mesh-scene-editor',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatTabsModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MatButtonModule,
    MatTooltipModule,
    MatCardModule,
    TranslatePipe,
    AsyncPipe,
  ],
  templateUrl: './mesh-scene-editor.html',
  styleUrl: './mesh-scene-editor.scss',
})
export class MeshSceneEditorComponent {
  @Input() mode: GameMode | null = null;
  private _scenario: GameScenario | null = null;
  selectedTabIndex = 0;
  meshesSearchControl = new FormControl('');
  instancesSearchControl = new FormControl('');
  meshesForm: FormGroup;
  instancesForm: FormGroup;

  constructor(private fb: FormBuilder) {
    this.meshesForm = this.buildMeshesForm([]);
    this.instancesForm = this.fb.group({});
  }

  @Input()
  set scenario(value: GameScenario | null) {
    this._scenario = value;
    this.meshesForm = this.buildMeshesForm(value?.meshes ?? []);
  }
  get scenario(): GameScenario | null {
    return this._scenario;
  }

  get meshes(): FormArray {
    return this.meshesForm.get('meshes') as FormArray;
  }

  private buildMeshesForm(meshes: GameMesh[]): FormGroup {
    return this.fb.group({
      meshes: this.fb.array(meshes.map((mesh) => this.buildMeshGroup(mesh))),
    });
  }

  private buildMeshGroup(mesh?: Partial<GameMesh>): FormGroup {
    return this.fb.group({
      id: [mesh?.id ?? crypto.randomUUID()],
      name: [mesh?.name ?? '', Validators.required],
    });
  }

  addMesh(): void {
    this.meshes.push(this.buildMeshGroup());
  }

  matchesMeshSearch(index: number): boolean {
    const query = (this.meshesSearchControl.value ?? '').trim().toLowerCase();
    if (!query) {
      return true;
    }
    const name: string = this.meshes.at(index).get('name')?.value ?? '';
    return name.toLowerCase().includes(query);
  }

  hasVisibleMeshes(): boolean {
    return this.meshes.controls.some((_, index) => this.matchesMeshSearch(index));
  }

  onTabChange(event: MatTabChangeEvent) {
    this.selectedTabIndex = event.index;
  }

  clearSearch(control: FormControl) {
    control.setValue('');
  }
}
