import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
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
import {
  GameMesh,
  GameMeshInstance,
  GameMode,
  GameScenario,
  MESH_INSTANCE_ROTATION_STEP,
  MESH_INSTANCE_SCALE_MAX,
  MESH_INSTANCE_SCALE_MIN,
  MESH_INSTANCE_SCALE_STEP,
  MeshInstanceLocationEditEvent,
  MeshPaintEvent,
  computeMeshInstanceBounds,
} from '@mytypes/WorldAvatar';
import { ConfirmDialogService } from 'src/app/services/confirm-dialog.service';
import { OnOffToggleComponent } from 'src/app/components/fields/on-off-toggle/on-off-toggle';
import { FileFieldComponent } from 'src/app/components/fields/file-field/file-field';
import {
  FileDetailDataType,
  FilePickedDataType,
  ImageGalleryType,
  SliderDetailDataType,
} from 'src/types/fieldsTypes';
import { SliderComponent } from 'src/app/components/fields/slider/slider';
import { MatSelectModule } from '@angular/material/select';
import { PhotoGallery } from 'src/app/components/photo-gallery/photo-gallery';
import { AvatarService } from 'src/app/services/avatar.service';
import { FileService } from 'src/app/services/file.srv';
import { AuthService } from 'src/app/services/auth.service';
import { getBucketPath } from 'src/app/tools/BucketPaths';
import { SnapshotType } from '@mytypes/ActionGameTypes';
import { Point3D } from '@mytypes/BodyTypes';
import { Subscription } from 'rxjs';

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
    SliderComponent,
    MatSelectModule,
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
  // Fired on every rotation/scale slider change, for a live (unsaved) preview in the 3D scene
  @Output() instanceTransform = new EventEmitter<GameMeshInstance>();
  // Asks the 3D view to place this instance with the mouse (orbit controls off), or null to stop
  @Output() locationEditing = new EventEmitter<GameMeshInstance | null>();
  // Fired when an instance gets selected, so the 3D view moves to it. instances are all the
  // instances of the form (unsaved changes included)
  // fitCamera is false when the camera must stay (e.g. an instance just painted)
  @Output() instanceFocus = new EventEmitter<{
    instance: GameMeshInstance;
    instances: GameMeshInstance[];
    fitCamera: boolean;
  }>();
  // Asks the 3D view to paint with this mesh (every click adds an instance), or null to stop
  @Output() meshPaint = new EventEmitter<GameMesh | null>();
  // Fired with the id of an instance deleted (after confirmation), to remove it from the 3D view
  @Output() instanceRemoved = new EventEmitter<string>();
  draftMode: GameMode | null = null;
  draftScenario: GameScenario | null = null;
  selectedTabIndex = 0;
  meshesSearchControl = new FormControl('');
  instancesSearchControl = new FormControl('');
  meshesForm: FormGroup;
  instancesForm: FormGroup;
  @ViewChild('meshesScroll') meshesScroll?: ElementRef<HTMLElement>;
  @ViewChild('instancesScroll') instancesScroll?: ElementRef<HTMLElement>;
  // Rotation around the vertical axis, in degrees
  readonly rotationSliderConfig: SliderDetailDataType = {
    min: 0,
    max: 360,
    step: MESH_INSTANCE_ROTATION_STEP,
  };
  // Exponent of the scale: the real scale is Math.pow(10, value)
  readonly scaleSliderConfig: SliderDetailDataType = {
    min: MESH_INSTANCE_SCALE_MIN,
    max: MESH_INSTANCE_SCALE_MAX,
    step: MESH_INSTANCE_SCALE_STEP,
  };
  @ViewChildren(FileFieldComponent) fileFields!: QueryList<FileFieldComponent>;
  // One file config per mesh id, so postProcess knows which mesh the picked file belongs to
  private meshFileConfigs = new Map<string, FileDetailDataType>();
  // Snapshots generated in memory (blob: urls) and not uploaded yet, per mesh id
  private pendingSnapshots = new Map<string, string[]>();
  // Same height as the generated snapshots, so they are shown at their real size
  readonly galleryHeight = `${SNAPSHOT_SIZE + 100}px`;

  // Instance the user last interacted with (focus or click inside its card)
  lastSelected: GameMeshInstance | null = null;
  // Keeps lastSelected up to date while its card is edited
  private lastSelectedSub: Subscription | null = null;

  // Mesh the user last interacted with (focus or click inside its card)
  lastSelectedMesh: GameMesh | null = null;
  // Keeps lastSelectedMesh up to date while its card is edited
  private lastSelectedMeshSub: Subscription | null = null;
  // This reference allows to know wich mesh instance is being object of editing the location
  locationEditingMeshInstance: GameMeshInstance | null = null;
  // Selected Mesh to paint with
  meshPaintWith: GameMesh | null = null;
  // Paint toggle of each mesh (by mesh id). Not part of the mesh form: it is never saved
  private paintControls = new Map<string, FormControl<boolean>>();
  // A delete confirmation is open: another one (e.g. pressing X again) is not opened
  private removingInstance = false;
  // Meshes saved with a 3D model: only those can be painted with, because the 3D view loads
  // models from the saved meshes (an unsaved one would add instances that are not shown)
  private savedMeshIds = new Set<string>();

  constructor(
    private fb: FormBuilder,
    private cdr: ChangeDetectorRef,
    private confirmSrv: ConfirmDialogService,
    private avatarSrv: AvatarService,
    private fileSrv: FileService,
  ) {
    this.meshesForm = this.buildMeshesForm([]);
    this.instancesForm = this.buildInstancesForm([]);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['mode'] || changes['scenarioId']) {
      this.resetDraft();
    }
  }

  ngOnDestroy(): void {
    this.stopLocationEditing();
    this.stopMeshPaint();
    this.lastSelectedSub?.unsubscribe();
    this.lastSelectedMeshSub?.unsubscribe();
    this.releaseAllSnapshots();
  }

  // Discards any unsaved edit and starts again from a fresh copy of the live mode
  resetDraft(): void {
    // The instance being placed belongs to the form about to be replaced
    this.stopLocationEditing();
    this.releaseAllSnapshots();
    this.meshFileConfigs.clear();
    this.draftMode = this.mode ? structuredClone(this.mode) : null;
    this.draftScenario =
      this.draftMode && this.scenarioId
        ? (this.draftMode.scenarios[this.scenarioId] ?? null)
        : null;
    this.meshesForm = this.buildMeshesForm(this.draftScenario?.meshes ?? []);
    this.instancesForm = this.buildInstancesForm(this.draftScenario?.mesheInstances ?? []);
    // The draft is a fresh copy of the saved mode, so its meshes are the saved ones
    this.savedMeshIds = new Set(
      (this.draftScenario?.meshes ?? []).filter((mesh) => !!mesh.url).map((mesh) => mesh.id),
    );
    // Painting goes on after a save, unless its mesh is gone (or became terrain)
    if (this.meshPaintWith) {
      const paintGroup = this.findMeshGroup(this.meshPaintWith.id);
      if (paintGroup && !paintGroup.get('isTerrain')?.value && this.isMeshSaved(this.meshPaintWith.id)) {
        this.meshPaintWith = this.toGameMesh(paintGroup.value);
      } else {
        this.stopMeshPaint();
      }
    }
    // Keep the selection when the instance still exists (e.g. after a save), refreshed from the new data
    // The old subscription points to a form group that no longer exists
    this.lastSelectedSub?.unsubscribe();
    this.lastSelectedSub = null;
    const selectedIndex = this.instances.controls.findIndex(
      (control) => control.get('id')?.value === this.lastSelected?.id,
    );
    this.lastSelected = null;
    if (selectedIndex >= 0) {
      // Only selected again: the view stays where the user left it
      this.selectInstance(selectedIndex, false);
    }
    // Same for the selected mesh
    this.lastSelectedMeshSub?.unsubscribe();
    this.lastSelectedMeshSub = null;
    const selectedMeshIndex = this.meshes.controls.findIndex(
      (control) => control.get('id')?.value === this.lastSelectedMesh?.id,
    );
    this.lastSelectedMesh = null;
    if (selectedMeshIndex >= 0) {
      this.selectMesh(selectedMeshIndex);
    }
  }

  // Called on focusin / pointerdown anywhere inside a mesh card
  selectMesh(meshIndex: number): void {
    const group = this.meshes.at(meshIndex);
    if (!group) {
      return;
    }
    if (this.lastSelectedMesh?.id === group.get('id')?.value && this.lastSelectedMeshSub) {
      return;
    }
    this.lastSelectedMeshSub?.unsubscribe();
    this.lastSelectedMesh = this.toGameMesh(group.value);
    // Also follows postProcessMesh, which fills bbox, corner and gallery after a file is picked
    this.lastSelectedMeshSub = group.valueChanges.subscribe((value) => {
      this.lastSelectedMesh = this.toGameMesh(value);
    });
  }

  isLastSelectedMesh(meshGroup: AbstractControl): boolean {
    return !!this.lastSelectedMesh && this.lastSelectedMesh.id === meshGroup.get('id')?.value;
  }

  /**
   * Selects the mesh with this id (e.g. the mesh of the object clicked in the 3D scene).
   * @returns true when a mesh matched
   */
  selectMeshById(id: string, automaticDisplay: boolean = false): boolean {
    const index = this.meshes.controls.findIndex((control) => control.get('id')?.value === id);
    if (index < 0) {
      return false;
    }
    this.selectMesh(index);
    // Show it: Meshes tab, not hidden by the search, scrolled into view
    if (automaticDisplay) {
      this.selectedTabIndex = 0;
      if (!this.matchesMeshSearch(index)) {
        this.meshesSearchControl.setValue('');
      }
    }
    // The click may come from a canvas listener, outside Angular: refresh the view explicitly
    this.cdr.detectChanges();
    if (automaticDisplay) {
      requestAnimationFrame(() => {
        this.meshesScroll?.nativeElement
          .querySelectorAll('.item_card')
          [index]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
    return true;
  }

  private toGameMesh(value: {
    id: string;
    name: string;
    url: string | null;
    isTerrain: boolean;
    bbox: Point3D;
    corner: Point3D;
    sizeMB: number,
    gallery: ImageGalleryType[];
  }): GameMesh {
    return {
      id: value.id,
      name: value.name,
      url: value.url ?? '',
      isTerrain: value.isTerrain,
      bbox: value.bbox,
      corner: value.corner,
      gallery: value.gallery,
      sizeMB: value.sizeMB,
    };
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
    const group = this.fb.group({
      id: [mesh?.id ?? crypto.randomUUID()],
      name: [mesh?.name ?? '', Validators.required],
      url: [mesh?.url ?? ''],
      isTerrain: [mesh?.isTerrain === true],
      // Without a field of their own: filled by postProcessMesh when a model is picked
      bbox: [mesh?.bbox ?? { x: 0, y: 0, z: 0 }],
      corner: [mesh?.corner ?? { x: 0, y: 0, z: 0 }],
      sizeMB: [mesh?.sizeMB ?? 0],
      gallery: [mesh?.gallery ?? []],
    });
    // Terrain has no instances, so it can not be painted with. Lives as long as the group
    group.get('isTerrain')?.valueChanges.subscribe((isTerrain) => {
      if (isTerrain && this.meshPaintWith?.id === group.get('id')?.value) {
        this.stopMeshPaint();
      }
    });
    return group;
  }

  /**
   * Paint toggle of a mesh card: on paints with that mesh (only one at a time), off stops.
   * Created once per mesh id, so the template gets the same control on every check.
   */
  getPaintControl(meshId: string): FormControl<boolean> {
    let control = this.paintControls.get(meshId);
    if (!control) {
      control = new FormControl(this.meshPaintWith?.id === meshId, { nonNullable: true });
      control.valueChanges.subscribe((on) => {
        if (on) {
          this.startMeshPaint(meshId);
        } else if (this.meshPaintWith?.id === meshId) {
          this.stopMeshPaint();
        }
      });
      this.paintControls.set(meshId, control);
    }
    return control;
  }

  // Paints with this mesh: the 3D view adds an instance of it on every click
  isMeshSaved(meshId: string): boolean {
    return this.savedMeshIds.has(meshId);
  }

  startMeshPaint(meshId: string): void {
    const group = this.findMeshGroup(meshId);
    if (!group || group.get('isTerrain')?.value || !this.isMeshSaved(meshId)) {
      this.syncPaintControls();
      return;
    }
    // Only one edit interaction owns the 3D view's mouse
    this.stopLocationEditing();
    this.meshPaintWith = this.toGameMesh(group.value);
    this.syncPaintControls();
    this.meshPaint.emit({ ...this.meshPaintWith });
  }

  // Stops painting from the editor side (the 3D view is told to stop)
  stopMeshPaint(): void {
    if (!this.meshPaintWith) {
      return;
    }
    this.meshPaintWith = null;
    this.syncPaintControls();
    this.meshPaint.emit(null);
  }

  // Only the toggle of meshPaintWith is on. Without emitting, so it does not start / stop again
  private syncPaintControls(): void {
    this.paintControls.forEach((control, meshId) => {
      control.setValue(this.meshPaintWith?.id === meshId, { emitEvent: false });
    });
  }

  /**
   * From the 3D view: a paint click adds an instance of the mesh at the clicked point (it becomes
   * the selected instance and is loaded without moving the camera); cancel (Escape) turns the
   * toggle off.
   */
  onMeshPaintEvent(event: MeshPaintEvent): void {
    if (!this.meshPaintWith || this.meshPaintWith.id !== event.meshId) {
      return;
    }
    if (event.phase === 'cancel') {
      // The 3D view already left paint mode: nothing to emit
      this.meshPaintWith = null;
      this.syncPaintControls();
    } else if (event.location) {
      const { x, y, z } = event.location;
      this.instances.push(
        this.buildInstanceGroup({ meshId: event.meshId, location: { x, y, z } }),
      );
      this.selectInstance(this.instances.length - 1, false);
      if (this.lastSelected) {
        this.instanceFocus.emit({
          instance: { ...this.lastSelected },
          instances: this.instances.controls.map((control) => this.toMeshInstance(control.value)),
          fitCamera: false,
        });
      }
    }
    // The events come from canvas listeners, outside Angular: refresh the view explicitly
    this.cdr.detectChanges();
  }

  getMeshFileConfig(meshId: string): FileDetailDataType {
    let config = this.meshFileConfigs.get(meshId);
    if (!config) {
      config = {
        template:
          'avatar_game/${user.uid}/meshes/${date.year}-${date.month}-${date.day}/${random}.${extension}',
        mimeTypes: ['.glb'],
        maxSizeMB: 10,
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
    // Size of the picked .glb, in MB with 2 decimals
    const sizeMB = Math.round((data.blob.size / (1024 * 1024)) * 100) / 100;
    group.patchValue({ bbox, corner, sizeMB, gallery: this.toGallery(urls) });
    this.updateInstanceBoundsOfMesh(meshId);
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
    if (this.meshPaintWith?.id === meshId) {
      this.stopMeshPaint();
    }
    this.paintControls.delete(meshId);
    this.releaseSnapshots(meshId);
    this.meshFileConfigs.delete(meshId);
    if (this.lastSelectedMesh?.id === meshId) {
      this.lastSelectedMeshSub?.unsubscribe();
      this.lastSelectedMeshSub = null;
      this.lastSelectedMesh = null;
    }
    this.meshes.removeAt(meshIndex);
    // Instances of the removed mesh must pick another one before saving
    this.instances.controls.forEach((instance) => {
      if (instance.get('meshId')?.value == meshId) {
        instance.get('meshId')?.setValue(null);
        instance.get('meshId')?.markAsTouched();
      }
    });
    this.cdr.detectChanges();
  }

  private scrollToBottom(container?: ElementRef<HTMLElement>): void {
    const element = container?.nativeElement;
    if (!element) {
      return;
    }
    element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' });
  }

  get instances(): FormArray {
    return this.instancesForm.get('instances') as FormArray;
  }

  private buildInstancesForm(instances: GameMeshInstance[]): FormGroup {
    return this.fb.group({
      instances: this.fb.array(instances.map((instance) => this.buildInstanceGroup(instance))),
    });
  }

  private buildInstanceGroup(instance?: Partial<GameMeshInstance>): FormGroup {
    const group = this.fb.group({
      id: [instance?.id ?? crypto.randomUUID()],
      meshId: [instance?.meshId ?? null, Validators.required],
      collide: [instance?.collide === true],
      pickable: [instance?.pickable === true],
      rotation: [typeof instance?.rotation == 'number' ? instance.rotation : 0],
      scale: [typeof instance?.scale == 'number' ? instance.scale : 0],
      // Read only here: only displayed
      location: [instance?.location ?? { x: 0, y: 0, z: 0 }],
      // World bounding box, derived from location, rotation, scale and the mesh box
      min: [instance?.min ?? { x: 0, y: 0, z: 0 }],
      max: [instance?.max ?? { x: 0, y: 0, z: 0 }],
    });
    // Computed now (older data has no min / max) and again on every change of what it depends on.
    // The subscriptions live as long as the group, so they need no unsubscribe
    this.updateInstanceBounds(group);
    for (const name of ['location', 'rotation', 'scale', 'meshId']) {
      group.get(name)?.valueChanges.subscribe(() => this.updateInstanceBounds(group));
    }
    return group;
  }

  /**
   * Recomputes min / max of an instance group. Without emitting: it runs inside the change of
   * location / rotation / scale / meshId, and the group's own valueChanges, emitted right after,
   * already carries the new box.
   */
  private updateInstanceBounds(group: AbstractControl): void {
    const meshId = group.get('meshId')?.value;
    const mesh = meshId ? this.findMeshGroup(meshId)?.value : null;
    const { min, max } = computeMeshInstanceBounds(
      {
        location: group.get('location')?.value,
        rotation: group.get('rotation')?.value,
        scale: group.get('scale')?.value,
      },
      mesh,
    );
    group.patchValue({ min, max }, { emitEvent: false });
  }

  // A mesh got a new box (new file): every instance of it gets a new world box
  private updateInstanceBoundsOfMesh(meshId: string): void {
    this.instances.controls
      .filter((group) => group.get('meshId')?.value === meshId)
      .forEach((group) => this.updateInstanceBounds(group));
  }

  addInstance(): void {
    // A search would hide the new instance, so clear it first
    this.instancesSearchControl.setValue('');
    this.instances.push(this.buildInstanceGroup());
    this.cdr.detectChanges();
    this.scrollToBottom(this.instancesScroll);
  }

  /**
   * Called on focusin / pointerdown anywhere inside an instance card, and for 3D clicks.
   * @param focus false to only select it, without moving the 3D view to it
   */
  selectInstance(instanceIndex: number, focus: boolean = true): void {
    const group = this.instances.at(instanceIndex);
    if (!group) {
      return;
    }
    if (this.lastSelected?.id === group.get('id')?.value && this.lastSelectedSub) {
      return;
    }
    this.lastSelectedSub?.unsubscribe();
    this.lastSelected = this.toMeshInstance(group.value);
    this.selectMeshById(this.lastSelected.meshId, false);
    this.lastSelectedSub = group.valueChanges.subscribe((value) => {
      this.lastSelected = this.toMeshInstance(value);
    });
    if (focus) {
      this.instanceFocus.emit({
        instance: { ...this.lastSelected },
        instances: this.instances.controls.map((control) => this.toMeshInstance(control.value)),
        fitCamera: true,
      });
    }
  }

  /**
   * Selects the mesh instance with this id (e.g. the object clicked in the 3D scene).
   * @returns true when an instance matched
   */
  selectInstanceById(id: string, automaticDisplay: boolean = false): boolean {
    const index = this.instances.controls.findIndex((control) => control.get('id')?.value === id);
    if (index < 0) {
      return false;
    }
    this.selectInstance(index);
    if (automaticDisplay) {
      // Show it: Instances tab, not hidden by the search, scrolled into view
      this.selectedTabIndex = 1;
      if (!this.matchesInstanceSearch(index)) {
        this.instancesSearchControl.setValue('');
      }
    }
    // The click comes from a canvas listener, outside Angular: refresh the view explicitly
    this.cdr.detectChanges();
    if (automaticDisplay) {
      requestAnimationFrame(() => {
        this.instancesScroll?.nativeElement
          .querySelectorAll('.item_card')
          [index]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
    return true;
  }

  isLastSelected(instanceGroup: AbstractControl): boolean {
    return !!this.lastSelected && this.lastSelected.id === instanceGroup.get('id')?.value;
  }

  private toMeshInstance(value: {
    id: string;
    meshId: string;
    collide: boolean;
    pickable: boolean;
    rotation: number;
    scale: number;
    location: Point3D;
    min: Point3D;
    max: Point3D;
  }): GameMeshInstance {
    return {
      id: value.id,
      meshId: value.meshId,
      collide: value.collide,
      pickable: value.pickable,
      location: value.location,
      rotation: value.rotation,
      scale: value.scale,
      min: value.min,
      max: value.max,
    };
  }

  async removeInstance(instanceIndex: number): Promise<void> {
    const instanceId: string | undefined = this.instances.at(instanceIndex)?.get('id')?.value;
    if (!instanceId || this.removingInstance) {
      return;
    }
    let confirm: boolean;
    this.removingInstance = true;
    try {
      confirm = await this.confirmSrv.confirm({
        title: 'confirm.sure',
        message: 'confirm.erase_cant_undo',
        langFolder: 'general',
      });
    } finally {
      this.removingInstance = false;
    }
    if (!confirm) {
      return;
    }
    // By id: the list may have changed while the dialog was open (e.g. painting)
    instanceIndex = this.instances.controls.findIndex(
      (control) => control.get('id')?.value === instanceId,
    );
    if (instanceIndex < 0) {
      return;
    }
    // Placing it with the mouse makes no sense any more
    if (this.locationEditingMeshInstance?.id === instanceId) {
      this.stopLocationEditing();
    }
    if (this.lastSelected?.id === instanceId) {
      this.lastSelectedSub?.unsubscribe();
      this.lastSelectedSub = null;
      this.lastSelected = null;
    }
    this.instances.removeAt(instanceIndex);
    // Gone from the 3D view now too (it is only saved with the next save)
    this.instanceRemoved.emit(instanceId);
    this.cdr.detectChanges();
  }

  // Options of the mesh drop down: the meshes as they are being edited in the first tab
  get meshOptions(): { id: string; name: string }[] {
    return this.meshes.value
      .filter((e: any) => {
        return !e.isTerrain;
      })
      .map((mesh: { id: string; name: string }) => ({
        id: mesh.id,
        name: mesh.name,
      }));
  }

  getMeshName(meshId: string | null): string {
    if (!meshId) {
      return '';
    }
    return this.meshes.value.find((mesh: { id: string }) => mesh.id == meshId)?.name ?? '';
  }

  matchesInstanceSearch(index: number): boolean {
    const query = (this.instancesSearchControl.value ?? '').trim().toLowerCase();
    if (!query) {
      return true;
    }
    const meshName = this.getMeshName(this.instances.at(index).get('meshId')?.value);
    return meshName.toLowerCase().includes(query);
  }

  hasVisibleInstances(): boolean {
    return this.instances.controls.some((_, index) => this.matchesInstanceSearch(index));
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

  // Both tabs edit the same draft and instances point to meshes, so every Save button saves both
  async saveAll(): Promise<void> {
    if (!this.draftMode || !this.draftScenario) {
      return;
    }
    if (this.meshesForm.invalid || this.instancesForm.invalid) {
      this.meshesForm.markAllAsTouched();
      this.instancesForm.markAllAsTouched();
      // Show the first tab with an error
      this.selectedTabIndex = this.meshesForm.invalid ? 0 : 1;
      this.cdr.detectChanges();
      return;
    }
    // Upload the picked files first, so the urls point to files that exist
    await this.syncIfNeeded();
    await this.uploadPendingSnapshots();
    this.applyMeshes(this.draftScenario);
    this.applyInstances(this.draftScenario);
    this.save.emit(this.draftMode);
  }

  // draftScenario lives inside draftMode.scenarios, so these update the copy, not the live mode
  private applyMeshes(scenario: GameScenario): void {
    // Keep the fields this editor does not handle yet
    const previous = new Map((scenario.meshes ?? []).map((mesh) => [mesh.id, mesh]));
    const formMeshes: {
      id: string;
      name: string;
      url: string | null;
      isTerrain: boolean;
      bbox: Point3D;
      corner: Point3D;
      gallery: ImageGalleryType[];
    }[] = this.meshes.value;
    scenario.meshes = formMeshes.map((formMesh) => ({
      ...(previous.get(formMesh.id) ?? this.newMeshDefaults()),
      id: formMesh.id,
      name: formMesh.name,
      url: formMesh.url ?? '',
      isTerrain: formMesh.isTerrain,
      bbox: formMesh.bbox,
      corner: formMesh.corner,
      gallery: formMesh.gallery,
    }));
  }

  private applyInstances(scenario: GameScenario): void {
    const previous = new Map(
      (scenario.mesheInstances ?? []).map((instance) => [instance.id, instance]),
    );
    const formInstances: {
      id: string;
      meshId: string;
      collide: boolean;
      pickable: boolean;
      rotation: number;
      scale: number;
      location: Point3D;
    }[] = this.instances.value;
    scenario.mesheInstances = formInstances.map((formInstance) => {
      const old = previous.get(formInstance.id);
      // From the saved meshes (applyMeshes runs first), so the stored box always matches them
      const mesh = scenario.meshes.find((candidate) => candidate.id === formInstance.meshId);
      const instance: GameMeshInstance = {
        ...old,
        id: formInstance.id,
        meshId: formInstance.meshId,
        collide: formInstance.collide,
        pickable: formInstance.pickable,
        location: formInstance.location,
        // Degrees around the up axis
        rotation: formInstance.rotation,
        // Stored as the exponent: the real scale is Math.pow(10, value)
        scale: formInstance.scale,
        // After ...old: the saved box must follow the current location, rotation and scale
        ...computeMeshInstanceBounds(formInstance, mesh),
      };
      // Transient, not intended to be saved
      delete instance.ref;
      return instance;
    });
  }

  async syncIfNeeded(): Promise<void> {
    const fields = this.fileFields.toArray();
    for (let i = 0; i < fields.length; i++) {
      await fields[i].syncIfNeeded();
    }
  }

  private newMeshDefaults(): Omit<GameMesh, 'id' | 'name'> {
    return {
      url: '',
      bbox: { x: 0, y: 0, z: 0 },
      corner: { x: 0, y: 0, z: 0 },
      gallery: [],
      isTerrain: false,
      sizeMB: 0,
    };
  }

  onTabChange(event: MatTabChangeEvent) {
    this.selectedTabIndex = event.index;
  }

  clearSearch(control: FormControl) {
    control.setValue('');
  }

  // Current form state of the instance, with ref pointing to its mesh (live form values)
  toMeshInstanceWithRef(instanceGroup: AbstractControl): GameMeshInstance {
    const instance = this.toMeshInstance(instanceGroup.value);
    const meshValue = this.meshes.value.find((mesh: { id: string }) => mesh.id == instance.meshId);
    if (meshValue) {
      const savedMesh = this.draftScenario?.meshes?.find((mesh) => mesh.id == instance.meshId);
      instance.ref = { ...savedMesh, ...meshValue } as GameMesh;
    }
    return instance;
  }

  /**
   * Keys for the selected instance (the editor only exists in edit mode):
   * - Tab enters its location editing. While editing, the 3D view takes Tab to leave it, and
   *   marks it as handled.
   * - X (or x) deletes it, asking first like the delete button.
   * They keep their usual meaning in text fields and in overlays (dialogs, drop downs).
   */
  @HostListener('window:keydown', ['$event'])
  onWindowKeyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented || !this.lastSelected) {
      return;
    }
    const isTab = event.key === 'Tab' && !event.shiftKey;
    // Case insensitive: Shift or Caps Lock give 'X'
    const isDelete = event.key.toLowerCase() === 'x';
    if (!isTab && !isDelete) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target && (this.isTextEntry(target) || target.closest('.cdk-overlay-container'))) {
      return;
    }
    const selectedId = this.lastSelected.id;
    const index = this.instances.controls.findIndex(
      (control) => control.get('id')?.value === selectedId,
    );
    if (index < 0) {
      return;
    }
    if (isTab) {
      if (this.locationEditingMeshInstance) {
        return;
      }
      event.preventDefault();
      this.startLocationEditing(index);
      this.cdr.detectChanges();
    } else {
      event.preventDefault();
      this.removeInstance(index).catch((err) => console.error(err));
    }
  }

  // Where Tab is part of typing / moving between fields
  private isTextEntry(element: HTMLElement): boolean {
    if (element.isContentEditable || element.tagName === 'TEXTAREA') {
      return true;
    }
    if (element.tagName === 'INPUT') {
      const type = (element as HTMLInputElement).type;
      return !['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'color'].includes(
        type,
      );
    }
    return false;
  }

  // Enters location editing for this instance: it becomes the selected one and the 3D view takes the mouse
  startLocationEditing(instanceIndex: number): void {
    if (this.locationEditingMeshInstance) {
      return;
    }
    // Only one edit interaction owns the 3D view's mouse
    this.stopMeshPaint();
    this.selectInstance(instanceIndex);
    if (!this.lastSelected) {
      return;
    }
    this.locationEditingMeshInstance = { ...this.lastSelected };
    this.locationEditing.emit({ ...this.locationEditingMeshInstance });
  }

  // Leaves location editing from the editor side (the 3D view is told to stop without moving it)
  stopLocationEditing(): void {
    if (!this.locationEditingMeshInstance) {
      return;
    }
    this.locationEditingMeshInstance = null;
    this.locationEditing.emit(null);
  }

  isLocationEditing(instanceGroup: AbstractControl): boolean {
    return this.locationEditingMeshInstance?.id === instanceGroup.get('id')?.value;
  }

  /**
   * Location from the 3D view: every move updates the form, and end / cancel leave the mode.
   * On cancel the location is the original one, so the form goes back to it.
   */
  onLocationEditEvent(event: MeshInstanceLocationEditEvent): void {
    const editing = this.locationEditingMeshInstance;
    if (!editing || editing.id !== event.instanceId) {
      return;
    }
    const group = this.instances.controls.find((control) => control.get('id')?.value === editing.id);
    const location = group?.get('location');
    if (location && event.location) {
      location.setValue({ x: event.location.x, y: event.location.y, z: event.location.z });
      location.markAsDirty();
    }
    // Mouse wheel (transform), or the original values back (cancel)
    const rotation = group?.get('rotation');
    if (rotation && typeof event.rotation == 'number') {
      rotation.setValue(event.rotation);
      rotation.markAsDirty();
    }
    const scale = group?.get('scale');
    if (scale && typeof event.scale == 'number') {
      scale.setValue(event.scale);
      scale.markAsDirty();
    }
    if (event.phase === 'end' || event.phase === 'cancel') {
      this.locationEditingMeshInstance = null;
    }
    // The events come from canvas listeners, outside Angular: refresh the view explicitly
    this.cdr.detectChanges();
  }

  meshInstanceRotationEvent(instance: GameMeshInstance, rotation: number) {
    this.instanceTransform.emit({ ...instance, rotation });
  }

  meshInstanceScaleEvent(instance: GameMeshInstance, scale: number) {
    this.instanceTransform.emit({ ...instance, scale });
  }
}
