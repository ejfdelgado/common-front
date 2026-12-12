import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  QueryList,
  SimpleChanges,
  ViewChild,
  ViewChildren,
} from '@angular/core';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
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
import { FileDetailDataType, FilePickedDataType, ImageGalleryType } from 'src/types/fieldsTypes';
import { PhotoGallery } from 'src/app/components/photo-gallery/photo-gallery';
import { AvatarService } from 'src/app/services/avatar.service';
import { FileService } from 'src/app/services/file.srv';
import { AuthService } from 'src/app/services/auth.service';
import { getBucketPath } from 'src/app/tools/BucketPaths';
import { SnapshotType } from '@mytypes/ActionGameTypes';
import { Point3D } from '@mytypes/BodyTypes';

const SNAPSHOT_SIZE = 256;
const SNAPSHOT_IMAGE_TYPE = 'image/png';
const SNAPSHOT_TEMPLATE =
  'avatar_game/${user.uid}/meshes/${date.year}-${date.month}-${date.day}/${random}.png';
// Same 3 points of view as the sample in pages/index/index.ts
const SNAPSHOT_FRONTS: SnapshotType[] = [
  { x: 0.5, y: 0.5, z: -2 },
  { x: -1.9821, y: 0.5, z: 0.567 },
  { x: 1.4821, y: 0.5, z: 1.433 },
].map((front) => ({
  front,
  canvasSize: { x: SNAPSHOT_SIZE, y: SNAPSHOT_SIZE },
  imageType: SNAPSHOT_IMAGE_TYPE,
  compression: 100,
}));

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
    PhotoGallery,
    TranslatePipe,
    AsyncPipe,
    DecimalPipe,
  ],
  templateUrl: './mesh-scene-editor.html',
  styleUrl: './mesh-scene-editor.scss',
})
export class MeshSceneEditorComponent implements OnChanges, OnDestroy {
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
  // One file config per mesh id, so postProcess knows which mesh the picked file belongs to
  private meshFileConfigs = new Map<string, FileDetailDataType>();
  // Snapshots generated in memory (blob: urls) and not uploaded yet, per mesh id
  private pendingSnapshots = new Map<string, string[]>();
  // Same height as the generated snapshots, so they are shown at their real size
  readonly galleryHeight = `${SNAPSHOT_SIZE + 100}px`;

