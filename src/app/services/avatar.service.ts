import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { IndicatorService } from './indicator.service';
import {
  AvatarModel,
  AvatarStoredDataType,
  GameScenario,
  WorldAvatar,
  WorldAvatarEdit,
} from '@mytypes/WorldAvatar';
import { firstValueFrom } from 'rxjs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MatDialog } from '@angular/material/dialog';
import { WorldEditComponent } from '../avatar/dialogs/world-edit/world-edit';
import { QuestionaireEditComponent } from '../avatar/dialogs/questionaire-edit/questionaire-edit';
import { AvatarEditComponent } from '../avatar/dialogs/avatar-edit/avatar-edit';
import { getJSONUrl } from '../tools/BucketPaths';
import { FileService } from './file.srv';
import { ModeCrudComponent } from '../avatar/dialogs/mode-crud/mode-crud';
import { MediaPipePerformanceType, MediaPipePoseEnum, Point3D } from 'src/types/BodyTypes';
import { PerformanceEditComponent } from '../avatar/dialogs/performance-edit/performance-edit';
import { sortify } from 'ejfdelgado-common-ts';
import { readMyAvatar } from '../avatar/utils/AvatarUtilities';
import { CreditEditComponent } from '../avatar/dialogs/credit-edit/credit-edit';
import { CreditShowComponent } from '../avatar/dialogs/credit-show/credit-show';
import { SnapshotType } from 'src/types/ActionGameTypes';

@Injectable({
  providedIn: 'root',
})
export class AvatarService {
  constructor(
    private http: HttpClient,
    private indicatorSrv: IndicatorService,
    public dialog: MatDialog,
    private fileSrv: FileService,
  ) {}

  async editAvatar(avatar: AvatarModel): Promise<AvatarModel | null> {
    // Open modal
    const dialogRef = this.dialog.open(AvatarEditComponent, {
      //width: '350px',
      disableClose: true,
      data: JSON.parse(JSON.stringify(avatar)),
    });
    return firstValueFrom(dialogRef.afterClosed());
  }

  async editScenario(scenario: GameScenario): Promise<GameScenario | null> {
    // Open modal
    const dialogRef = this.dialog.open(QuestionaireEditComponent, {
      //width: '80vw',
      disableClose: true,
      data: JSON.parse(JSON.stringify(scenario)),
    });
    return firstValueFrom(dialogRef.afterClosed());
  }

  async editWorld(mode: WorldAvatar): Promise<WorldAvatar | null> {
    // Open modal
    const dialogRef = this.dialog.open(WorldEditComponent, {
      //width: '350px',
      disableClose: true,
      data: JSON.parse(JSON.stringify(mode)),
    });
    return firstValueFrom(dialogRef.afterClosed());
  }

  async editModes(world: WorldAvatar): Promise<WorldAvatarEdit | null> {
    // Open modal
    const dialogRef = this.dialog.open(ModeCrudComponent, {
      //width: '350px',
      disableClose: true,
      data: JSON.parse(JSON.stringify(world)),
    });
    return firstValueFrom(dialogRef.afterClosed());
  }

  async editPerformance(
    performance: MediaPipePerformanceType,
  ): Promise<MediaPipePerformanceType | null> {
    const old = sortify(performance);
    // Open modal
    const dialogRef = this.dialog.open(PerformanceEditComponent, {
      //width: '350px',
      disableClose: true,
      data: JSON.parse(JSON.stringify(performance)),
    });
    const data = await firstValueFrom<MediaPipePerformanceType>(dialogRef.afterClosed());
    if (data) {
      const actual = sortify(data);
      if (old != actual) {
        //save
        this.writePerformance(data);
        // refresh
        location.reload();
      }
    }
    return data;
  }

  async loadWorld(firestoreEntity: AvatarStoredDataType): Promise<WorldAvatar> {
    if (!firestoreEntity.jsonModel) {
      // Fetch from default
      const read = await firstValueFrom(
        this.http.get('/assets/scenarios/base.json', {
          responseType: 'json',
        }),
      );
      return read as any;
    } else {
      // fetch from bucket
      //console.log(`Reading from ${firestoreEntity.jsonModel}`);
      const read = await this.fileSrv.getJSON(getJSONUrl(firestoreEntity.jsonModel));
      return read as any;
    }
  }

