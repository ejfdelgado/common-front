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
import { AvatarModel, AvatarPart } from 'src/types/WorldAvatar';
import { AVATAR_PARTS, MESH_OPTIONS, MESH_PREVIEW } from 'src/types/WorldAvatarLibrary';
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
  ],
  templateUrl: './avatar-edit.html',
  styleUrl: './avatar-edit.scss',
})
export class AvatarEditComponent implements AfterViewInit, OnDestroy {
  @ViewChild(PhotoGallery) photoGallery?: PhotoGallery;
  @ViewChild(FileFieldComponent) fileField?: FileFieldComponent;
  saving = false;
  typeOptions = TYPE_OPTIONS;
  private keydownSub: Subscription;
  gallery: ImageGalleryType[] = [];
  galleryHead: ImageGalleryType[] = [];
  galleryTrunk: ImageGalleryType[] = [];
  galleryLegs: ImageGalleryType[] = [];
  galleryFoot: ImageGalleryType[] = [];
  selectedMeshPath: string | null;
  avatarForm: FormGroup;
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

  ngAfterViewInit(): void {
    // Preselect the current mesh; deferred to avoid ExpressionChangedAfterItHasBeenChecked
    const initial = this.selectedMeshPath;
    if (initial) {
      setTimeout(() => {
        const gallery = this.photoGallery;
        if (gallery) {
          gallery.gotToId(initial);
        }
      });
    }
  }

  async save(): Promise<void> {
    if (this.saving) {
      return;
    }
    this.saving = true;
    try {
      // Upload the picked file (if any) before storing its path
      await this.fileField?.syncIfNeeded();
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

    if (this.selectedMeshPath == 'custom') {
      if (avatarValue.customLoadedMesh != null) {
        this.data.meshPath = avatarValue.customLoadedMesh;
      }
    } else if (this.selectedMeshPath == 'none') {
      this.data.meshPath = null;
    } else {
      this.data.meshPath = this.selectedMeshPath ?? null;
    }
    this.dialogRef.close(this.data);
  }

  ngOnDestroy() {
    this.keydownSub.unsubscribe();
  }

  cancel(): void {
    this.dialogRef.close(null);
  }

  selectItem(item: ImageGalleryType) {
    this.selectedMeshPath = item.id;
  }

  selectBodyPart(part: string, item: ImageGalleryType) {
    if (!this.data.parts) {
      this.data.parts = {
        headMeshPath: AVATAR_PARTS.head[0].meshPath,
        trunkMeshPath: AVATAR_PARTS.trunk[0].meshPath,
        legsMeshPath: AVATAR_PARTS.legs[0].meshPath,
        footMeshPath: AVATAR_PARTS.foot[0].meshPath,
      };
    }
    const partList: AvatarPart[] = (AVATAR_PARTS as any)[part];
    const taken = partList.find((el) => (el.id == item.id));
    if (taken) {
      switch (part) {
        case 'head':
          this.data.parts.headMeshPath = taken.meshPath;
          break;
        case 'trunk':
          this.data.parts.trunkMeshPath = taken.meshPath;
          break;
        case 'legs':
          this.data.parts.legsMeshPath = taken.meshPath;
          break;
        case 'foot':
          this.data.parts.footMeshPath = taken.meshPath;
          break;
      }
    }
  }
}
