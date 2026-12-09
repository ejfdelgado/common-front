import { Component, Inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { AsyncPipe } from '@angular/common';
import { GameScenario } from 'src/types/WorldAvatar';
import { CopyRightCredit, LICENSE_RIGHTS_SELECT_OPTIONS } from 'src/types/Credits';
import { TranslatePipe } from 'src/app/pipes/translate.pipe';
import { getBucketFilePath, getThumbnailPath } from 'src/app/tools/BucketPaths';

@Component({
  selector: 'app-credit-show',
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatIconModule, MatCardModule, TranslatePipe, AsyncPipe],
  templateUrl: './credit-show.html',
  styleUrl: './credit-show.scss',
})
export class CreditShowComponent {
  credits: CopyRightCredit[];

  constructor(
    private dialogRef: MatDialogRef<CreditShowComponent>,
    @Inject(MAT_DIALOG_DATA) public data: GameScenario,
  ) {
    this.credits = data.credits ?? [];
  }

  licenseLabel(value: string): string {
    return LICENSE_RIGHTS_SELECT_OPTIONS.find((option) => option.value == value)?.label ?? value;
  }

  imageUrl(path: string): string {
    return getBucketFilePath(path);
  }

  thumbnailUrl(path: string): string {
    return getBucketFilePath(getThumbnailPath(path));
  }

  onThumbnailError(event: Event, path: string): void {
    const img = event.target as HTMLImageElement;
    const fullUrl = this.imageUrl(path);
    // Fall back once to the full-size image; avoid looping if it also fails.
    if (img.dataset['fallback'] !== '1' && img.src !== fullUrl) {
      img.dataset['fallback'] = '1';
      img.src = fullUrl;
    }
  }

  isSafeUrl(url: string | undefined): boolean {
    return !!url && /^https?:\/\//i.test(url.trim());
  }

  close(): void {
    this.dialogRef.close();
  }
}