  writePerformance(performance: MediaPipePerformanceType) {
    localStorage.setItem('PERSONAL_PERFORMANCE', JSON.stringify(performance));
  }

  readPerformance(): MediaPipePerformanceType {
    const defaultValue: MediaPipePerformanceType = {
      pose: MediaPipePoseEnum.lite,
      filterBackPeople: false,
    };
    const old = localStorage.getItem('PERSONAL_PERFORMANCE');
    if (!old) {
      return defaultValue;
    }
    try {
      const parsed = JSON.parse(old);
      return Object.assign({}, defaultValue, parsed);
    } catch (e) {
      return defaultValue;
    }
  }

  async readMyAvatar(useDafault: boolean): Promise<AvatarModel | null> {
    return await readMyAvatar(useDafault);
  }

  async writeMyAvatar(avatar: AvatarModel): Promise<void> {
    localStorage.setItem('MY_AVATAR', JSON.stringify(avatar));
  }

  async editCredits(scenario: GameScenario): Promise<GameScenario | null> {
    const dialogRef = this.dialog.open(CreditEditComponent, {
      disableClose: true,
      data: JSON.parse(JSON.stringify(scenario)),
    });
    return firstValueFrom(dialogRef.afterClosed());
  }

  async showCredits(scenario: GameScenario): Promise<void> {
    const dialogRef = this.dialog.open(CreditShowComponent, {
      data: JSON.parse(JSON.stringify(scenario)),
    });
    await firstValueFrom(dialogRef.afterClosed());
  }

