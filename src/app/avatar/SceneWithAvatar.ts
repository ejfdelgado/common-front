import {
  AVATAR_NAME,
  AvatarLocationState,
  BodyData,
  BodyKeyPointData,
  BoneBackupType,
  FrontComputationType,
  GenericSizeType,
  ItemModelRef,
  LR_MODE,
  ScenePoseEventType,
  StoredAvatarState,
} from '@mytypes/BodyTypes';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CCDIKSolver, CCDIKHelper } from 'three/examples/jsm/animation/CCDIKSolver.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import * as THREE from 'three';
import {
  computeBodyPointAverage,
  getAvatarSkinnedMesh,
  replaceAvatarSkin,
  arrayToMatrix,
  mirrorPose,
  getHigherAvatarScoredPose,
  computeComparableBody,
  AvatarScore,
  readMyAvatar,
} from '@avatar/utils/AvatarUtilities';
import { AvatarBoneEnum, BodyPoseKey, DEFAULT_BOTTOM_VALUES } from '@mytypes/BodyParts';
import { RecognizedCommand } from '@services/voicerecognition.service';
import { ControlProxy } from './workers/ControlProxy';
import {
  AvatarByParts,
  AvatarModel,
  BUCKET_ROOT,
  CameraState,
  GameMode,
  GameScenario,
  ObjectAsset,
} from '@mytypes/WorldAvatar';
import { waitFor } from '../tools/AsyncUtils';
import { Wait } from '../services/indicator.service';
import {
  ABCDSet,
  AVATAR_PARTS,
  MESH_OPTIONS,
  MESH_OPTIONS_DEFAULT,
} from 'src/types/WorldAvatarLibrary';

export const BUCKET_PATH = BUCKET_ROOT + 'avatar_assets/';
export const ROOT_PATH = '/assets/models/';
const USE_WORKER = false;
// Max pointer movement (px) between down and up to count as a click and not as an orbit drag
const EDIT_PICK_MAX_MOVE_PX = 5;

export interface EditPickType {
  // The mesh actually hit by the ray
  object: THREE.Object3D;
  // Its ancestor that is a direct child of the scene (for loaded meshes, named with the mesh instance id)
  root: THREE.Object3D;
  // Hit point in world coordinates
  point: THREE.Vector3;
  distance: number;
}

export abstract class SceneWithAvatar extends THREE.Scene {
  bounds: DOMRect;
  camera: THREE.PerspectiveCamera | null = null;
  renderer: THREE.WebGLRenderer | null = null;
  orbitals: OrbitControls | null = null;
  bonesBackup: { [key: string]: BoneBackupType[] } = {};
  tPoseBackup: { [key: string]: BoneBackupType[] } = {};
  fbxLoader = new FBXLoader();
  gltfLoader = new GLTFLoader();
  restoreBackupOnNextComputation: boolean = false;
  ikSolver: CCDIKSolver | null = null;
  BONE_MAP_ORIGINAL_ROTATION: Map<string, THREE.Euler> = new Map();
  computingIK: boolean = false;
  originalPelvisRotation: THREE.Euler | null = null;

  editInteraction: boolean = false;
  // Last object picked with a click while editInteraction is true (null when the click hit nothing)
  lastEditPick: EditPickType | null = null;
  private editPickRaycaster = new THREE.Raycaster();
  private editPickDown: { x: number; y: number; pointerId: number } | null = null;
  private editPickElement: HTMLElement | null = null;

  avatarState: AvatarLocationState = {
    positionX: 0,
    positionY: 0,
    positionZ: 0,
    rotationY: 0,
  };
  avatarStateSmoot: AvatarLocationState = {
    positionX: 0,
    positionY: 0,
    positionZ: 0,
    rotationY: 0,
  };

  constructor(bounds: DOMRect) {
    super();
    this.bounds = bounds;
  }

  abstract startActivityIndicator(): Wait;

  makeBoneBackup(model: THREE.Object3D<THREE.Object3DEventMap>) {
    this.makeBoneBackupInternal(model, this.bonesBackup);
  }

  makeTPoseBoneBackup(model: THREE.Object3D<THREE.Object3DEventMap>) {
    this.makeBoneBackupInternal(model, this.tPoseBackup);
  }

  useEditInteraction(val: boolean) {
    this.editInteraction = val;
    if (val) {
      this.attachEditPickListeners();
    } else {
      this.detachEditPickListeners();
    }
  }

  // Set by the container that owns the scene, to be told about every edit pick
  editPickListener: ((pick: EditPickType | null) => void) | null = null;

  /**
   * Called after every click while editInteraction is true, with the first object hit
   * by the ray from the camera, or null when nothing was hit.
   */
  protected onEditPick(pick: EditPickType | null): void {
    this.editPickListener?.(pick);
  }

  private attachEditPickListeners() {
    const element = this.renderer?.domElement;
    if (!element || this.editPickElement === element) {
      return;
    }
    this.detachEditPickListeners();
    element.addEventListener('pointerdown', this.onEditPointerDown);
    element.addEventListener('pointerup', this.onEditPointerUp);
    this.editPickElement = element;
  }

  private detachEditPickListeners() {
    if (!this.editPickElement) {
      return;
    }
    this.editPickElement.removeEventListener('pointerdown', this.onEditPointerDown);
    this.editPickElement.removeEventListener('pointerup', this.onEditPointerUp);
    this.editPickElement = null;
    this.editPickDown = null;
  }

  // True while another edit interaction owns the mouse (e.g. placing a mesh instance)
  protected isEditPickBlocked(): boolean {
    return false;
  }

