import { Injectable } from "@angular/core";
import { BucketOptionsType, BucketService } from "./bucket.service";
import { HardDriveOptionsType, HardDriveService } from "./harddrive.service";
import { ApiResponse, UploadResponse } from "types/file";
import { CameraCaptureComponent } from "@components/camera-capture/camera-capture";
import { firstValueFrom, map } from 'rxjs';
import { HttpClient } from "@angular/common/http";
import { getBucketFilePath } from "@tools/BucketPaths";

export type StorageType = "bucket" | "hard_drive";

@Injectable({
    providedIn: 'root',
})
export class FileService {

    cameraPicker: CameraCaptureComponent | null = null;

    constructor(
        private bucketSrv: BucketService,
        private hardDriveSrv: HardDriveService,
        private http: HttpClient,
    ) {

    }

    setPickerComponent(cameraPicker: CameraCaptureComponent) {
        this.cameraPicker = cameraPicker;
    }

    async openCamera(): Promise<Blob | undefined> {
        return this.cameraPicker?.openCamera();
    }

    pickAudioFile(): Promise<Blob> {
        return this.pickFile(
            [
                'audio/mpeg',
                'audio/wav',
                'audio/aac',
                'audio/ogg',
                'audio/webm',
                'audio/midi',
                'audio/mp4',
                'audio/ogg',
                'audio/opus',
                'audio/mp3',
            ]
        );
    }

    pickImageFile(): Promise<Blob> {
        return this.pickFile(
            [
                'image/png',
                'image/apng',
                'image/jpeg',
                'image/jpg', // non-standard, reported by some browsers/OS
                'image/pjpeg', // progressive JPEG (legacy IE)
                'image/gif',
                'image/webp',
                'image/avif',
                'image/svg+xml',
                'image/bmp',
                'image/x-icon',
                'image/vnd.microsoft.icon',
                'image/tiff',
                'image/heic', // iOS photos
                'image/heif',
            ]
        );
    }

