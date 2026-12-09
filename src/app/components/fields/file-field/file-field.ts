import { CommonModule } from '@angular/common';
import {
  Component,
  forwardRef,
  ChangeDetectionStrategy,
  Input,
  ChangeDetectorRef,
  OnDestroy,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';
import { CommonComponent } from '@components/common.component';
import { AuthService } from '@services/auth.service';
import { FileService } from '@services/file.srv';
import { FullscreenService } from '@services/fullscreen.service';
import { ModalService } from '@services/modal.service';
import { getBucketPath } from '@tools/BucketPaths';
import { environment } from 'environments/environment';
import { ConfirmDialogService } from 'src/app/services/confirm-dialog.service';
import { ComponentBucketField } from 'types/ComponentBucketField';
import { FileDetailDataType } from 'types/fieldsTypes';

export type ComponentDataType = string | null;

@Component({
  selector: 'app-file-field',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIcon],
  templateUrl: './file-field.html',
  styleUrls: ['./file-field.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => FileFieldComponent),
      multi: true,
    },
  ],
})
export class FileFieldComponent
  extends CommonComponent
  implements ControlValueAccessor, OnDestroy, ComponentBucketField
{
  @Input() label: string | null = '';
  @Input() config!: FileDetailDataType;
  value: ComponentDataType = null;
  disabled = false;
  temporalUrl: string | null = null;
  lastBlob: Blob | null = null;
  // Original name of the locally picked file (before it is synced)
  lastFileName: string | null = null;

  constructor(
    public override sanitizer: DomSanitizer,
    public override fullScreenSrv: FullscreenService,
    // Own services
    private fileSrv: FileService,
    public cdr: ChangeDetectorRef,
    public authSrv: AuthService,
    public confirmSrv: ConfirmDialogService,
    public modalSrv: ModalService,
  ) {
    super(sanitizer, fullScreenSrv);
  }

  /* ========= ControlValueAccessor API ========= */

  writeValue(value: ComponentDataType | null): void {
    this.value = value;
    this.cdr.detectChanges();
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
    this.cdr.detectChanges();
  }

  getFileUrl(): string | null {
    if (!this.value) {
      return null;
    }
    if (this.temporalUrl) {
      return this.temporalUrl;
    }
    return `https://storage.googleapis.com/${environment.DEFAULT_BUCKET}/${this.value}`;
  }

  getFileName(): string {
    if (this.lastFileName) {
      return this.lastFileName;
    }
    if (!this.value) {
      return '';
    }
    const rawFileName = this.value.split('?')[0];
    const parts = rawFileName.split('/');
    return decodeURIComponent(parts[parts.length - 1]);
  }

  /* ========= Component Logic ========= */

  async askForEdit(): Promise<void> {
    if (this.disabled || !this.config) return;

    const mimeTypes = this.config.mimeTypes ? this.config.mimeTypes : [];

    let blob: Blob | undefined = undefined;
    try {
      blob = await this.fileSrv.pickFile(mimeTypes);
    } catch (err: any) {
      const message = err?.message ? err.message : String(err);
      if (message != 'No file selected') {
        this.modalSrv.alert({
          title: 'Ups!',
          txt: `${message}. Allowed: ${mimeTypes.join(', ')}`,
        });
      }
      return;
    }

    if (!blob) {
      return;
    }

    if (this.config.maxSizeMB && blob.size > this.config.maxSizeMB * 1024 * 1024) {
      const sizeMB = (blob.size / (1024 * 1024)).toFixed(2);
      this.modalSrv.alert({
        title: 'Ups!',
        txt: `File too large (${sizeMB} MB). Max allowed: ${this.config.maxSizeMB} MB`,
      });
      return;
    }

    // pickFile resolves with the native File, which carries the original name
    const fileName = blob instanceof File ? blob.name : null;
    // Extension: the complete text after the last dot (null when there is no dot)
    const lastDot = fileName ? fileName.lastIndexOf('.') : -1;
    const extension = fileName && lastDot >= 0 ? fileName.substring(lastDot + 1) : '';

    // getBucketPath reuses the current path (bumping ?v=) when it matches the template,
    // which would keep the old extension. Force a new path if the extension changed.
    const currentPath = this.value ? this.value.split('?')[0] : '';
    const currentDot = currentPath.lastIndexOf('.');
    const currentExtension = currentDot >= 0 ? currentPath.substring(currentDot + 1) : '';
    const baseUrl = this.value && currentExtension == extension ? this.value : '';

    const nextPath = getBucketPath(this.config.template, baseUrl, {
      user: AuthService.userStatic,
      extension,
    });

    this.value = nextPath;
    this.assignBlobUrl(blob);
    this.lastFileName = fileName;
    this.onChange(this.value);
    this.onTouched();
    this.cdr.detectChanges();

    if (this.config.postProcess) {
      try {
        await this.config.postProcess({ blob, fileName, extension, path: nextPath });
      } catch (err: any) {
        const message = err?.message ? err.message : String(err);
        this.modalSrv.alert({ title: 'Ups!', txt: message });
      }
    }
  }

  openInNewTab() {
    const url = this.getFileUrl();
    if (!url) {
      return;
    }
    window.open(url, '_blank', 'noopener');
  }

  async download() {
    const url = this.getFileUrl();
    if (!url) {
      return;
    }
    const fileName = this.getFileName();
    let objectUrl: string | null = null;
    let href = url;
    if (!this.temporalUrl) {
      // The download attribute is ignored for cross-origin urls, so fetch it as a blob first
      try {
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        objectUrl = URL.createObjectURL(await response.blob());
        href = objectUrl;
      } catch (err) {
        // Fallback: let the browser handle it
        this.openInNewTab();
        return;
      }
    }
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = fileName;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    if (objectUrl) {
      setTimeout(() => URL.revokeObjectURL(objectUrl!), 1000);
    }
  }

  assignBlobUrl(blob: Blob) {
    this.destroyBlobUrl();
    this.lastBlob = blob;
    this.temporalUrl = URL.createObjectURL(blob);
  }

  async eraseBlob() {
    if (this.disabled) return;
    const confirm = await this.confirmSrv.confirm({
      title: 'Está seguro?',
      message: 'Al borrar no se podrá deshacer',
    });
    if (!confirm) {
      return;
    }
    this.destroyBlobUrl();
    this.lastFileName = null;

    this.value = null;
    this.onChange(this.value);
    this.onTouched();
    this.cdr.detectChanges();
  }

  destroyBlobUrl() {
    if (this.temporalUrl) {
      URL.revokeObjectURL(this.temporalUrl);
    }
    this.temporalUrl = null;
    this.lastBlob = null;
  }

  ngOnDestroy() {
    this.destroyBlobUrl();
  }

  async syncIfNeeded() {
    if (this.lastBlob && this.value) {
      const rawFileName = this.value.split('?')[0];
      await this.fileSrv.upload(rawFileName, this.lastBlob, 'bucket');
      this.destroyBlobUrl();
      this.lastFileName = null;
      this.cdr.detectChanges();
    }
  }
}
