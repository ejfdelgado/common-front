import { ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, Output, ViewChild } from '@angular/core';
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
import { ConfirmDialogService } from 'src/app/services/confirm-dialog.service';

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
  // Fired with the edited mode when any tab is saved
  @Output() save = new EventEmitter<GameMode>();
  private _scenario: GameScenario | null = null;
  selectedTabIndex = 0;
  meshesSearchControl = new FormControl('');
  instancesSearchControl = new FormControl('');
  meshesForm: FormGroup;
  instancesForm: FormGroup;
  @ViewChild('meshesScroll') meshesScroll?: ElementRef<HTMLElement>;

  constructor(
    private fb: FormBuilder,
    private cdr: ChangeDetectorRef,
    private confirmSrv: ConfirmDialogService,
  ) {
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
    // A search would hide the new (unnamed) mesh, so clear it first
    this.meshesSearchControl.setValue('');
    this.meshes.push(this.buildMeshGroup());
    this.cdr.detectChanges();
    this.scrollToBottom(this.meshesScroll);
  }

  async removeMesh(meshIndex: number): Promise<void> {
    const confirm = await this.confirmSrv.confirm({
      title: 'confirm.sure',
      message: 'confirm.erase_cant_undo',
      langFolder: 'general',
    });
    if (!confirm) {
      return;
    }
    this.meshes.removeAt(meshIndex);
    this.cdr.detectChanges();
  }

  private scrollToBottom(container?: ElementRef<HTMLElement>): void {
    const element = container?.nativeElement;
    if (!element) {
      return;
    }
    element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' });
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

  saveMeshes(): void {
    if (!this.mode || !this.scenario) {
      return;
    }
    if (this.meshesForm.invalid) {
      this.meshesForm.markAllAsTouched();
      return;
    }
    // Keep the fields this editor does not handle yet (url, bbox, ...)
    const previous = new Map((this.scenario.meshes ?? []).map((mesh) => [mesh.id, mesh]));
    const formMeshes: { id: string; name: string }[] = this.meshes.value;
    // The scenario is a reference inside mode.scenarios, so updating it in place updates the mode
    this.scenario.meshes = formMeshes.map((formMesh) => ({
      ...(previous.get(formMesh.id) ?? this.newMeshDefaults()),
      id: formMesh.id,
      name: formMesh.name,
    }));
    this.save.emit(this.mode);
  }

  saveInstances(): void {
    if (!this.mode || !this.scenario) {
      return;
    }
    if (this.instancesForm.invalid) {
      this.instancesForm.markAllAsTouched();
      return;
    }
    this.save.emit(this.mode);
  }

  private newMeshDefaults(): Omit<GameMesh, 'id' | 'name'> {
    return {
      url: '',
      bbox: { x: 0, y: 0, z: 0 },
      corner: { x: 0, y: 0, z: 0 },
      gallery: [],
      isTerrain: false,
    };
  }

  onTabChange(event: MatTabChangeEvent) {
    this.selectedTabIndex = event.index;
  }

  clearSearch(control: FormControl) {
    control.setValue('');
  }
}
