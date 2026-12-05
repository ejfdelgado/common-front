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
import { AvatarModel } from 'src/types/WorldAvatar';
import { MESH_OPTIONS, MESH_PREVIEW } from 'src/types/WorldAvatarLibrary';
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

const TYPE_OPTIONS: SelectOptionString[] = [
  { label: '', label_key: 'popup.avatar.tabs.general.types.one', value: 'ONE' },
  { label: '', label_key: 'popup.avatar.tabs.general.types.parts', value: 'PARTS' },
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
  selectedMeshPath: string | null;
  customLoadedMesh: string | null = null;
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
  ) {
    this.selectedMeshPath = data.meshPath ?? null;
    if (this.isCustomMeshPath(this.selectedMeshPath)) {
      this.selectedMeshPath = 'custom';
      this.customLoadedMesh = data.meshPath ? data.meshPath : null;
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
    for (let option of MESH_OPTIONS) {
      this.gallery.push({
        id: option.value,
        image: MESH_PREVIEW[option.value],
        description: option.label,
      });
    }

    this.avatarForm = this.fb.group({
      type: [data.type ?? 'ONE'],
    });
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
      if (this.customLoadedMesh != null) {
        this.data.meshPath = this.customLoadedMesh;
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

  async deleteModel() {
    const confirm = await this.confirmSrv.confirm({
      title: 'Está seguro?',
      message: 'Al borrar no se podrá deshacer',
    });
    if (!confirm) {
      return;
    }
    this.selectedMeshPath = null;
    this.customLoadedMesh = null;
    this.cdr.detectChanges();
  }
}