  /**
   * Loads a glb model in memory and takes one snapshot per entry of configs.
   * Each config.front is the direction (from the model center) the camera looks from,
   * config.canvasSize the size in pixels of that snapshot, config.imageType its format
   * ('image/png', 'image/jpeg', 'image/webp') and config.compression its 0..100 quality; the fov is fitted per
   * snapshot so the whole model fills its canvas.
   * bbox is the size of the model's bounding box and corner its min (x, y, z) point, both in
   * model units; the box spans corner .. corner + bbox.
   * snapshotUrls has the same length and order as configs (null if a capture failed).
   * The caller owns the snapshot urls: release them with URL.revokeObjectURL when done.
   */
  async postProcess3DModel(
    model: Blob,
    configs: SnapshotType[],
  ): Promise<{ corner: Point3D; bbox: Point3D; snapshotUrls: Array<string | null> }> {
    const activity = this.indicatorSrv.start();
    const bbox: Point3D = {
      x: 0,
      y: 0,
      z: 0,
    };
    const corner: Point3D = {
      x: 0,
      y: 0,
      z: 0,
    };
    const snapshotUrls: Array<string | null> = [];

    // 1. Temporary url for the in-memory model
    const url = URL.createObjectURL(model);

    // 2. Three.js on a dynamic (detached) canvas; it is resized per snapshot
    const canvas = document.createElement('canvas');
    // preserveDrawingBuffer keeps the rendered frame readable for the snapshot
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    // 1 css pixel = 1 canvas pixel, so the image is exactly canvasSize
    renderer.setPixelRatio(1);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2));
    const light = new THREE.DirectionalLight(0xffffff, 2);
    scene.add(light);

    let root: THREE.Object3D | null = null;
    try {
      // 3. Load as glb
      const gltf = await new GLTFLoader().loadAsync(url);
      root = gltf.scene;
      scene.add(root);

      // 4. Bounding box of the whole model: its size and its min corner
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      bbox.x = size.x;
      bbox.y = size.y;
      bbox.z = size.z;
      // Corner with min(x), min(y), min(z); corner + bbox is the max corner
      corner.x = box.min.x;
      corner.y = box.min.y;
      corner.z = box.min.z;

      const center = box.getCenter(new THREE.Vector3());
      const radius = Math.max(box.getBoundingSphere(new THREE.Sphere()).radius, 1e-6);
      // Far enough to keep perspective distortion low; the fov does the framing
      const distance = radius * 3;
      const direction = new THREE.Vector3();
      const boxCorner = new THREE.Vector3();

      for (const config of configs) {
        const front = config.front;
        // Resize the drawing buffer (and viewport) and match the camera aspect to it.
        // Without updateProjectionMatrix (below) the image would be stretched.
        const width = Math.max(1, Math.round(config.canvasSize.x));
        const height = Math.max(1, Math.round(config.canvasSize.y));
        renderer.setSize(width, height, false);
        const aspect = width / height;
        camera.aspect = aspect;
        // 5. Look at the model from this direction and fit the fov to it
        direction.set(front.x, front.y, front.z);
        if (direction.lengthSq() == 0) {
          direction.set(0, 0, 1);
        }
        direction.normalize();
        camera.position.copy(center).addScaledVector(direction, distance);
        // Avoid a degenerate lookAt when looking straight up or down
        camera.up.set(0, 1, 0);
        if (Math.abs(direction.y) > 0.999) {
          camera.up.set(0, 0, -1);
        }
        camera.lookAt(center);
        camera.updateMatrixWorld(true);
        // Smallest vertical fov that keeps every box corner inside the canvas
        let maxTan = 0;
        for (let i = 0; i < 8; i++) {
          boxCorner.set(
            i & 1 ? box.max.x : box.min.x,
            i & 2 ? box.max.y : box.min.y,
            i & 4 ? box.max.z : box.min.z,
          );
          boxCorner.applyMatrix4(camera.matrixWorldInverse);
          // Distance is 3 * radius and every corner is within radius of the center, so depth > 0
          const depth = -boxCorner.z;
          maxTan = Math.max(
            maxTan,
            Math.abs(boxCorner.y) / depth,
            Math.abs(boxCorner.x) / (depth * aspect),
          );
        }
        const margin = 1.05;
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(maxTan * margin));
        camera.near = Math.max(distance - radius * 1.1, distance * 0.01);
        camera.far = distance + radius * 1.1;
        camera.updateProjectionMatrix();
        light.position.copy(camera.position);

        // 6. Render and keep a snapshot of the canvas in a temporary url
        const imageType = config.imageType || 'image/png';
        // JPEG has no alpha: paint an opaque white background instead of black
        if (imageType == 'image/jpeg' || imageType == 'image/jpg') {
          renderer.setClearColor(0xffffff, 1);
        } else {
          renderer.setClearColor(0x000000, 0);
        }
        renderer.render(scene, camera);
        // compression is a 0..100 quality (100 = best); toBlob expects 0..1.
        // Only lossy types (image/jpeg, image/webp) use it; png ignores it.
        const quality =
          typeof config.compression == 'number'
            ? THREE.MathUtils.clamp(config.compression / 100, 0, 1)
            : undefined;
        const snapshot = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, imageType == 'image/jpg' ? 'image/jpeg' : imageType, quality),
        );
        snapshotUrls.push(snapshot ? URL.createObjectURL(snapshot) : null);
      }
    } catch (err) {
      // The caller gets no urls on failure, so release the ones already taken
      snapshotUrls.forEach((snapshotUrl) => {
        if (snapshotUrl) {
          URL.revokeObjectURL(snapshotUrl);
        }
      });
      throw err;
    } finally {
      // 7. Release the model, the three.js context, the canvas and the temporary url
      if (root) {
        scene.remove(root);
        root.traverse((obj: any) => {
          obj.geometry?.dispose();
          const materials = Array.isArray(obj.material)
            ? obj.material
            : obj.material
              ? [obj.material]
              : [];
          for (const material of materials) {
            for (const value of Object.values(material)) {
              if (value instanceof THREE.Texture) {
                value.dispose();
              }
            }
            material.dispose();
          }
        });
      }
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.width = 0;
      canvas.height = 0;
      URL.revokeObjectURL(url);
      activity.done();
    }

    return {
      bbox,
      corner,
      snapshotUrls,
    };
  }
}
