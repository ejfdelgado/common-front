import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  Inject,
  OnDestroy,
  ViewChild,
} from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { AvatarBodyParts, AvatarModel, AvatarPart } from 'src/types/WorldAvatar';
import {
  AVATAR_PARTS,
  AVATAR_PARTS_IDS,
  MESH_OPTIONS,
  MESH_PREVIEW,
} from 'src/types/WorldAvatarLibrary';
import { Subscription } from 'rxjs';
import { TranslatePipe } from 'src/app/pipes/translate.pipe';
import { AsyncPipe } from '@angular/common';
import { PhotoGallery } from 'src/app/components/photo-gallery/photo-gallery';
import { FileDetailDataType, ImageGalleryType, SelectOptionString } from 'src/types/fieldsTypes';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ModalService } from '@services/modal.service';
import { FileFieldComponent } from 'src/app/components/fields/file-field/file-field';
import { ConfirmDialogService } from 'src/app/services/confirm-dialog.service';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { translateSelectOptions } from 'src/app/tools/SelectOptionUtils';
import { TranslateService } from 'src/app/services/translate.service';
import { NgInit } from 'src/app/directives/NgInit';

const TYPE_OPTIONS: SelectOptionString[] = [
  { label: '', label_key: 'one', value: 'ONE' },
  { label: '', label_key: 'parts', value: 'PARTS' },
];

@Component({
  selector: 'app-avatar-edit',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatSelectModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MatTabsModule,
    TranslatePipe,
    AsyncPipe,
    PhotoGallery,
    FormsModule,
    FileFieldComponent,
    NgInit,
  ],
  templateUrl: './avatar-edit.html',
  styleUrl: './avatar-edit.scss',
})
export class AvatarEditComponent implements OnDestroy {
  // Tab content is rendered lazily, so a gallery is only defined while its tab has been rendered
  @ViewChild('photoGalleryOne') photoGalleryOne?: PhotoGallery;
  @ViewChild('photoGalleryHead') photoGalleryHead?: PhotoGallery;
  @ViewChild('photoGalleryTrunk') photoGalleryTrunk?: PhotoGallery;
  @ViewChild('photoGalleryLegs') photoGalleryLegs?: PhotoGallery;
  @ViewChild('photoGalleryFoot') photoGalleryFoot?: PhotoGallery;
  @ViewChild('fileFieldOne') fileFieldOne?: FileFieldComponent;
  @ViewChild('fileFieldHead') fileFieldHead?: FileFieldComponent;
  @ViewChild('fileFieldTrunk') fileFieldTrunk?: FileFieldComponent;
  @ViewChild('fileFieldLegs') fileFieldLegs?: FileFieldComponent;
  @ViewChild('fileFieldFoot') fileFieldFoot?: FileFieldComponent;
  saving = false;
  typeOptions = TYPE_OPTIONS;
  private keydownSub: Subscription;
  private typeSub: Subscription;
  gallery: ImageGalleryType[] = [];
  galleryHead: ImageGalleryType[] = [];
  galleryTrunk: ImageGalleryType[] = [];
  galleryLegs: ImageGalleryType[] = [];
  galleryFoot: ImageGalleryType[] = [];
  selectedMeshPath: string | null;
  selectedMeshPathParts: {
    head: string | null;
    trunk: string | null;
    legs: string | null;
    foot: string | null;
  } = {
    head: null,
    trunk: null,
    legs: null,
    foot: null,
  };
  avatarForm: FormGroup;
  avatarFormHead: FormGroup;
  avatarFormTrunk: FormGroup;
  avatarFormLegs: FormGroup;
  avatarFormFoot: FormGroup;
  filePickerConfig: FileDetailDataType = {
    template:
      'avatar/${user.uid}/${date.year}-${date.month}-${date.day}/custom_avatar/${random}.${extension}',
    maxSizeMB: 10,
    // Some OSes report .glb files as octet-stream (or leave the type empty)
    mimeTypes: ['model/gltf-binary', 'application/octet-stream'],
  };

  constructor(
    private dialogRef: MatDialogRef<AvatarEditComponent>,
    @Inject(MAT_DIALOG_DATA) public data: AvatarModel,
    private modalSrv: ModalService,
    public confirmSrv: ConfirmDialogService,
    public cdr: ChangeDetectorRef,
    private fb: FormBuilder,
    public translateSrv: TranslateService,
  ) {
    // Apply for single 3d model
    this.selectedMeshPath = data.meshPath ?? null;
    let customLoadedMesh: string | null = null;
    if (this.isCustomMeshPath(this.selectedMeshPath)) {
      this.selectedMeshPath = 'custom';
      customLoadedMesh = data.meshPath ? data.meshPath : null;
    } else if (this.selectedMeshPath == null) {
      this.selectedMeshPath = 'none';
    }
    this.keydownSub = this.dialogRef.keydownEvents().subscribe((event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.cancel();
      }
    });
    //Build the gallery
    this.buildGalleries();