  // Arrow functions keep `this` and the same reference for removeEventListener
  private onEditPointerDown = (event: PointerEvent) => {
    // Only the main button (left mouse, touch, pen)
    if (event.button !== 0 || this.isEditPickBlocked()) {
      this.editPickDown = null;
      return;
    }
    this.editPickDown = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  };

  private onEditPointerUp = (event: PointerEvent) => {
    const down = this.editPickDown;
    this.editPickDown = null;
    if (!this.editInteraction || !down || down.pointerId !== event.pointerId) {
      return;
    }
    // A drag is an orbit movement, not a click
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > EDIT_PICK_MAX_MOVE_PX) {
      return;
    }
    const pick = this.pickFromScreen(event.clientX, event.clientY);
    this.lastEditPick = pick;
    this.onEditPick(pick);
  };

  /**
   * Casts a ray from the camera through the given screen point (client coordinates)
   * and returns the first visible mesh hit, or null.
   */
  pickFromScreen(clientX: number, clientY: number): EditPickType | null {
    const camera = this.camera;
    const element = this.renderer?.domElement;
    if (!camera || !element) {
      return null;
    }
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return null;
    }
    // Normalized device coordinates: -1..1, y up
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.editPickRaycaster.setFromCamera(ndc, camera);
    const hits = this.editPickRaycaster.intersectObjects(this.children, true);
    for (const hit of hits) {
      if (!this.isEditPickable(hit.object)) {
        continue;
      }
      return {
        object: hit.object,
        root: this.getSceneRoot(hit.object),
        point: hit.point.clone(),
        distance: hit.distance,
      };
    }
    return null;
  }

  // Meshes only, visible (the raycaster ignores `visible`), and not part of a gizmo
  private isEditPickable(object: THREE.Object3D): boolean {
    if (!(object as THREE.Mesh).isMesh) {
      return false;
    }
    let current: THREE.Object3D | null = object;
    while (current && current !== this) {
      if (!current.visible) {
        return false;
      }
      // TransformControls helpers (gizmo and plane) are added to the scene
      if (current.type.startsWith('TransformControls') || current.userData['ignoreEditPick']) {
        return false;
      }
      current = current.parent;
    }
    return true;
  }

  private getSceneRoot(object: THREE.Object3D): THREE.Object3D {
    let current = object;
    while (current.parent && current.parent !== this) {
      current = current.parent;
    }
    return current;
  }

  makeBoneBackupInternal(
    model: THREE.Object3D<THREE.Object3DEventMap>,
    destiny: {
      [key: string]: BoneBackupType[];
    },
  ) {
    const name = model.name;
    destiny[name] = [];
    const makeBackupBone = (boneName: string) => {
      const bone = model.getObjectByName(boneName);
      if (bone) {
        destiny[name].push({
          boneName,
          position: bone.position.clone(),
          rotation: bone.rotation.clone(),
        });
      }
    };
    model.traverse((child: any) => {
      if (child.isBone || child.type === 'Bone') {
        makeBackupBone(child.name);
      }
    });
  }

  restoreTBoneBackup(name: string) {
    this.restoreBoneBackupInternal(name, this.tPoseBackup);
  }

  restoreBoneBackup(name: string) {
    this.restoreBoneBackupInternal(name, this.bonesBackup);
  }

  restoreBoneBackupInternal(
    name: string,
    origin: {
      [key: string]: BoneBackupType[];
    },
  ) {
    const model = this.getObjectByName(name);
    if (model) {
      origin[name].forEach((bk) => {
        const bone = model.getObjectByName(bk.boneName);
        if (bone) {
          bone.position.x = bk.position.x;
          bone.position.y = bk.position.y;
          bone.position.z = bk.position.z;
          bone.rotation.x = bk.rotation.x;
          bone.rotation.y = bk.rotation.y;
          bone.rotation.z = bk.rotation.z;
        }
      });
    }
  }

  /**
   * Loaded templates by url. A template is never added to the scene nor
   * changed: every load hands out a clone of it (see cloneCachedModel).
   */
  cacheModelLoader: { [key: string]: Promise<THREE.Object3D> } = {};
  /**
   * Geometries and textures owned by the cached templates. Clones share them,
   * so disposeObject3D must never release them (only clearModelCache does).
   */
  private cachedResources = new WeakSet<object>();

  async loadWithCache(loader: any, url: string): Promise<any> {
    if (!(url in this.cacheModelLoader)) {
      const promise = new Promise<THREE.Object3D>((resolve, reject) => {
        loader.load(
          url,
          async (response: any) => {
            let object = null;
            if (loader == this.gltfLoader) {
              //console.log(response.scene.children[0]);
              /*
                            const group = new THREE.Object3D(); // or new THREE.Group();
                            response.scene.children.forEach((obj: any) => group.add(obj));
                            object = group;
                            */
              object = response.scene.children[0];
              // Detach the template from the gltf scene that holds it
              object.removeFromParent();
            } else {
              object = response;
            }
            this.registerCachedResources(object);
            resolve(object);
          },
          (xhr: any) => {
            //console.log((xhr.loaded / xhr.total) * 100 + '% loaded');
          },
          (error: any) => {
            // Forget the failure so the next load tries again
            delete this.cacheModelLoader[url];
            reject(error);
          },
        );
      });
      this.cacheModelLoader[url] = promise;
    }
    const template = await this.cacheModelLoader[url];
    return this.cloneCachedModel(template);
  }

  private registerCachedResources(template: THREE.Object3D) {
    template.traverse((child: any) => {
      if (child.geometry) {
        this.cachedResources.add(child.geometry);
      }
      const materials: THREE.Material[] = Array.isArray(child.material)
        ? child.material
        : child.material
          ? [child.material]
          : [];
      for (const material of materials) {
        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture) {
            this.cachedResources.add(value);
          }
        }
      }
    });
  }

  /**
   * Independent copy of a cached template:
   * - SkeletonUtils.clone gives every skinned mesh its own bones and skeleton
   * - materials are cloned, because callers change them in place
   *   (transparency, skin replacement...)
   * - geometries and textures stay shared with the template
   */
  private cloneCachedModel(template: THREE.Object3D): THREE.Object3D {
    const clone = SkeletonUtils.clone(template);
    clone.traverse((child: any) => {
      if (Array.isArray(child.material)) {
        child.material = child.material.map((material: THREE.Material) => material.clone());
      } else if (child.material) {
        child.material = child.material.clone();
      }
    });
    return clone;
  }

  /**
   * Release every cached template and its shared geometries and textures.
   * Only call it when no clone of them is in use anymore.
   */
  clearModelCache() {
    const urls = Object.keys(this.cacheModelLoader);
    const pending = urls.map((url) => this.cacheModelLoader[url]);
    this.cacheModelLoader = {};
    pending.forEach((promise) =>
      promise
        .then((template) => {
          const resources: any[] = [];
          template.traverse((child: any) => {
            if (child.geometry) {
              resources.push(child.geometry);
            }
            if (child.skeleton) {
              resources.push(child.skeleton);
            }
            const materials: THREE.Material[] = Array.isArray(child.material)
              ? child.material
              : child.material
                ? [child.material]
                : [];
            for (const material of materials) {
              for (const value of Object.values(material)) {
                if (value instanceof THREE.Texture) {
                  resources.push(value);
                }
              }
              resources.push(material);
            }
          });
          new Set(resources).forEach((resource) => {
            this.cachedResources.delete(resource);
            resource.dispose();
          });
        })
        .catch(() => {}),
    );
  }

  /**
   * Release the GPU resources (geometries, materials, textures, skeletons)
   * of an object that was already removed from the scene. The object must
   * not be reused after this call. Geometries and textures shared with the
   * model cache are kept: other clones still use them.
   * @param root
   */
  disposeObject3D(root: THREE.Object3D) {
    const disposed = new Set<any>();
    const disposeOnce = (resource: any) => {
      if (resource && !disposed.has(resource) && !this.cachedResources.has(resource)) {
        disposed.add(resource);
        resource.dispose();
      }
    };
    root.traverse((child: any) => {
      disposeOnce(child.geometry);
      disposeOnce(child.skeleton);
      const materials: THREE.Material[] = Array.isArray(child.material)
        ? child.material
        : child.material
          ? [child.material]
          : [];
      for (const material of materials) {
        for (const value of Object.values(material)) {
          // Never release the scene's shared sky / environment
          if (
            value instanceof THREE.Texture &&
            value !== this.environment &&
            value !== this.background
          ) {
            disposeOnce(value);
          }
        }
        disposeOnce(material);
      }
    });
  }

  /**
   *
   * @param item Model definition
   * @param autoAdd Auto add the model and remove previous matching name if exists
   * @returns
   */
  async addModel(
    item: ItemModelRef,
    autoAdd: boolean = true,
  ): Promise<THREE.Object3D<THREE.Object3DEventMap>> {
    const promise = new Promise<THREE.Object3D<THREE.Object3DEventMap>>(async (resolve, reject) => {
      const url = item.url;
      const partes = /([^.]+)$/.exec(item.url.replaceAll(/\?.*/gi, '').toLocaleLowerCase());
      // gets extension
      if (partes != null) {
        const MAPEO_LOADERS: { [key: string]: any } = {
          fbx: this.fbxLoader,
          glb: this.gltfLoader,
          gltf: this.gltfLoader,
        };
        const loader: any = MAPEO_LOADERS[partes[1]];
        if (loader) {
          const object = await this.loadWithCache(loader, url);
          object.name = item.name;
          if (object != null) {
            if (autoAdd) {
              //inspectAvatarObject(object);
              // An empty name would match any unnamed object of the scene
              const old = item.name ? this.getObjectByName(item.name) : undefined;
              // Only release what was really detached from the scene: getObjectByName
              // also finds nested nodes, which this.remove() does not detach
              if (old && old !== object && old.parent === this) {
                this.remove(old);
                this.disposeObject3D(old);
              }
              this.add(object);
            }
          }
          resolve(object);
        } else {
          const message = `No loader for ${item.url}`;
          console.error(message);
          reject(message);
        }
      }
    });

    const activity = this.startActivityIndicator();
    promise.finally(() => {
      activity.done();
    });

    return promise;
  }

  configureIK(
    model: THREE.Object3D<THREE.Object3DEventMap>,
    skinnedMesh: THREE.SkinnedMesh,
    showHelper: boolean,
    camera: THREE.PerspectiveCamera,
    renderer: THREE.WebGLRenderer,
    orbitals: OrbitControls,
  ): void {
    // https://threejs.org/docs/#examples/en/animations/CCDIKSolver
    const bonesIdMap: { [key: string]: number } = {};
    // Map the bones
    const originalBones = skinnedMesh.skeleton.bones;
    if (originalBones) {
      for (let i = 0; i < originalBones.length; i++) {
        const oneBone = originalBones[i];
        bonesIdMap[oneBone.name] = i;
      }
    }
    //console.log(JSON.stringify(bonesIdMap, null, 4));

    const createControlFor = (boneName: string) => {
      const targetMaterial = new THREE.MeshBasicMaterial({ color: 0xff0000 });
      const target = new THREE.Mesh(new THREE.SphereGeometry(0.05), targetMaterial);
      const boneTarget = model.getObjectByName(boneName);
      if (boneTarget) {
        target.position.copy(boneTarget.position);
        if (camera && renderer) {
          const transformControls = new TransformControls(camera, renderer.domElement);
          transformControls.attach(target);
          transformControls.setMode('translate');
          transformControls.showX = true;
          transformControls.showY = true;
          transformControls.showZ = true;
          this.add(transformControls.getHelper());
          transformControls.addEventListener('dragging-changed', (event) => {
            if (orbitals) {
              orbitals.enabled = !event.value;
              if (orbitals.enabled) {
                boneTarget.position.copy(target.position);
                if (this.ikSolver) {
                  this.ikSolver.update();
                }
              }
            }
          });
        }
        this.add(target);
      } else {
        console.log(`No bone target for "${boneName}"`);
      }
    };

    //createControlFor("target_kneeR");
    //createControlFor("target_footR");
    //createControlFor("target_kneeL");
    //createControlFor("target_footL");
    //createControlFor("target_chest");
    //createControlFor("target_head");
    //createControlFor("target_elbowR");
    //createControlFor("target_elbowL");
    //createControlFor("target_armR");
    //createControlFor("target_armL");
    //createControlFor("target_handR");
    //createControlFor("target_handL");

    this.makeBoneBackup(model);
    this.makeTPoseBoneBackup(model);

    const iteration = 10;

    const ikModel: any[] = [
      {
        target: bonesIdMap[AvatarBoneEnum.target_chest],
        effector: bonesIdMap[AvatarBoneEnum.head],
        links: [
          { index: bonesIdMap[AvatarBoneEnum.trunk] },
          //{ index: bonesIdMap[AvatarBoneEnum.pelvis], },
        ],
        iteration: iteration,
      },
      {
        target: bonesIdMap[AvatarBoneEnum.target_head],
        effector: bonesIdMap[AvatarBoneEnum.head2],
        links: [
          { index: bonesIdMap[AvatarBoneEnum.head] },
          { index: bonesIdMap[AvatarBoneEnum.trunk] },
          //{index: bonesIdMap[AvatarBoneEnum.pelvis],},
        ],
        iteration: iteration,
      },
      {
        target: bonesIdMap[AvatarBoneEnum.target_knee_r],
        effector: bonesIdMap[AvatarBoneEnum.knee_r],
        links: [
          {
            index: bonesIdMap[AvatarBoneEnum.hip_r],
          },
        ],
        iteration: iteration,
      },
      {
        target: bonesIdMap[AvatarBoneEnum.target_foot_r],
        effector: bonesIdMap[AvatarBoneEnum.foot_r],
        links: [
          {
            index: bonesIdMap[AvatarBoneEnum.knee_r],
            rotationMin: new THREE.Vector3(0, 0, THREE.MathUtils.degToRad(-90 - 45)),
            rotationMax: new THREE.Vector3(0, 0, 0),
          },
          {
            index: bonesIdMap[AvatarBoneEnum.hip_r],
          },
        ],
        iteration: iteration,
      },
      {
        target: bonesIdMap[AvatarBoneEnum.target_knee_l],
        effector: bonesIdMap[AvatarBoneEnum.knee_l],
        links: [
          {
            index: bonesIdMap[AvatarBoneEnum.hip_l],
          },
        ],
        iteration: iteration,
      },
      {
        target: bonesIdMap[AvatarBoneEnum.target_foot_l],
        effector: bonesIdMap[AvatarBoneEnum.foot_l],
        links: [
          {
            index: bonesIdMap[AvatarBoneEnum.knee_l],
            rotationMin: new THREE.Vector3(0, 0, 0),
            rotationMax: new THREE.Vector3(0, 0, THREE.MathUtils.degToRad(90 + 45)),
          },
          {
            index: bonesIdMap[AvatarBoneEnum.hip_l],
          },
        ],
        iteration: iteration,
      },
      //
      {
        target: bonesIdMap[AvatarBoneEnum.target_shoulder_r],
        effector: bonesIdMap[AvatarBoneEnum.shoulder_r],
        links: [
          {
            index: bonesIdMap[AvatarBoneEnum.chest_r],
            rotationMin: new THREE.Vector3(-Math.PI, -Math.PI, -Math.PI),
            rotationMax: new THREE.Vector3(Math.PI, Math.PI, Math.PI),
          },
        ],
        iteration: iteration,
      },
      {
        target: bonesIdMap[AvatarBoneEnum.target_shoulder_l],
        effector: bonesIdMap[AvatarBoneEnum.shoulder_l],
        links: [
          {
            index: bonesIdMap[AvatarBoneEnum.chest_l],
            rotationMin: new THREE.Vector3(-Math.PI, -Math.PI, -Math.PI),
            rotationMax: new THREE.Vector3(Math.PI, Math.PI, Math.PI),
          },
        ],
        iteration: iteration,
      },
      //
      {
        target: bonesIdMap[AvatarBoneEnum.target_elbow_r],
        effector: bonesIdMap[AvatarBoneEnum.elbow_r],
        links: [
          {
            index: bonesIdMap[AvatarBoneEnum.shoulder_r],
          },
        ],
        iteration: iteration,
      },
      {
        target: bonesIdMap[AvatarBoneEnum.target_elbow_l],
        effector: bonesIdMap[AvatarBoneEnum.elbow_l],
        links: [
          {
            index: bonesIdMap[AvatarBoneEnum.shoulder_l],
          },
        ],
        iteration: iteration,
      },
      //
      {
        target: bonesIdMap[AvatarBoneEnum.target_hand_r],
        effector: bonesIdMap[AvatarBoneEnum.hand_r],
        links: [
          {
            index: bonesIdMap[AvatarBoneEnum.elbow_r],
            rotationMin: new THREE.Vector3(0, 0, THREE.MathUtils.degToRad(-150)),
            rotationMax: new THREE.Vector3(0, 0, 0),
          },
          {
            index: bonesIdMap[AvatarBoneEnum.shoulder_r],
          },
        ],
        iteration: iteration,
      },
      {
        target: bonesIdMap[AvatarBoneEnum.target_hand_l],
        effector: bonesIdMap[AvatarBoneEnum.hand_l],
        links: [
          {
            index: bonesIdMap[AvatarBoneEnum.elbow_l],
            rotationMin: new THREE.Vector3(0, 0, THREE.MathUtils.degToRad(-150)),
            rotationMax: new THREE.Vector3(0, 0, 0),
          },
          {
            index: bonesIdMap[AvatarBoneEnum.shoulder_l],
          },
        ],
        iteration: iteration,
      },
    ];

    const iks: any[] = ikModel;
    this.ikSolver = new CCDIKSolver(skinnedMesh, iks);
    if (showHelper) {
      const helper2: CCDIKHelper = this.ikSolver.createHelper();
      helper2.name = 'CCDIKHelper';
      const oldHelper2 = this.getObjectByName('CCDIKHelper');
      if (oldHelper2) {
        this.remove(oldHelper2);
      }
      this.add(helper2);
    }
  }

  setRotationBoneAnglesDegrees(
    model: THREE.Object3D<THREE.Object3DEventMap>,
    boneName: string,
    x: number,
    y: number,
    z: number,
  ) {
    const bone = model.getObjectByName(boneName);
    if (bone && ((bone as any).isBone || bone.type === 'Bone')) {
      if (!this.BONE_MAP_ORIGINAL_ROTATION.has(boneName)) {
        this.BONE_MAP_ORIGINAL_ROTATION.set(boneName, bone.rotation.clone());
      }
      const originalRotation = this.BONE_MAP_ORIGINAL_ROTATION.get(boneName);
      if (originalRotation) {
        console.log(`Original rotation for ${boneName}:`);
        console.log(
          THREE.MathUtils.radToDeg(originalRotation.x),
          THREE.MathUtils.radToDeg(originalRotation.y),
          THREE.MathUtils.radToDeg(originalRotation.z),
        );
        bone.rotation.set(
          originalRotation.x + THREE.MathUtils.degToRad(x),
          originalRotation.y + THREE.MathUtils.degToRad(y),
          originalRotation.z + THREE.MathUtils.degToRad(z),
        );
      }
    } else {
      console.warn(`Bone ${boneName} not found.`);
    }
  }

  async computeIKLevel2(
    poses: BodyData[],
    videoSize: GenericSizeType,
    mirror: boolean,
    workerProxy: ControlProxy,
  ): Promise<null | false | ScenePoseEventType> {
    const response = await this.computeIKInternal(poses, videoSize, mirror, workerProxy);
    return response;
  }

  /**
   * @param poses
   * @returns null - System is bussy, false - imposible to track, ok
   */
  async computeIKInternal(
    poses: BodyData[],
    videoSize: GenericSizeType,
    mirror: boolean,
    workerProxy: ControlProxy,
  ): Promise<null | false | ScenePoseEventType> {
    if (this.computingIK) {
      return null;
    }
    if (poses.length == 0) {
      return false;
    }
    this.computingIK = true;
    try {
      const model = this.getObjectByName(AVATAR_NAME);
      let pose: BodyData | null = null;
      let score: AvatarScore = {
        all: -1,
        top: -1,
      };
      if (USE_WORKER) {
        // with worker
        const higherResponse = await workerProxy.getHigherAvatarScoredPose();
        pose = higherResponse.pose;
        score = higherResponse.score;
      } else {
        // in main thread
        const higherResponse = getHigherAvatarScoredPose(poses, videoSize);
        pose = higherResponse.pose;
        score = higherResponse.score;
      }
      if (!model || !pose) {
        this.computingIK = false;
        return false;
      }
      if (score.all < 0 && score.top < 0) {
        // Person does not fit the camera
        throw new Error(`${score}`);
      }
      const SCORE_THRESHOLD = 90;
      if (score.all < SCORE_THRESHOLD && score.top < SCORE_THRESHOLD) {
        // this.restoreBoneBackup(AVATAR_NAME);
        // Not all body in view or not trusty
        this.computingIK = false;
        return false;
      } else {
        // Good score, but it was asked to restore
        // Then use from T pose...
        if (this.restoreBackupOnNextComputation) {
          this.restoreTBoneBackup(AVATAR_NAME);
          this.restoreBackupOnNextComputation = false;
        }
      }
      let type = 'all';
      if (score.all < SCORE_THRESHOLD) {
        type = 'top';
      }

      if (type == 'top') {
        // rewrite the default botton parts
        for (let i = 0; i < DEFAULT_BOTTOM_VALUES.length; i++) {
          const reference = DEFAULT_BOTTOM_VALUES[i];
          const target = pose.keypoints3D.find((destiny) => {
            return destiny.name == reference.name;
          });
          if (target) {
            target.x = reference.x;
            target.y = reference.y;
            target.z = reference.z;
          }
        }
      }

      // Intercept for mirroring if necesarry
      if (mirror) {
        mirrorPose(pose);
      }

      let keypoints3DMap: {
        [key: string]: BodyKeyPointData;
      } = {};
      let frontData: FrontComputationType | null = null;

      if (USE_WORKER) {
        const comparable1 = await workerProxy.computeComparableBody(pose, mirror);
        keypoints3DMap = comparable1.keypoints3DMap;
        frontData = comparable1.frontData;
        // overwrite pose, as log it was fixed
        pose = comparable1.pose;
      } else {
        const comparable1 = computeComparableBody(pose, mirror);
        keypoints3DMap = comparable1.keypoints3DMap;
        frontData = comparable1.frontData;
      }

      const pelvisBone = model.getObjectByName(AvatarBoneEnum.pelvis);
      if (pelvisBone) {
        if (this.originalPelvisRotation == null) {
          this.originalPelvisRotation = pelvisBone.rotation.clone();
        }
        const delta = -1 * (frontData.angle + Math.PI / 2);
        pelvisBone.rotation.y = this.originalPelvisRotation.y + delta;
      }

      // avg(left_shoulder, right_shoulder) => target_chest
      pose.keypoints3D.push(
        computeBodyPointAverage(BodyPoseKey.target_chest, [
          keypoints3DMap[BodyPoseKey.right_shoulder],
          keypoints3DMap[BodyPoseKey.left_shoulder],
        ]),
      );
      // avg(left_ear, right_ear) => target_head
      pose.keypoints3D.push(
        computeBodyPointAverage(BodyPoseKey.target_head, [
          keypoints3DMap[BodyPoseKey.right_ear],
          keypoints3DMap[BodyPoseKey.left_ear],
        ]),
      );

      pose.keypoints3D.forEach((el) => {
        keypoints3DMap[el.name] = el;
      });

      let MAPPING_TARGETS: {
        source: BodyPoseKey;
        target: AvatarBoneEnum;
      }[] = [];

      MAPPING_TARGETS = [
        { source: BodyPoseKey.left_knee, target: AvatarBoneEnum.target_knee_l },
        { source: BodyPoseKey.left_heel, target: AvatarBoneEnum.target_foot_l },
        { source: BodyPoseKey.right_knee, target: AvatarBoneEnum.target_knee_r },
        { source: BodyPoseKey.right_heel, target: AvatarBoneEnum.target_foot_r },
        //
        { source: BodyPoseKey.right_shoulder, target: AvatarBoneEnum.target_shoulder_r },
        { source: BodyPoseKey.right_elbow, target: AvatarBoneEnum.target_elbow_r },
        { source: BodyPoseKey.right_wrist, target: AvatarBoneEnum.target_hand_r },
        { source: BodyPoseKey.left_shoulder, target: AvatarBoneEnum.target_shoulder_l },
        { source: BodyPoseKey.left_elbow, target: AvatarBoneEnum.target_elbow_l },
        { source: BodyPoseKey.left_wrist, target: AvatarBoneEnum.target_hand_l },
        //
        { source: BodyPoseKey.target_chest, target: AvatarBoneEnum.target_chest },
        { source: BodyPoseKey.target_head, target: AvatarBoneEnum.target_head },
      ];

      for (let i = 0; i < MAPPING_TARGETS.length; i++) {
        const { source, target } = MAPPING_TARGETS[i];
        const targetBone = model.getObjectByName(target);
        const sourceData = keypoints3DMap[source];
        if (!sourceData || !targetBone) {
          continue;
        }

        targetBone.position.x = sourceData.x;
        targetBone.position.y = sourceData.y;
        targetBone.position.z = sourceData.z;
      }
      if (this.ikSolver) {
        this.ikSolver.update();

        const skinnedMesh = getAvatarSkinnedMesh(model);
        if (skinnedMesh) {
          skinnedMesh.updateMatrixWorld(true);
        }
        this.makeBoneBackup(model);
      } else {
        console.log('No ikSolver!');
      }

      return {
        pose,
        keypoints3DMap,
        frontData,
      };
    } catch (err) {
      try {
        this.restoreBoneBackup(AVATAR_NAME);
      } catch (err) {}
      throw err;
    } finally {
      this.computingIK = false;
    }
  }

  async addAvatar(
    url: string,
    camera: THREE.PerspectiveCamera,
    renderer: THREE.WebGLRenderer,
    orbitals: OrbitControls,
    name?: string,
  ): Promise<THREE.Object3D<THREE.Object3DEventMap>> {
    return new Promise<THREE.Object3D<THREE.Object3DEventMap>>((resolve, reject) => {
      const computedName = typeof name == 'string' ? name : AVATAR_NAME;
      this.addModel({ name: computedName, url: url }, true)
        .then(async (object) => {
          if (computedName == AVATAR_NAME) {
            const skinnedMesh = getAvatarSkinnedMesh(object);
            if (skinnedMesh && camera && renderer && orbitals) {
              this.configureIK(object, skinnedMesh, false, camera, renderer, orbitals);
              if (this.ikSolver) {
                this.ikSolver.update();
              }
            }
          }
          resolve(object);
        })
        .catch((err) => {
          reject(err);
        });
    });
  }

  async addAvatarByParts(
    parts: AvatarByParts,
    camera: THREE.PerspectiveCamera,
    renderer: THREE.WebGLRenderer,
    orbitals: OrbitControls,
    name?: string,
  ): Promise<THREE.Object3D<THREE.Object3DEventMap>> {
    return new Promise<THREE.Object3D<THREE.Object3DEventMap>>(async (resolve, reject) => {
      try {
        const promises: Promise<THREE.Object3D<THREE.Object3DEventMap>>[] = [];
        promises.push(
          this.addModel(
            { name: '', url: SceneWithAvatar.completeBucketPath(parts.headMeshPath) },
            false,
          ),
        );
        promises.push(
          this.addModel(
            { name: '', url: SceneWithAvatar.completeBucketPath(parts.trunkMeshPath) },
            false,
          ),
        );
        promises.push(
          this.addModel(
            { name: '', url: SceneWithAvatar.completeBucketPath(parts.legsMeshPath) },
            false,
          ),
        );
        promises.push(
          this.addModel(
            { name: '', url: SceneWithAvatar.completeBucketPath(parts.footMeshPath) },
            false,
          ),
        );

        const all = await Promise.all(promises);

        const object = this.mergeAvatarParts(all);
        object.name = typeof name == 'string' ? name : AVATAR_NAME;
        // An empty name would match any unnamed object of the scene
        const old = object.name ? this.getObjectByName(object.name) : undefined;
        // Only release what was really detached from the scene: getObjectByName
        // also finds nested nodes, which this.remove() does not detach
        if (old && old !== object && old.parent === this) {
          this.remove(old);
          this.disposeObject3D(old);
        }
        this.add(object);

        if (object.name == AVATAR_NAME) {
          const skinnedMesh = getAvatarSkinnedMesh(object);
          if (skinnedMesh && camera && renderer && orbitals) {
            this.configureIK(object, skinnedMesh, false, camera, renderer, orbitals);
            if (this.ikSolver) {
              this.ikSolver.update();
            }
          }
        }
        resolve(object);
      } catch (err) {
        reject(err);
      }
    });
  }

  /**
   * Merges avatar parts that share the same skeleton into a single object.
   * The first part is used as the base: its armature (bones) is kept, and the
   * meshes of the other parts are moved into it and re-bound to the base bones
   * (matched by name), so a single set of bones drives every part.
   */
  mergeAvatarParts(
    parts: THREE.Object3D<THREE.Object3DEventMap>[],
  ): THREE.Object3D<THREE.Object3DEventMap> {
    if (parts.length == 0) {
      throw new Error('No avatar parts to merge');
    }
    const base = parts[0];

    const baseBones: { [name: string]: THREE.Bone } = {};
    base.traverse((child: any) => {
      if (child.isBone) {
        baseBones[child.name] = child;
      }
    });

    // Part skeletons replaced by ones on the base bones; freed after the merge
    const replacedSkeletons = new Set<THREE.Skeleton>();

    for (let i = 1; i < parts.length; i++) {
      const part = parts[i];
      // Collect first: re-parenting while traversing would skip nodes
      const meshes: THREE.Mesh[] = [];
      part.traverse((child: any) => {
        if (child.isMesh) {
          meshes.push(child);
        }
      });

      for (const mesh of meshes) {
        const parentName = mesh.parent && mesh.parent !== part ? mesh.parent.name : null;
        const newParent = (parentName && base.getObjectByName(parentName)) || base;
        // add() keeps the local transform; both armatures are identical
        newParent.add(mesh);

        if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
          const skinned = mesh as THREE.SkinnedMesh;
          const partSkeleton = skinned.skeleton;
          // Same order as the part's own skeleton, so skinIndex and boneInverses stay valid
          const remappedBones = partSkeleton.bones.map((bone) => {
            const baseBone = baseBones[bone.name];
            if (!baseBone) {
              throw new Error(`Bone "${bone.name}" of part ${i} not found in base skeleton`);
            }
            return baseBone;
          });
          const skeleton = new THREE.Skeleton(remappedBones, partSkeleton.boneInverses);
          skinned.bind(skeleton, skinned.bindMatrix);
          replacedSkeletons.add(partSkeleton);
        }
      }

      // What is left of the part (its own armature and empty nodes) is no longer
      // used: its meshes now live under the base, so they are not visited here
      this.disposeObject3D(part);
    }

    // Skeleton.dispose() only frees the bone texture: boneInverses stay valid
    // for the new skeletons that reuse them
    replacedSkeletons.forEach((skeleton) => skeleton.dispose());

    return base;
  }

  replaceAvatarSkin(url: string) {
    const avatar = this.getObjectByName(AVATAR_NAME);
    if (!avatar) {
      return;
    }
    replaceAvatarSkin(avatar, url);
  }

  executeCommand(command: RecognizedCommand) {
    //
  }

  applyAvatarStateByName(name: string, state: StoredAvatarState, lr?: number[]) {
    const model3d = this.getObjectByName(name);
    if (model3d) {
      this.applyAvatarState(model3d, state, lr);
    }
  }

  applyAvatarState(
    avatar: THREE.Object3D<THREE.Object3DEventMap>,
    state: StoredAvatarState,
    lr?: number[],
    lrMode: LR_MODE = '+',
  ) {
    for (let i = 0; i < state.bones.length; i++) {
      const { n, v } = state.bones[i];
      const boneTarget = avatar.getObjectByName(n);
      if (boneTarget) {
        boneTarget.position.set(v[0], v[1], v[2]);
        boneTarget.rotation.set(v[3], v[4], v[5]);
      }
    }

    let positionX = state.lr[0];
    let positionZ = state.lr[1];
    let rotationY = state.lr[2];

    if (lr && lr.length == 3) {
      if (lrMode == '+') {
        positionX += lr[0];
        positionZ += lr[1];
        rotationY += lr[2];
      } else if (lrMode == '=') {
        positionX = lr[0];
        positionZ = lr[1];
        rotationY = lr[2];
      }
    }
    this.applyLR(avatar, positionX, positionZ, rotationY, state);
  }

  applyLR(
    avatar: THREE.Object3D<THREE.Object3DEventMap>,
    positionX: number,
    positionZ: number,
    rotationY: number,
    state?: StoredAvatarState,
    positionY2?: number,
  ) {
    avatar.matrixAutoUpdate = false;
    const result = new THREE.Matrix4().identity();
    const matrixTransforms: THREE.Matrix4[] = [];
    const rotationMatrix = new THREE.Matrix4().makeRotationY(rotationY);

    const positionY = this.getFirstHitFromTopToDown(positionX, positionZ);

    const translationMatrix = new THREE.Matrix4().makeTranslation(
      positionX,
      (positionY === null ? 0 : positionY) + (positionY2 ? positionY2 : 0),
      positionZ,
    );

    // Location
    matrixTransforms.push(translationMatrix);
    // Rotation
    matrixTransforms.push(rotationMatrix);
    // Local displacement
    if (state) {
      const matrix = arrayToMatrix(state.matrix);
      matrixTransforms.push(matrix);
    }

    for (const m of matrixTransforms) {
      result.multiply(m);
    }
    avatar.matrix.copy(result);
  }

  getFirstHitFromTopToDown(x: number, z: number): number | null {
    return 0;
  }

  addObjectAsset(objectAsset: ObjectAsset) {
    return new Promise((resolve, reject) => {
      const autoAdd = false;
      this.addModel(
        {
          name: objectAsset.name,
          url: objectAsset.meshUrl,
        },
        autoAdd,
      )
        .then(async (obj) => {
          const aCube = obj.clone(true);
          aCube.name = objectAsset.name;

          aCube.traverse((child: any) => {
            if (child.isMesh && child.material) {
              child.material = child.material.clone();
              //child.material.transparent = true;
              //child.material.opacity = 0;//0 invisible, 1 visible
              child.material.side = THREE.FrontSide;
            }
          });

          if (objectAsset.diffuseUrl) {
            await replaceAvatarSkin(aCube, objectAsset.diffuseUrl, 0);
          }
          const old = this.getObjectByName(objectAsset.name);
          if (old) {
            this.remove(old);
          }
          this.add(aCube);
          resolve(obj);
        })
        .catch((err) => {
          reject(err);
        });
    });
  }

  async initializeControlls(mode: GameMode, scenario: GameScenario) {
    if (scenario.stepsConfig?.abcdType) {
      const type = scenario.stepsConfig.abcdType;
      const setFound = ABCDSet.set.find((set) => {
        return set.name == type;
      });
      if (setFound) {
        const objects = setFound.objects;
        for (let i = 0; i < objects.length; i++) {
          const obj = objects[i];
          await this.addObjectAsset(obj);
        }
      }
    }
  }

  async waitForAvatar() {
    // 200 seconds, is like, wait for ever
    await waitFor(() => {
      return this.getObjectByName(AVATAR_NAME) != undefined;
    }, 200000);
  }

  forceAvatarState(state: AvatarLocationState, mirror: boolean) {
    const avatar = this.getObjectByName(AVATAR_NAME);
    if (!avatar) {
      console.log('forceAvatarState: No avatar!');
      return;
    }
    avatar.matrixAutoUpdate = false;
    const translationMatrix = new THREE.Matrix4().makeTranslation(
      state.positionX,
      state.positionY,
      state.positionZ,
    );
    const rotationMatrix = new THREE.Matrix4().makeRotationY(
      state.rotationY + (mirror ? Math.PI : 0),
    );
    const result = new THREE.Matrix4().multiplyMatrices(translationMatrix, rotationMatrix);
    avatar.matrix.copy(result);
    Object.assign(this.avatarState, state);
    Object.assign(this.avatarStateSmoot, state);
  }

  forceCameraState(state: CameraState) {
    const camera = this.camera;
    const orbitals = this.orbitals;
    if (!camera || !orbitals) {
      return;
    }
    const cameraPosition = new THREE.Vector3(state.position.x, state.position.y, state.position.z);
    const cameraLookAt = new THREE.Vector3(state.lookAt.x, state.lookAt.y, state.lookAt.z);
    orbitals.enabled = false;
    camera.position.copy(cameraPosition);

    // In degrees
    camera.fov = state.fov;

    camera.lookAt(cameraLookAt);
    orbitals.target.set(cameraLookAt.x, cameraLookAt.y, cameraLookAt.z);
    orbitals.enabled = true;
  }

  static completeBucketPath(mesh: string) {
    let bucketPath = BUCKET_PATH + 'avatar_meshes/' + mesh;
    if (mesh.indexOf('/') >= 0) {
      // When it is stored by the user, the bucket location is different
      bucketPath = BUCKET_ROOT + mesh;
    }
    return bucketPath;
  }

  async initializeAvatar(mode: GameMode) {
    const loading = this.startActivityIndicator();
    try {
      if (!this.camera || !this.renderer || !this.orbitals) {
        return;
      }

      // 1. Global default
      let defaultAvatar: AvatarModel = {
        type: 'ONE',
        meshPath: MESH_OPTIONS[MESH_OPTIONS_DEFAULT].value,
      };

      // 2. Game default
      if (mode.avatar) {
        if (mode.avatar.type) {
          defaultAvatar = mode.avatar;
        }
      }

      // 3. User default
      const userAvatar = await readMyAvatar(false);
      if (userAvatar && userAvatar.type) {
        defaultAvatar = userAvatar;
      }

      if (defaultAvatar.type == 'ONE') {
        const bucketPath = SceneWithAvatar.completeBucketPath(
          defaultAvatar.meshPath
            ? defaultAvatar.meshPath
            : MESH_OPTIONS[MESH_OPTIONS_DEFAULT].value,
        );
        await this.addAvatar(bucketPath, this.camera, this.renderer, this.orbitals);
      } else if (defaultAvatar.type == 'PARTS') {
        if (!defaultAvatar.parts) {
          throw new Error('Malformed avatar parts');
        }
        await this.addAvatarByParts(defaultAvatar.parts, this.camera, this.renderer, this.orbitals);
      }
    } catch (err) {
      console.log(err);
    } finally {
      loading.done();
    }
  }

  setOrbitalsEnabled(val: boolean) {
    if (!this.orbitals) {
      return;
    }
    this.orbitals.enabled = false;
    this.orbitals.enableRotate = false;
    this.orbitals.enableZoom = false;
    this.orbitals.enablePan = false;
  }
}