  constructor(
    private fb: FormBuilder,
    private cdr: ChangeDetectorRef,
    private confirmSrv: ConfirmDialogService,
    private avatarSrv: AvatarService,
    private fileSrv: FileService,
  ) {
    this.meshesForm = this.buildMeshesForm([]);
    this.instancesForm = this.fb.group({});
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['mode'] || changes['scenarioId']) {
      this.resetDraft();
    }
  }

  ngOnDestroy(): void {
    this.releaseAllSnapshots();
  }

  // Discards any unsaved edit and starts again from a fresh copy of the live mode
  resetDraft(): void {
    this.releaseAllSnapshots();
    this.meshFileConfigs.clear();
    this.draftMode = this.mode ? structuredClone(this.mode) : null;
    this.draftScenario =
      this.draftMode && this.scenarioId
        ? (this.draftMode.scenarios[this.scenarioId] ?? null)
        : null;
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
      // Without a field of their own: filled by postProcessMesh when a model is picked
      bbox: [mesh?.bbox ?? { x: 0, y: 0, z: 0 }],
      corner: [mesh?.corner ?? { x: 0, y: 0, z: 0 }],
      gallery: [mesh?.gallery ?? []],
    });
  }

  getMeshFileConfig(meshId: string): FileDetailDataType {
    let config = this.meshFileConfigs.get(meshId);
    if (!config) {
      config = {
        template:
          'avatar_game/${user.uid}/meshes/${date.year}-${date.month}-${date.day}/${random}.${extension}',
        mimeTypes: ['.glb'],
        maxSizeMB: 60,
        postProcess: (data) => this.postProcessMesh(meshId, data),
      };
      this.meshFileConfigs.set(meshId, config);
    }
    return config;
  }

  // Like postProcessFile in pages/index/index.ts: computes bbox, corner and 3 snapshots
  async postProcessMesh(meshId: string, data: FilePickedDataType): Promise<void> {
    const { bbox, corner, snapshotUrls } = await this.avatarSrv.postProcess3DModel(
      data.blob,
      SNAPSHOT_FRONTS,
    );
    const group = this.findMeshGroup(meshId);
    const urls = snapshotUrls.filter((url): url is string => url != null);
    if (!group) {
      // The mesh was removed while processing
      urls.forEach((url) => URL.revokeObjectURL(url));
      return;
    }
    this.releaseSnapshots(meshId);
    this.pendingSnapshots.set(meshId, urls);
    group.patchValue({ bbox, corner, gallery: this.toGallery(urls) });
    this.cdr.detectChanges();
  }

  private toGallery(images: string[]): ImageGalleryType[] {
    return images.map((image, index) => ({
      id: `${index}`,
      image,
      description: ``,
    }));
  }

  getGallery(meshGroup: AbstractControl): ImageGalleryType[] {
    return meshGroup.get('gallery')?.value ?? [];
  }

  private findMeshGroup(meshId: string): FormGroup | null {
    const group = this.meshes.controls.find((control) => control.get('id')?.value == meshId);
    return (group as FormGroup) ?? null;
  }

  private releaseSnapshots(meshId: string): void {
    this.pendingSnapshots.get(meshId)?.forEach((url) => URL.revokeObjectURL(url));
    this.pendingSnapshots.delete(meshId);
  }

  private releaseAllSnapshots(): void {
    Array.from(this.pendingSnapshots.keys()).forEach((meshId) => this.releaseSnapshots(meshId));
  }

  // Uploads the in-memory snapshots and replaces them in the gallery with their bucket paths
  async uploadPendingSnapshots(): Promise<void> {
    const usedPaths = new Set<string>();
    for (const [meshId, urls] of Array.from(this.pendingSnapshots.entries())) {
      const group = this.findMeshGroup(meshId);
      if (!group) {
        this.releaseSnapshots(meshId);
        continue;
      }
      const paths: string[] = [];
      for (const url of urls) {
        const blob = await (await fetch(url)).blob();
        const path = await this.nextSnapshotPath(usedPaths);
        await this.fileSrv.upload(path, blob, 'bucket');
        paths.push(path);
      }
      this.releaseSnapshots(meshId);
      group.patchValue({ gallery: this.toGallery(paths) });
    }
    this.cdr.detectChanges();
  }

  // ${random} comes from the current millisecond, so wait until the path is a new one
  private async nextSnapshotPath(usedPaths: Set<string>): Promise<string> {
    let path = getBucketPath(SNAPSHOT_TEMPLATE, '', { user: AuthService.userStatic });
    while (usedPaths.has(path)) {
      await new Promise((resolve) => setTimeout(resolve, 2));
      path = getBucketPath(SNAPSHOT_TEMPLATE, '', { user: AuthService.userStatic });
    }
    usedPaths.add(path);
    return path;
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
    const meshId = this.meshes.at(meshIndex).get('id')?.value;
    this.releaseSnapshots(meshId);
    this.meshFileConfigs.delete(meshId);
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
    await this.uploadPendingSnapshots();
    // Keep the fields this editor does not handle yet
    const previous = new Map((this.draftScenario.meshes ?? []).map((mesh) => [mesh.id, mesh]));
    const formMeshes: {
      id: string;
      name: string;
      url: string | null;
      isTerrain: boolean;
      bbox: Point3D;
      corner: Point3D;
      gallery: ImageGalleryType[];
    }[] = this.meshes.value;
    // draftScenario lives inside draftMode.scenarios, so this updates the copy, not the live mode
    this.draftScenario.meshes = formMeshes.map((formMesh) => ({
      ...(previous.get(formMesh.id) ?? this.newMeshDefaults()),
      id: formMesh.id,
      name: formMesh.name,
      url: formMesh.url ?? '',
      isTerrain: formMesh.isTerrain,
      bbox: formMesh.bbox,
      corner: formMesh.corner,
      gallery: formMesh.gallery,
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
