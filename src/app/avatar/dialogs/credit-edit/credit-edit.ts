import { ChangeDetectorRef, Component, Inject, OnDestroy, QueryList, ViewChildren } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatCardModule } from '@angular/material/card';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AsyncPipe } from '@angular/common';
import { Subscription } from 'rxjs';
import { GameScenario } from 'src/types/WorldAvatar';
import { CopyRightCredit, LICENSE_RIGHTS_SELECT_OPTIONS } from 'src/types/Credits';
import { ConfirmDialogService } from 'src/app/services/confirm-dialog.service';
import { TranslatePipe } from 'src/app/pipes/translate.pipe';
import { ImageFileComponent } from 'src/app/components/fields/image-field/image-field';
import { ImageGalleryConfigDataType } from 'src/types/fieldsTypes';

@Component({
  selector: 'app-credit-edit',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatCardModule,
    MatInputModule,
    MatIconModule,
    MatSelectModule,
    MatTooltipModule,
    TranslatePipe,
    AsyncPipe,
    ImageFileComponent,
  ],
  templateUrl: './credit-edit.html',
  styleUrl: './credit-edit.scss',
})
export class CreditEditComponent implements OnDestroy {
  readonly licenseOptions = LICENSE_RIGHTS_SELECT_OPTIONS;
  private keydownSub: Subscription;
  generalForm: FormGroup;
  @ViewChildren(ImageFileComponent) images!: QueryList<ImageFileComponent>;
  imageConfig: ImageGalleryConfigDataType = {
    template: 'body_game/${user.uid}/${date.year}-${date.month}-${date.day}/credit/${random}.jpg',
    thumbnailMaxSizePixels: 512,
    maxSizePixels: 2048,
    withThumbnail: true,
  };

  constructor(
    private fb: FormBuilder,
    private dialogRef: MatDialogRef<CreditEditComponent>,
    @Inject(MAT_DIALOG_DATA) public data: GameScenario,
    public confirmSrv: ConfirmDialogService,
    private cdr: ChangeDetectorRef,
  ) {
    this.generalForm = this.fb.group({
      credits: this.fb.array((data.credits ?? []).map((credit) => this.buildCreditGroup(credit))),
    });
    this.keydownSub = this.dialogRef.keydownEvents().subscribe((event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.cancel();
      }
    });
  }

  private buildCreditGroup(credit?: Partial<CopyRightCredit>): FormGroup {
    return this.fb.group({
      title: [credit?.title ?? '', Validators.required],
      author: [credit?.author ?? '', Validators.required],
      sourceUrl: [credit?.sourceUrl ?? ''],
      imageUrl: [credit?.imageUrl ?? null],
      licenseRights: [credit?.licenseRights ?? 'CC0', Validators.required],
    });
  }

  get credits(): FormArray {
    return this.generalForm.get('credits') as FormArray;
  }

  addCredit() {
    this.credits.push(this.buildCreditGroup());
    this.cdr.detectChanges();
  }

  async removeCredit(index: number): Promise<void> {
    const confirm = await this.confirmSrv.confirm({
      title: 'confirm.sure',
      message: 'confirm.erase_cant_undo',
      langFolder: 'general',
    });
    if (!confirm) {
      return;
    }
    this.credits.removeAt(index);
    this.cdr.detectChanges();
  }

  moveCreditDown(index: number) {
    this.moveCredit(index, index + 1);
  }

  moveCreditUp(index: number) {
    this.moveCredit(index, index - 1);
  }

  private moveCredit(from: number, to: number) {
    if (to < 0 || to >= this.credits.length) {
      return;
    }
    const control = this.credits.at(from);
    this.credits.removeAt(from);
    this.credits.insert(to, control);
    this.cdr.detectChanges();
  }

  async syncIfNeeded() {
    for (const image of this.images.toArray()) {
      await image.syncIfNeeded();
    }
  }

  async save(): Promise<void> {
    if (this.generalForm.invalid) {
      this.generalForm.markAllAsTouched();
      return;
    }
    await this.syncIfNeeded();
    const credits: CopyRightCredit[] = this.credits.controls.map((group) => {
      const credit: CopyRightCredit = {
        title: (group.get('title')?.value ?? '').trim(),
        author: (group.get('author')?.value ?? '').trim(),
        sourceUrl: (group.get('sourceUrl')?.value ?? '').trim(),
        licenseRights: group.get('licenseRights')?.value,
      };
      const imageUrl = group.get('imageUrl')?.value;
      if (imageUrl) {
        credit.imageUrl = imageUrl;
      }
      return credit;
    });
    this.data.credits = credits;
    this.dialogRef.close(this.data);
  }

  cancel(): void {
    this.dialogRef.close(null);
  }

  ngOnDestroy() {
    this.keydownSub.unsubscribe();
  }
}
