import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  QueryList,
  SimpleChanges,
  ViewChild,
  ViewChildren,
} from '@angular/core';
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
import { OnOffToggleComponent } from 'src/app/components/fields/on-off-toggle/on-off-toggle';
import { FileFieldComponent } from 'src/app/components/fields/file-field/file-field';
import { FileDetailDataType } from 'src/types/fieldsTypes';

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
    OnOffToggleComponent,
    FileFieldComponent,
    TranslatePipe,
    AsyncPipe,
  ],
  templateUrl: './mesh-scene-editor.html',
  styleUrl: './mesh-scene-editor.scss',
})
export class MeshSceneEditorComponent implements OnChanges {
  // The live mode, never modified: the editor works on draftMode, a deep copy of it
  @Input() mode: GameMode | null = null;
  // Key of the scenario being edited inside mode.scenarios
  @Input() scenarioId: string | null = null;
  // Fired with the edited copy of the mode when any tab is saved
  @Output() save = new EventEmitter<GameMode>();
  draftMode: GameMode | null = null;
  draftScenario: GameScenario | null = null;
  selectedTabIndex = 0;
  meshesSearchControl = new FormControl('');
  instancesSearchControl = new FormControl('');
  meshesForm: FormGroup;
  instancesForm: FormGroup;
  @ViewChild('meshesScroll') meshesScroll?: ElementRef<HTMLElement>;
  @ViewChildren(FileFieldComponent) fileFields!: QueryList<FileFieldComponent>;
  meshFileConfig: FileDetailDataType = {
    template: 'avatar_game/${user.uid}/meshes/${date.year}-${date.month}-${date.day}/${random}.${extension}',
    mimeTypes: ['.glb'],
    maxSizeMB: 60,
  };

  constructor(
    private fb: FormBuilder,
    private cdr: ChangeDetectorRef,
    private confirmSrv: ConfirmDialogService,
  ) {
    this.meshesForm = this.buildMeshesForm([]);
    this.instancesForm = this.fb.group({});
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['mode'] || changes['scenarioId']) {
      this.resetDraft();
    }
  }

  // Discards any unsaved edit and starts again from a fresh copy of the live mode
  resetDraft(): void {
    this.draftMode = this.mode ? structuredClone(this.mode) : null;
    this.draftScenario =
      this.draftMode && this.scenarioId ? this.draftMode.scenarios[this.scenarioId] ?? null : null;
    this.meshesForm = this.buildMeshesForm(this.draftScenario?.meshes ?? []);
    this.instancesForm = this.fb.group({});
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
      url: [mesh?.url ?? ''],
      isTerrain: [mesh?.isTerrain === true],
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

  async saveMeshes(): Promise<void> {
    if (!this.draftMode || !this.draftScenario) {
      return;
    }
    if (this.meshesForm.invalid) {
      this.meshesForm.markAllAsTouched();
      return;
    }
    // Upload the picked files first, so the urls point to files that exist
    await this.syncIfNeeded();
    // Keep the fields this editor does not handle yet (url, bbox, ...)
    const previous = new Map((this.draftScenario.meshes ?? []).map((mesh) => [mesh.id, mesh]));
    const formMeshes: { id: string; name: string; url: string | null; isTerrain: boolean }[] =
      this.meshes.value;
    // draftScenario lives inside draftMode.scenarios, so this updates the copy, not the live mode
    this.draftScenario.meshes = formMeshes.map((formMesh) => ({
      ...(previous.get(formMesh.id) ?? this.newMeshDefaults()),
      id: formMesh.id,
      name: formMesh.name,
      url: formMesh.url ?? '',
      isTerrain: formMesh.isTerrain,
    }));
    this.save.emit(this.draftMode);
  }

  async syncIfNeeded(): Promise<void> {
    const fields = this.fileFields.toArray();
    for (let i = 0; i < fields.length; i++) {
      await fields[i].syncIfNeeded();
    }
  }

  saveInstances(): void {
    if (!this.draftMode || !this.draftScenario) {
      return;
    }
    if (this.instancesForm.invalid) {
      this.instancesForm.markAllAsTouched();
      return;
    }
    this.save.emit(this.draftMode);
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