    this.avatarForm = this.fb.group({
      type: [data.type ?? 'ONE'],
      customLoadedMesh: [customLoadedMesh],
    });

    // Apply for parts 3d model
    this.avatarFormHead = this.fb.group({ customLoadedMesh: [null] });
    this.avatarFormTrunk = this.fb.group({ customLoadedMesh: [null] });
    this.avatarFormLegs = this.fb.group({ customLoadedMesh: [null] });
    this.avatarFormFoot = this.fb.group({ customLoadedMesh: [null] });
    this.syncPartsState();

    // Switching to PARTS starts from a consistent (default) set of parts
    this.typeSub = this.avatarForm.get('type')!.valueChanges.subscribe((type) => {
      if (type === 'PARTS') {
        this.syncPartsState(true);
      }
    });

    translateSelectOptions(
      'avatar',
      this.typeOptions,
      this.cdr,
      this.translateSrv,
      'popup.avatar.tabs.general.types.',
    );
  }

  buildGalleries() {
    for (let option of MESH_OPTIONS) {
      this.gallery.push({
        id: option.value,
        image: MESH_PREVIEW[option.value],
        description: option.label,
      });
    }

    for (let option of AVATAR_PARTS.head) {
      this.galleryHead.push({
        id: option.id,
        image: option.preview,
        description: option.label,
      });
    }

    for (let option of AVATAR_PARTS.trunk) {
      this.galleryTrunk.push({
        id: option.id,
        image: option.preview,
        description: option.label,
      });
    }

    for (let option of AVATAR_PARTS.legs) {
      this.galleryLegs.push({
        id: option.id,
        image: option.preview,
        description: option.label,
      });
    }

    for (let option of AVATAR_PARTS.foot) {
      this.galleryFoot.push({
        id: option.id,
        image: option.preview,
        description: option.label,
      });
    }
  }

  isCustomMeshPath(meshPath: string | null) {
    if (typeof meshPath !== 'string') {
      return false;
    }
    const found = MESH_OPTIONS.find((el) => el.value == meshPath);
    return !found;
  }

  isCustomMeshPathPart(part: AVATAR_PARTS_IDS, meshPath: string | null) {
    if (typeof meshPath !== 'string') {
      return false;
    }
    const list: AvatarPart[] = (AVATAR_PARTS as any)[part];
    const found = list.find((el) => el.meshPath == meshPath);
    return found;
  }

  autoGalleryOne(): void {
    requestAnimationFrame(() => {
      const initial = this.selectedMeshPath;
      if (initial) {
        this.photoGalleryOne?.gotToId(initial);
      }
    });
  }

  getPartGallery(part: AVATAR_PARTS_IDS): PhotoGallery | undefined {
    switch (part) {
      case 'head':
        return this.photoGalleryHead;
      case 'trunk':
        return this.photoGalleryTrunk;
      case 'legs':
        return this.photoGalleryLegs;
      case 'foot':
        return this.photoGalleryFoot;
    }
  }

  getPartFileField(part: AVATAR_PARTS_IDS): FileFieldComponent | undefined {
    switch (part) {
      case 'head':
        return this.fileFieldHead;
      case 'trunk':
        return this.fileFieldTrunk;
      case 'legs':
        return this.fileFieldLegs;
      case 'foot':
        return this.fileFieldFoot;
    }
  }

  autoGalleryPart(part: AVATAR_PARTS_IDS) {
    requestAnimationFrame(() => {
      const parts = this.assureDataParts();
      const gallery = this.getPartGallery(part);
      const partList: AvatarPart[] = (AVATAR_PARTS as any)[part];
      let meshPart: string | null = null;
      switch (part) {
        case 'head':
          meshPart = parts.headMeshPath;
          break;
        case 'trunk':
          meshPart = parts.trunkMeshPath;
          break;
        case 'legs':
          meshPart = parts.legsMeshPath;
          break;
        case 'foot':
          meshPart = parts.footMeshPath;
          break;
      }
      if (!meshPart) {
        return;
      }
      const taken = partList.find((el) => el.meshPath == meshPart);
      if (taken) {
        gallery?.gotToId(taken.id);
      }
    });
  }

  async save(): Promise<void> {
    if (this.saving) {
      return;
    }
    this.saving = true;
    try {
      // Upload the picked file(s) (if any) before storing their paths
      if (this.avatarForm.value.type === 'PARTS') {
        await Promise.all([
          this.fileFieldHead?.syncIfNeeded(),
          this.fileFieldTrunk?.syncIfNeeded(),
          this.fileFieldLegs?.syncIfNeeded(),
          this.fileFieldFoot?.syncIfNeeded(),
        ]);
      } else {
        await this.fileFieldOne?.syncIfNeeded();
      }
    } catch (err: any) {
      this.saving = false;
      this.modalSrv.alert({
        title: 'Ups!',
        txt: err?.message ? err.message : String(err),
      });
      return;
    }

    // Mesh:
    const avatarValue = this.avatarForm.value;
    this.data.type = avatarValue.type;

    // Custom ONE mesh
    if (this.selectedMeshPath == 'custom') {
      if (avatarValue.customLoadedMesh != null) {
        this.data.meshPath = avatarValue.customLoadedMesh;
      }
    } else if (this.selectedMeshPath == 'none') {
      this.data.meshPath = null;
    } else {
      this.data.meshPath = this.selectedMeshPath ?? null;
    }

    // Custom PARTS meshes
    if (this.data.type == 'PARTS') {
      const parts = this.assureDataParts();
      if (this.selectedMeshPathParts.head == 'custom') {
        if (this.avatarFormHead.value.customLoadedMesh != null) {
          parts.headMeshPath = this.avatarFormHead.value.customLoadedMesh;
        }
      }
      if (this.selectedMeshPathParts.trunk == 'custom') {
        if (this.avatarFormTrunk.value.customLoadedMesh != null) {
          parts.trunkMeshPath = this.avatarFormTrunk.value.customLoadedMesh;
        }
      }
      if (this.selectedMeshPathParts.legs == 'custom') {
        if (this.avatarFormLegs.value.customLoadedMesh != null) {
          parts.legsMeshPath = this.avatarFormLegs.value.customLoadedMesh;
        }
      }
      if (this.selectedMeshPathParts.foot == 'custom') {
        if (this.avatarFormFoot.value.customLoadedMesh != null) {
          parts.footMeshPath = this.avatarFormFoot.value.customLoadedMesh;
        }
      }
    }

    // Close
    this.dialogRef.close(this.data);
  }

  ngOnDestroy() {
    this.keydownSub.unsubscribe();
    this.typeSub.unsubscribe();
  }

  cancel(): void {
    this.dialogRef.close(null);
  }

  selectItem(item: ImageGalleryType) {
    this.selectedMeshPath = item.id;
  }

  /**
   * Aligns selectedMeshPathParts and the part forms with data.parts.
   * With force, data.parts is first reset to the default parts.
   */
  syncPartsState(force: boolean = false) {
    const parts = this.assureDataParts(force);
    const PART_NAMES: AVATAR_PARTS_IDS[] = ['head', 'trunk', 'legs', 'foot'];
    for (const partName of PART_NAMES) {
      const meshPath: string | null = (parts as any)[partName + 'MeshPath'];
      const found = this.isCustomMeshPathPart(partName, meshPath);
      const isCustom = !found;
      (this.selectedMeshPathParts as any)[partName] = found ? found.id : 'custom';
      this.getPartForm(partName).patchValue({
        customLoadedMesh: isCustom ? meshPath : null,
      });
    }
  }

  getPartForm(part: AVATAR_PARTS_IDS): FormGroup {
    switch (part) {
      case 'head':
        return this.avatarFormHead;
      case 'trunk':
        return this.avatarFormTrunk;
      case 'legs':
        return this.avatarFormLegs;
      case 'foot':
        return this.avatarFormFoot;
    }
  }

  assureDataParts(force: boolean = false): AvatarBodyParts {
    if (!this.data.parts || force) {
      this.data.parts = {
        headMeshPath: AVATAR_PARTS.head[0].meshPath,
        trunkMeshPath: AVATAR_PARTS.trunk[0].meshPath,
        legsMeshPath: AVATAR_PARTS.legs[0].meshPath,
        footMeshPath: AVATAR_PARTS.foot[0].meshPath,
      };
    }
    return this.data.parts;
  }

  selectBodyPart(part: AVATAR_PARTS_IDS, item: ImageGalleryType) {
    const parts = this.assureDataParts();
    const partList: AvatarPart[] = (AVATAR_PARTS as any)[part];
    const taken = partList.find((el) => el.id == item.id);
    (this.selectedMeshPathParts as any)[part] = item.id;
    if (taken) {
      switch (part) {
        case 'head':
          parts.headMeshPath = taken.meshPath;
          break;
        case 'trunk':
          parts.trunkMeshPath = taken.meshPath;
          break;
        case 'legs':
          parts.legsMeshPath = taken.meshPath;
          break;
        case 'foot':
          parts.footMeshPath = taken.meshPath;
          break;
      }
    }
  }
}