    // mimeTypes accepts mime types ('model/gltf-binary') and extensions ('.glb').
    // Prefer extensions for types the OS may not know: Chrome hides files whose
    // mime type it can't map, and reports their file.type as ''.
    pickFile(mimeTypes: string[]): Promise<Blob> {
        return new Promise((resolve, reject) => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = mimeTypes.join(',');
            input.multiple = false;
            input.style.display = 'none';

            const cleanup = () => {
                input.remove();
            };

            input.onchange = () => {
                const file = input.files?.[0];

                if (!file) {
                    cleanup();
                    reject(new Error('No file selected'));
                    return;
                }

                const lowerName = file.name.toLowerCase();
                const allowed =
                    mimeTypes.length == 0 ||
                    mimeTypes.some((entry) =>
                        entry.startsWith('.')
                            ? lowerName.endsWith(entry.toLowerCase())
                            : entry == file.type,
                    );
                if (!allowed) {
                    cleanup();
                    reject(new Error(`Invalid file type: ${file.type}`));
                    return;
                }

                cleanup();
                resolve(file);
            };

            input.onerror = () => {
                cleanup();
                reject(new Error('File picker error'));
            };

            document.body.appendChild(input);
            input.click();
        });
    }

    async uploadJsonFile(url: string, data: any) {
        const rawFileName = url.split("?")[0];
        const promesas: Promise<UploadResponse>[] = [];
        const jsonString = JSON.stringify(data, null, 2);
        const jsonBlob = new Blob([jsonString], { type: 'application/json' });
        promesas.push(this.upload(rawFileName, jsonBlob, "bucket"));
        await Promise.all(promesas);
    }

    upload(
        path: string | null,
        blob: Blob,
        type: StorageType = "bucket",
        options?: BucketOptionsType | HardDriveOptionsType,
    ): Promise<UploadResponse> {
        if (!path) {
            throw new Error("No url image");
        }
        // Remove always after the ?
        path = path.replace(/\?.*$/, '');
        if (type == "bucket") {
            return this.bucketSrv.upload(path, blob, options);
        } else if (type == "hard_drive") {
            return this.hardDriveSrv.upload(path, blob, options);
        } else {
            throw new Error("Incorrect option");
        }
    }

    delete(
        path: string,
        type: StorageType = "bucket",
        options?: any,
    ): Promise<ApiResponse> {
        if (type == "bucket") {
            return this.bucketSrv.delete(path, options);
        } else if (type == "hard_drive") {
            return this.hardDriveSrv.delete(path, options);
        } else {
            throw new Error("Incorrect option");
        }
    }

    open(
        path: string,
        type: StorageType = "bucket",
        options?: any,
    ): Promise<ApiResponse> {
        if (type == "bucket") {
            return this.bucketSrv.open(path, options);
        } else if (type == "hard_drive") {
            return this.hardDriveSrv.open(path, options);
        } else {
            throw new Error("Incorrect option");
        }
    }

    async resizeImageBlob(
        inputBlob: Blob,
        maxWidth: number,
        maxHeight: number,
        outputType: string = inputBlob.type,
        quality: number = 0.92
    ): Promise<Blob> {

        // Decode image
        const imageBitmap = await createImageBitmap(inputBlob);

        const { width, height } = imageBitmap;

        // Calculate scale ratio (never upscale)
        const scale = Math.min(
            maxWidth / width,
            maxHeight / height,
            1
        );

        const targetWidth = Math.round(width * scale);
        const targetHeight = Math.round(height * scale);

        // Draw on canvas
        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
            throw new Error('Canvas 2D context not available');
        }

        ctx.drawImage(imageBitmap, 0, 0, targetWidth, targetHeight);

        // Convert canvas back to Blob
        return new Promise<Blob>((resolve, reject) => {
            canvas.toBlob(
                blob => {
                    if (blob) resolve(blob);
                    else reject(new Error('Canvas toBlob failed'));
                },
                outputType,
                quality
            );
        });
    }

    async squareImageCover(
        imageBlob: Blob,
        size: number,
        outputType: string = 'image/jpeg',
        quality: number = 0.92
    ): Promise<Blob> {
        return new Promise((resolve, reject) => {
            const img = new Image();
            const url = URL.createObjectURL(imageBlob);

            img.onload = () => {
                URL.revokeObjectURL(url);

                const canvas = document.createElement('canvas');
                canvas.width = size;
                canvas.height = size;

                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    reject(new Error('Canvas not supported'));
                    return;
                }

                const imgWidth = img.width;
                const imgHeight = img.height;

                // Scale to cover
                const scale = Math.max(size / imgWidth, size / imgHeight);
                const scaledWidth = imgWidth * scale;
                const scaledHeight = imgHeight * scale;

                // Center crop
                const dx = (size - scaledWidth) / 2;
                const dy = (size - scaledHeight) / 2;

                ctx.drawImage(
                    img,
                    dx,
                    dy,
                    scaledWidth,
                    scaledHeight
                );

                canvas.toBlob(
                    (blob) => {
                        if (!blob) {
                            reject(new Error('Failed to create blob'));
                            return;
                        }
                        resolve(blob);
                    },
                    outputType,
                    quality
                );
            };

            img.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error('Invalid image blob'));
            };

            img.src = url;
        });
    }

    getText(url: string): Promise<any> {
        return firstValueFrom(this.http.get(url, { responseType: 'text' }));
    }

    getJSON(url: string): Promise<any> {
        return firstValueFrom(this.http.get(url, { responseType: 'text' }).pipe(
            map(res => {
                return JSON.parse(res);
            })
        ));
    }

    getRaw(url: string): Promise<any> {
        return firstValueFrom(this.http.get(url, { responseType: 'arraybuffer' }));
    }

    getBinary(path: string) {
        return firstValueFrom(this.http.get(getBucketFilePath(path), { responseType: 'arraybuffer' }));
    }

}