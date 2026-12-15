import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer';
import { BUCKET_PATH, SceneWithAvatar } from './SceneWithAvatar';
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { CameraByPassShader } from './shaders/CameraByPass';
import {
  AnimatedElements,
  AnimationSpecType,
  AVATAR_COLLISION_HEIGHT,
  AVATAR_COLLISION_RADIUS,
  AVATAR_STEP_HEIGHT,
  AvatarLocationState,
  MAX_FRAMES_PER_FILE,
  Point3D,
  StoredAvatarAnimation,
} from '@mytypes/BodyTypes';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import * as THREE from 'three';
import { HttpClient } from '@angular/common/http';
import {
  CharacterSpec,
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
  resolveMeshUrl,
} from '@mytypes/WorldAvatar';
import { loadAnimationFromBucket, loadNextChunkIfNeeded } from './utils/AnimationUtiles';
import { EventEmitter } from '@angular/core';
import { MESH_OPTIONS, MESH_OPTIONS_DEFAULT } from 'src/types/WorldAvatarLibrary';

const CLOSENESS_DISTANCE = 30;
const REFRESH_AVATAR_DISTANCE = 0.1*CLOSENESS_DISTANCE;
// Paint mode: max pointer movement (px) between down and up to count as a click
const PAINT_MAX_MOVE_PX = 5;

/**
 * A mesh instance with collide = true, ready to test the avatar against it.
 * Its model box, in the instance frame (rotated with the instance, already scaled):
 * x in [x0, x1], z in [z0, z1]. The world box (min / max) is the cheap first test.
 */
interface AvatarCollider {
  instanceId: string;
  min: Point3D;
  max: Point3D;
  location: Point3D;
  cos: number;
  sin: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

interface TerrainTriangle {
  a: THREE.Vector3;
  b: THREE.Vector3;
  c: THREE.Vector3;
}

interface TerrainGrid {
  minX: number;
  minZ: number;
  cellSize: number;
  cols: number;
  rows: number;
  cells: Map<number, TerrainTriangle[]>;
}

export abstract class SceneWithComposer extends SceneWithAvatar {
  previousTime = performance.now();
  previousLoadedMeshes: THREE.Object3D<THREE.Object3DEventMap>[] = [];
  composer: EffectComposer | null = null;
  outlinePass: OutlinePass | null = null;
  terrainMeshes: THREE.Object3D<THREE.Object3DEventMap>[] = [];
  private terrainGrid: TerrainGrid | null = null;
  // Debounces indexTerrain while a terrain instance is being previewed
  private previewTerrainTimeout: ReturnType<typeof setTimeout> | null = null;

  // Location used by the last filterMeshesCloseToLocation, and the scenario it filtered
  private lastFilterLocation: Point3D | null = null;
  private lastRefreshScenario: GameScenario | null = null;
  // Mesh instances with collide = true among the close ones, see resolveAvatarCollisions
  private avatarColliders: AvatarCollider[] = [];
  // Refreshes queued or running: while any, the per-frame check does not queue another one
  private refreshPending = 0;

  // Edit mode only: replaces avatarState when choosing which meshes are close enough to load.
  // The avatar itself does not move
  fakeAvatarLocation: AvatarLocationState | null = null;

  // Paint mode: every click adds an instance of meshId where the mouse ray hits the terrain
  // Set by the container that owns the scene, to be told about every paint click
  meshPaintListener: ((event: MeshPaintEvent) => void) | null = null;
  private meshPaint: {
    meshId: string;
    element: HTMLElement;
    // Pointer pressed, to tell a click from a drag (null when no button is down)
    down: { x: number; y: number; pointerId: number } | null;
    orbitalsEnabled: boolean;
    cursor: string;
  } | null = null;

  // Location editing: the mesh instance is placed where the mouse ray hits the terrain
  // Set by the container that owns the scene, to be told about every location change
  locationEditListener: ((event: MeshInstanceLocationEditEvent) => void) | null = null;
  private locationEditing: {
    instance: GameMeshInstance;
    original: Point3D;
    // Last valid point (null until the first one)
    last: Point3D | null;
    element: HTMLElement;
    // Pointer being dragged (null until the button is pressed)
    pointerId: number | null;
    // Latest move not processed yet: moves are processed once per animation frame
    pendingMove: { x: number; y: number } | null;
    frame: number | null;
    orbitalsEnabled: boolean;
    cursor: string;
    // Restored by Escape, like the location
    originalRotation: number;
    originalScale: number;
    // Wheel movement not turned into whole ticks yet (in notches)
    wheelRemainder: number;
  } | null = null;
  private locationRaycaster = new THREE.Raycaster();
  // Infinite terrain at height 0, used when the ray hits no terrain
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  // Last queued refreshLoadedMeshes, so refreshes run one after the other
  private refreshQueue: Promise<void> = Promise.resolve();
  characterList: CharacterSpec[] = [];
  // Animations
  startingAnimationTime: number = 0;
  pausedTime: number = 0;
  animating: boolean = false;
  animatedElements: AnimatedElements[] = [];

  constructor(
    bounds: DOMRect,
    public http: HttpClient,
  ) {
    super(bounds);
  }

  abstract initialize(): void;

  animationPlay() {
    if (this.startingAnimationTime == 0) {
      this.startingAnimationTime = Date.now();
    } else {
      const now = Date.now();
      this.startingAnimationTime = now - this.pausedTime;
    }
    this.animating = true;
  }

  animationPause() {
    const now = Date.now();
    this.pausedTime = now - this.startingAnimationTime;
    this.animating = false;
  }

  animationStop() {
    this.startingAnimationTime = 0;
    this.pausedTime = 0;
    this.animating = false;
  }

  async applyMode(mode: GameMode) {
    await this.initializeAvatar(mode);
  }

  async applyScenario(mode: GameMode, scenario: GameScenario) {
    await this.initializeControlls(mode, scenario);
  }

  animate() {
    if (this.animating) {
      this.animationHeartBeat();
    }
    this.refreshLoadedMeshesIfMoved();
  }

  /**
   * Called every frame: loads / unloads the close meshes again, but only once the avatar (or the
   * fake location in edit mode) is more than REFRESH_AVATAR_DISTANCE away from where the last
   * filter ran, and never while a refresh is still running.
   */
  private refreshLoadedMeshesIfMoved(): void {
    const filterLocation = this.lastFilterLocation;
    const scenario = this.lastRefreshScenario;
    if (!filterLocation || !scenario || this.refreshPending > 0) {
      return;
    }
    const location = this.fakeAvatarLocation ?? this.avatarState;
    const dx = location.positionX - filterLocation.x;
    const dy = location.positionY - filterLocation.y;
    const dz = location.positionZ - filterLocation.z;
    if (dx * dx + dy * dy + dz * dz <= REFRESH_AVATAR_DISTANCE * REFRESH_AVATAR_DISTANCE) {
      return;
    }
    this.refreshLoadedMeshes(scenario).catch((err) => {
      console.error(err);
    });
  }

  setupEffects(innerWidth: number, innerHeight: number) {
    if (!this.camera || !this.renderer) {
      return;
    }
    this.composer = new EffectComposer(this.renderer);

    const renderPass = new RenderPass(this, this.camera);
    this.composer.addPass(renderPass);

    // To create the halo arount some objects
    this.outlinePass = new OutlinePass(
      new THREE.Vector2(innerWidth, innerHeight),
      this,
      this.camera,
    );
    this.configureHalo(this.outlinePass);
    this.composer.addPass(this.outlinePass);
    //
    const smaaPass = new SMAAPass();
    this.composer.addPass(smaaPass);
  }

  configureHalo(outlinePass: OutlinePass) {
    outlinePass.edgeStrength = 3.0;
    outlinePass.edgeGlow = 2.0;
    outlinePass.edgeThickness = 1.0;
    outlinePass.visibleEdgeColor.set('#00ffff'); // halo color
    outlinePass.hiddenEdgeColor.set('#000000');
  }

  // the resize event is fired here
  setBounds(bounds: DOMRect, devicePixelRatio: number) {
    this.bounds = bounds;
    if (this.camera == null || this.renderer == null || this.composer == null) {
      return;
    }
    const pixelRatio = devicePixelRatio;

    this.camera.aspect = this.bounds.width / this.bounds.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.bounds.width, this.bounds.height);
    this.composer.setSize(this.bounds.width, this.bounds.height);
    this.renderer.setPixelRatio(pixelRatio);
    this.composer.setPixelRatio(pixelRatio);

    if (this.outlinePass) {
      this.outlinePass.setSize(this.bounds.width, this.bounds.height);
    }
  }

  animationHeartBeat() {
    const now = Date.now();
    const sceneTime = now - this.startingAnimationTime;
    for (let i = 0; i < this.animatedElements.length; i++) {
      const { avatar, state, loop, startingTime, events, currentState } = this.animatedElements[i];
      const { a, lr, lrMode, nextSufix } = state;
      // Busco el frame de acuerdo al tiempo (búsqueda binaria, a está ordenado por t)
      const frameId = this.findPoseAt(a, sceneTime - startingTime, loop);
      if (frameId >= 0) {
        if (!loop) {
          if (frameId == a.length - 1) {
            // latest frame
            if (currentState == 'STARTED') {
              this.animatedElements[i].currentState = 'STOPED';
              events.emit({
                name: 'STOPED',
              });
            }
          }
        }
        this.applyAvatarState(avatar, a[frameId], lr, lrMode);
        if (typeof nextSufix == 'number') {
          // There are animations missed on memory
          const totalFrames = a.length;
          const framesBeforeLimit = totalFrames - frameId;
          if (framesBeforeLimit < MAX_FRAMES_PER_FILE / 2) {
            // Carga la siguiente animación, no espera...
            loadNextChunkIfNeeded(state, this.http);
          }
        }
      }
    }
  }

  /**
   * Binary search over poses sorted ascending by t for the pose that is
   * current at requestedTime: the last pose with t <= localTime. Pose j is
   * shown from its t until the next pose's t, so the pose at t=0 is shown
   * first. Before the first pose's t, the first pose is returned.
   *
   * The animation lasts until the last pose's t plus one more frame (the gap
   * between the last two poses), so the last pose keeps a full slot.
   *
   * Without loop, -1 is returned once that duration is over.
   *
   * With loop, requestedTime wraps by that duration, so the cycle restarts at
   * the first pose.
   *
   * With a single pose, or all poses at t=0, there is no duration to measure,
   * so index 0 is always returned.
   *
   * Returns -1 if poses is empty, or (without loop) after the animation ends.
   */
  private findPoseAt(poses: Array<{ t: number }>, requestedTime: number, loop: boolean): number {
    if (poses.length === 0) {
      return -1;
    }
    if (poses.length === 1) {
      return 0;
    }
    const lastT = poses[poses.length - 1].t;
    const lastFrameDuration = lastT - poses[poses.length - 2].t;
    const duration = lastT + lastFrameDuration;
    if (duration <= 0) {
      return 0; // all poses at t=0
    }
    let localTime = requestedTime;
    if (loop) {
      localTime = requestedTime % duration;
    } else if (localTime >= duration) {
      return -1; // the last pose's slot is over
    }
    let lo = 0;
    let hi = poses.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (poses[mid].t > localTime) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    // lo is the first pose with t > localTime, so lo - 1 is the current pose.
    // lo === 0 means localTime is before the first pose: show the first one.
    return Math.max(lo - 1, 0);
  }

  async loadCharacter(detail: CharacterSpec, forceReload: boolean = false) {
    let model3d = this.getObjectByName(detail.name);
    if (!model3d || forceReload) {
      const defaultAvatar = detail.mesh;
      if (defaultAvatar && this.camera && this.renderer && this.orbitals) {
        if (defaultAvatar.type == 'ONE') {
          const bucketPath = SceneWithAvatar.completeBucketPath(
            defaultAvatar.meshPath
              ? defaultAvatar.meshPath
              : MESH_OPTIONS[MESH_OPTIONS_DEFAULT].value,
          );
          await this.addAvatar(bucketPath, this.camera, this.renderer, this.orbitals, detail.name);
        } else if (defaultAvatar.type == 'PARTS') {
          if (!defaultAvatar.parts) {
            throw new Error('Malformed avatar parts');
          }
          await this.addAvatarByParts(
            defaultAvatar.parts,
            this.camera,
            this.renderer,
            this.orbitals,
            detail.name,
          );
        }
      }
    }
    this.characterList.push(detail);
    // TODO, preload animations?
    return model3d;
  }

  removeAllCharacters() {
    this.characterList.forEach((detail) => {
      const model = detail.name ? this.getObjectByName(detail.name) : undefined;
      // Only release what was really detached from the scene: getObjectByName
      // also finds nested nodes, which this.remove() does not detach
      if (model && model.parent === this) {
        this.remove(model);
        this.disposeObject3D(model);
      }
    });
    this.characterList = [];
  }

  clearAnimations() {
    this.animatedElements = [];
  }

  // applyAnimationToCharacter("friend", {"animations/animation.bin", true, [2, 2, Math.PI]});
  async applyAnimationToCharacter(
    characterName: string,
    spec: AnimationSpecType,
  ): Promise<{
    animation: StoredAvatarAnimation | null;
    handler: AnimatedElements | null;
  } | null> {
    const avatar = this.getObjectByName(characterName);
    if (!avatar) {
      return null;
    }
    const old = this.animatedElements.find((a) => a.avatar == avatar);
    let anim: StoredAvatarAnimation | null = null;
    if (spec.animationUrl) {
      anim = await loadAnimationFromBucket(spec.animationUrl, this.http, true);
    } else if (spec.animationBin) {
      anim = spec.animationBin;
    } else {
      return null;
    }

    if (spec.lr && spec.lr.length == 3) {
      anim.lr = spec.lr;
    }
    let returned: AnimatedElements | null = null;
    if (old) {
      old.startingTime = spec.startingTimeMillis;
      old.state = anim;
      old.events.emit({ name: 'STARTED' });
      old.currentState = 'STARTED';
      returned = old;
    } else {
      const created: AnimatedElements = {
        avatar: avatar,
        loop: spec.loop,
        startingTime: spec.startingTimeMillis,
        state: anim,
        events: new EventEmitter(),
        currentState: 'STARTED',
      };
      created.events.emit({ name: 'STARTED' });
      this.animatedElements.push(created);
      returned = created;
    }
    return { animation: anim, handler: returned };
  }

  highlightOn(obj: THREE.Object3D<THREE.Object3DEventMap>) {
    if (!this.outlinePass) {
      return;
    }
    const index = this.outlinePass.selectedObjects.indexOf(obj);
    if (index < 0) {
      this.outlinePass.selectedObjects.push(obj);
    }
  }

  highlightOff(obj: THREE.Object3D<THREE.Object3DEventMap>) {
    if (!this.outlinePass) {
      return;
    }
    const index = this.outlinePass.selectedObjects.indexOf(obj);
    if (index >= 0) {
      this.outlinePass.selectedObjects.splice(index, 1);
    }
  }

  indexTerrain() {
    this.terrainGrid = null;
    // Terrain roots may be groups: collect every mesh inside them
    const meshes: THREE.Mesh[] = [];
    for (const root of this.terrainMeshes) {
      root.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          meshes.push(child as THREE.Mesh);
        }
      });
    }
    if (meshes.length === 0) return;

    const triangles: TerrainTriangle[] = [];
    let minX = Infinity,
      maxX = -Infinity;
    let minZ = Infinity,
      maxZ = -Infinity;

    for (const mesh of meshes) {
      mesh.updateWorldMatrix(true, false);
      const matrix = mesh.matrixWorld;
      const geo = mesh.geometry;
      const posAttr = geo.attributes['position'] as THREE.BufferAttribute;

      const getVertex = (i: number): THREE.Vector3 => {
        return new THREE.Vector3().fromBufferAttribute(posAttr, i).applyMatrix4(matrix);
      };

      const addTriangle = (ia: number, ib: number, ic: number) => {
        const a = getVertex(ia),
          b = getVertex(ib),
          c = getVertex(ic);
        triangles.push({ a, b, c });
        for (const v of [a, b, c]) {
          if (v.x < minX) minX = v.x;
          if (v.x > maxX) maxX = v.x;
          if (v.z < minZ) minZ = v.z;
          if (v.z > maxZ) maxZ = v.z;
        }
      };

      if (geo.index) {
        const idx = geo.index;
        for (let i = 0; i < idx.count; i += 3) {
          addTriangle(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
        }
      } else {
        for (let i = 0; i < posAttr.count; i += 3) {
          addTriangle(i, i + 1, i + 2);
        }
      }
    }

    if (triangles.length === 0) return;

    const extent = Math.max(maxX - minX, maxZ - minZ);
    const cellSize = Math.max(1, Math.ceil(extent / 50));
    const cols = Math.ceil((maxX - minX) / cellSize) + 1;
    const rows = Math.ceil((maxZ - minZ) / cellSize) + 1;
    const cells = new Map<number, TerrainTriangle[]>();

    for (const tri of triangles) {
      const txMin = Math.min(tri.a.x, tri.b.x, tri.c.x);
      const txMax = Math.max(tri.a.x, tri.b.x, tri.c.x);
      const tzMin = Math.min(tri.a.z, tri.b.z, tri.c.z);
      const tzMax = Math.max(tri.a.z, tri.b.z, tri.c.z);

      const colMin = Math.max(0, Math.floor((txMin - minX) / cellSize));
      const colMax = Math.min(cols - 1, Math.floor((txMax - minX) / cellSize));
      const rowMin = Math.max(0, Math.floor((tzMin - minZ) / cellSize));
      const rowMax = Math.min(rows - 1, Math.floor((tzMax - minZ) / cellSize));

      for (let r = rowMin; r <= rowMax; r++) {
        for (let c = colMin; c <= colMax; c++) {
          const k = r * cols + c;
          if (!cells.has(k)) cells.set(k, []);
          cells.get(k)!.push(tri);
        }
      }
    }

    this.terrainGrid = { minX, minZ, cellSize, cols, rows, cells };
  }

  override getFirstHitFromTopToDown(x: number, z: number): number | null {
    if (!this.terrainGrid) {
      // Fallback to brute-force if index has not been built yet
      const raycaster = new THREE.Raycaster();
      raycaster.set(new THREE.Vector3(x, 100000, z), new THREE.Vector3(0, -1, 0));
      let highestY: number | null = null;
      for (const mesh of this.terrainMeshes) {
        for (const hit of raycaster.intersectObject(mesh, false)) {
          if (highestY === null || hit.point.y > highestY) highestY = hit.point.y;
        }
      }
      return highestY;
    }

    const { minX, minZ, cellSize, cols, rows, cells } = this.terrainGrid;
    const col = Math.floor((x - minX) / cellSize);
    const row = Math.floor((z - minZ) / cellSize);

    if (col < 0 || col >= cols || row < 0 || row >= rows) return null;

    const candidates = cells.get(row * cols + col);
    if (!candidates) return null;

    const ray = new THREE.Ray(new THREE.Vector3(x, 100000, z), new THREE.Vector3(0, -1, 0));
    const target = new THREE.Vector3();
    let highestY: number | null = null;

    for (const tri of candidates) {
      if (ray.intersectTriangle(tri.a, tri.b, tri.c, false, target) !== null) {
        if (highestY === null || target.y > highestY) highestY = target.y;
      }
    }

    return highestY;
  }

  setHDRSky(url: string) {
    return new Promise<void>((resolve, reject) => {
      new HDRLoader().load(
        url,
        (texture) => {
          texture.mapping = THREE.EquirectangularReflectionMapping;
          if (this.renderer) {
            const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
            const envMap = pmremGenerator.fromEquirectangular(texture).texture;
            this.environment = envMap;
            this.background = envMap;
            this.environmentIntensity = 0.3;
          }
          resolve();
        },
        (err) => {
          //reject(err);
        },
      );
    });
  }

  makeObjectTransparentToCamera(
    scenario: THREE.Object3D<THREE.Object3DEventMap>,
    camera: THREE.PerspectiveCamera,
    d1: number,
    d2: number,
    d3: number,
    d4: number,
  ) {
    const shader = CameraByPassShader(camera, d1, d2, d3, d4);
    scenario.traverse((child: any) => {
      if (child.isMesh && child.material) {
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach((material: any) => {
          material.transparent = true;
          material.side = THREE.FrontSide;
          material.onBeforeCompile = shader;
        });
      }
    });
  }

  getAllMeshInstances(scene: GameScenario): GameMeshInstance[] {
    let list: GameMeshInstance[] = [];
    if (scene.meshes instanceof Array) {
      list = scene.meshes
        .filter((el) => el.isTerrain)
        .map((el) => {
          const instance = {
            id: `mesh_${el.id}`,
            meshId: el.id,
            collide: false,
            pickable: false,
            ref: el,
          } as GameMeshInstance;
          // Terrain is placed as loaded: no location, rotation or scale
          return { ...instance, ...computeMeshInstanceBounds(instance, el) };
        });
    }

    if (scene.mesheInstances instanceof Array) {
      const temp: GameMeshInstance[] = scene.mesheInstances
        .map((el) => {
          const ref = scene.meshes.find((a) => a.id === el.meshId);
          // Instances saved before min / max existed get them here
          const bounds = el.min && el.max ? {} : computeMeshInstanceBounds(el, ref);
          return { ...el, ...bounds, ref };
        })
        .filter((e) => !!e.ref);
      list.push(...temp);
    }

    return list;
  }

  /**
   * Function in order to merge the curent meshes instances with the actual meshes
   * added to the scenario. Calls are serialized: each one waits for the
   * previous to finish, so they never interleave over previousLoadedMeshes.
   * @param scene
   */
  refreshLoadedMeshes(scene: GameScenario, forceRefresh: boolean = false): Promise<void> {
    this.refreshPending++;
    // A failed refresh must not block the following ones
    const run = this.refreshQueue
      .catch(() => {})
      .then(() => this.doRefreshLoadedMeshes(scene, forceRefresh))
      .finally(() => {
        this.refreshPending--;
      });
    this.refreshQueue = run;
    return run;
  }

  // Collider of an instance with collide = true and a model box; null for anything else
  private toAvatarCollider(meshInstance: GameMeshInstance): AvatarCollider | null {
    const mesh = meshInstance.ref;
    if (meshInstance.collide !== true || !mesh || mesh.isTerrain || !mesh.bbox || !mesh.corner) {
      return null;
    }
    // A mesh without a processed model has no box
    if (mesh.bbox.x <= 0 && mesh.bbox.z <= 0) {
      return null;
    }
    const location = meshInstance.location ?? { x: 0, y: 0, z: 0 };
    const degrees = typeof meshInstance.rotation == 'number' ? meshInstance.rotation : 0;
    const exponent = typeof meshInstance.scale == 'number' ? meshInstance.scale : 0;
    const factor = Math.pow(10, exponent);
    const radians = THREE.MathUtils.degToRad(degrees);
    // Computed, not the stored min / max: the collision must match the transform exactly, even
    // with data saved stale (it is only done for the close instances that collide)
    const bounds = computeMeshInstanceBounds(meshInstance, mesh);
    return {
      instanceId: meshInstance.id,
      min: bounds.min,
      max: bounds.max,
      location,
      cos: Math.cos(radians),
      sin: Math.sin(radians),
      x0: mesh.corner.x * factor,
      x1: (mesh.corner.x + mesh.bbox.x) * factor,
      z0: mesh.corner.z * factor,
      z1: (mesh.corner.z + mesh.bbox.z) * factor,
    };
  }

  /**
   * Keeps the avatar out of the mesh instances with collide = true. Call it right after moving
   * avatarState (x / z), with where the avatar was before the move:
   * - The move is walked in steps no longer than the avatar radius, so a fast move does not
   *   jump through a thin wall.
   * - On every step the avatar is pushed out of what it entered, the shortest way, so it slides
   *   along walls instead of stopping.
   * - When it can not get out (e.g. squeezed between two objects) it stays at the last free step.
   * The avatar is a vertical cylinder (AVATAR_COLLISION_RADIUS, from its feet to
   * AVATAR_COLLISION_HEIGHT); objects lower than AVATAR_STEP_HEIGHT or above its head do not block.
   * @returns true when the avatar location was corrected
   */
  resolveAvatarCollisions(fromX: number, fromZ: number): boolean {
    const state = this.avatarState;
    const targetX = state.positionX;
    const targetZ = state.positionZ;
    const feet = state.positionY;
    // Only the ones at the height of the body
    const colliders = this.avatarColliders.filter(
      (collider) =>
        collider.max.y > feet + AVATAR_STEP_HEIGHT && collider.min.y < feet + AVATAR_COLLISION_HEIGHT,
    );
    if (colliders.length === 0) {
      return false;
    }
    // A step never longer than the radius: the center can not pass a wall's face in one step
    const STEP = AVATAR_COLLISION_RADIUS;
    const PROGRESS = 1e-6;
    const length = Math.hypot(targetX - fromX, targetZ - fromZ);
    // Sliding can take more steps than the straight line; this only bounds the loop
    const maxSteps = 2 * Math.ceil(length / STEP) + 2;
    let x = fromX;
    let z = fromZ;
    let corrected = false;
    // Already inside (e.g. placed there, or an object added over it): out first
    const start = this.pushOutOfColliders(x, z, colliders);
    if (start?.moved) {
      x = start.x;
      z = start.z;
      corrected = true;
    }
    for (let i = 0; i < maxSteps; i++) {
      // Each step heads to the target from where the previous one ended (after a slide too)
      const remaining = Math.hypot(targetX - x, targetZ - z);
      if (remaining < PROGRESS) {
        break;
      }
      const fraction = Math.min(1, STEP / remaining);
      const resolved = this.pushOutOfColliders(
        x + (targetX - x) * fraction,
        z + (targetZ - z) * fraction,
        colliders,
      );
      if (!resolved) {
        // No way out: stay at the last free step
        corrected = true;
        break;
      }
      const progress = Math.hypot(resolved.x - x, resolved.z - z);
      x = resolved.x;
      z = resolved.z;
      if (resolved.moved) {
        corrected = true;
        // Pushed back to where it was: blocked, no slide left
        if (progress < PROGRESS) {
          break;
        }
      } else if (fraction === 1) {
        // Reached the target freely
        break;
      }
    }
    // Untouched when nothing was in the way (the steps add rounding errors)
    if (corrected) {
      state.positionX = x;
      state.positionZ = z;
    }
    return corrected;
  }

  /**
   * Pushes the point out of every collider it overlaps (a few passes, because getting out of
   * one may put it into another one).
   * @returns the free point (moved: it had to be pushed), or null when no free point was found
   */
  private pushOutOfColliders(
    x: number,
    z: number,
    colliders: AvatarCollider[],
  ): { x: number; z: number; moved: boolean } | null {
    const MAX_PASSES = 4;
    let movedAny = false;
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      let moved = false;
      for (const collider of colliders) {
        const out = this.pushOutOfCollider(x, z, collider);
        if (out) {
          x = out.x;
          z = out.z;
          moved = true;
        }
      }
      if (!moved) {
        return { x, z, moved: movedAny };
      }
      movedAny = true;
    }
    return null;
  }

  /**
   * Circle (the avatar) against the instance's rotated box.
   * @returns where the circle just touches the box, or null when it does not overlap it
   */
  private pushOutOfCollider(
    x: number,
    z: number,
    collider: AvatarCollider,
  ): { x: number; z: number } | null {
    const r = AVATAR_COLLISION_RADIUS;
    const { min, max } = collider;
    // Cheap test first: far from the world box
    if (x < min.x - r || x > max.x + r || z < min.z - r || z > max.z + r) {
      return null;
    }
    const { cos, sin, location, x0, x1, z0, z1 } = collider;
    // To the instance frame: undo the translation and the rotation around the up axis
    const dx = x - location.x;
    const dz = z - location.z;
    let lx = dx * cos - dz * sin;
    let lz = dx * sin + dz * cos;
    // On the border counts as inside: outside, the nearest point is always at some distance
    const inside = lx >= x0 && lx <= x1 && lz >= z0 && lz <= z1;
    if (inside) {
      // Center inside the box: out through the nearest side
      const toLeft = lx - x0;
      const toRight = x1 - lx;
      const toBack = lz - z0;
      const toFront = z1 - lz;
      const nearest = Math.min(toLeft, toRight, toBack, toFront);
      if (nearest === toLeft) {
        lx = x0 - r;
      } else if (nearest === toRight) {
        lx = x1 + r;
      } else if (nearest === toBack) {
        lz = z0 - r;
      } else {
        lz = z1 + r;
      }
    } else {
      // Center outside: only the part of the circle may be in, measured from the nearest point
      const nearestX = Math.min(Math.max(lx, x0), x1);
      const nearestZ = Math.min(Math.max(lz, z0), z1);
      const offsetX = lx - nearestX;
      const offsetZ = lz - nearestZ;
      const distanceSq = offsetX * offsetX + offsetZ * offsetZ;
      // A point already pushed out sits at r: rounding must not count it as inside again
      const TOLERANCE = 1e-6;
      if (distanceSq >= (r - TOLERANCE) * (r - TOLERANCE)) {
        return null;
      }
      const distance = Math.sqrt(distanceSq);
      lx = nearestX + (offsetX / distance) * r;
      lz = nearestZ + (offsetZ / distance) * r;
    }
    // Back to the world: rotate and translate again
    return {
      x: lx * cos + lz * sin + location.x,
      z: -lx * sin + lz * cos + location.z,
    };
  }

  /**
   * Removes a mesh instance from the view right away (e.g. deleted in the editor, not saved yet):
   * its model is unloaded and it stops colliding. Queued with the refreshes, so one still
   * loading can not add it back; the next refreshes no longer have it either.
   */
  removeLoadedMeshInstance(instanceId: string): Promise<void> {
    const run = this.refreshQueue
      .catch(() => {})
      .then(() => {
        const model = this.previousLoadedMeshes.find((loaded) => loaded.name === instanceId);
        if (model) {
          this.previousLoadedMeshes = this.previousLoadedMeshes.filter((loaded) => loaded !== model);
          if (this.outlinePass) {
            this.outlinePass.selectedObjects = this.outlinePass.selectedObjects.filter(
              (selected) => selected !== model,
            );
          }
          this.remove(model);
          this.disposeObject3D(model);
          const terrainIndex = this.terrainMeshes.indexOf(model);
          if (terrainIndex >= 0) {
            this.terrainMeshes.splice(terrainIndex, 1);
            this.indexTerrain();
          }
        }
        this.avatarColliders = this.avatarColliders.filter(
          (collider) => collider.instanceId !== instanceId,
        );
        // A copy: lastRefreshScenario may be the live scenario, which must not change
        const scenario = this.lastRefreshScenario;
        if (scenario?.mesheInstances?.some((instance) => instance.id === instanceId)) {
          this.lastRefreshScenario = {
            ...scenario,
            mesheInstances: scenario.mesheInstances.filter((instance) => instance.id !== instanceId),
          };
        }
      });
    this.refreshQueue = run;
    return run;
  }

  /**
   * Keeps the mesh instances whose world box (min / max) is within distance of the location:
   * the distance is from the point to the nearest point of the box (0 when inside it), so a big
   * mesh is kept when any part of it is close, not only its center.
   * Always kept: terrain (the ground the avatar stands on, used by getFirstHitFromTopToDown)
   * and instances without a box.
   */
  filterMeshesCloseToLocation(
    location: AvatarLocationState,
    meshes: GameMeshInstance[],
    distance: number,
  ): GameMeshInstance[] {
    const maxDistanceSq = distance * distance;
    const point = { x: location.positionX, y: location.positionY, z: location.positionZ };
    return meshes.filter((meshInstance) => {
      const { min, max } = meshInstance;
      if (meshInstance.ref?.isTerrain || !min || !max) {
        return true;
      }
      // Per axis: how far the point is outside the box (0 when within its range)
      const dx = Math.max(min.x - point.x, 0, point.x - max.x);
      const dy = Math.max(min.y - point.y, 0, point.y - max.y);
      const dz = Math.max(min.z - point.z, 0, point.z - max.z);
      return dx * dx + dy * dy + dz * dz <= maxDistanceSq;
    });
  }

  private async doRefreshLoadedMeshes(scene: GameScenario, forceRefresh: boolean) {
    const FADE_D1 = 0;
    const FADE_D2 = 15;
    const FADE_D3 = 30;
    const FADE_D4 = 45;
    // Clean highlighted meshes
    if (this.outlinePass) {
      this.outlinePass.selectedObjects = [];
    }

    // Be aware of all the meshes
    const allMeshes = this.getAllMeshInstances(scene);
    // Filter only the meshes close to the avatar (in edit mode, close to the fake location)
    const filterLocation = this.fakeAvatarLocation ?? this.avatarState;
    const meshes = this.filterMeshesCloseToLocation(
      filterLocation,
      allMeshes,
      CLOSENESS_DISTANCE,
    );
    // Where and with what the filter ran: the next refresh waits for the avatar to move away
    this.lastFilterLocation = {
      x: filterLocation.positionX,
      y: filterLocation.positionY,
      z: filterLocation.positionZ,
    };
    this.lastRefreshScenario = scene;
    // The close ones are the only ones the avatar can reach before the next refresh
    this.avatarColliders = meshes
      .map((meshInstance) => this.toAvatarCollider(meshInstance))
      .filter((collider): collider is AvatarCollider => collider !== null);

    const actualMeshNames = meshes.map((el) => {
      return el.id;
    });

    const oldMeshNames = this.previousLoadedMeshes.map((el) => {
      return el.name;
    });

    const actualSet = new Set(actualMeshNames);
    const oldSet = new Set(oldMeshNames);

    // On force refresh erase everything previously loaded, otherwise only
    // the old names that are not in the actual meshes names
    const eraseSet = new Set(
      forceRefresh ? oldMeshNames : oldMeshNames.filter((name) => !actualSet.has(name)),
    );
    // On force refresh add everything, otherwise only the actual names
    // that were not previously loaded
    const addSet = new Set(
      forceRefresh ? actualMeshNames : actualMeshNames.filter((name) => !oldSet.has(name)),
    );

    // The terrain index is rebuilt at the end only when terrain was added or removed
    let terrainChanged = false;

    // Clean old loaded scenario when needed, and forget the removed ones
    this.previousLoadedMeshes = this.previousLoadedMeshes.filter((old) => {
      if (eraseSet.has(old.name)) {
        this.remove(old);
        this.disposeObject3D(old);
        const index = this.terrainMeshes.indexOf(old);
        if (index >= 0) {
          this.terrainMeshes.splice(index, 1);
          terrainChanged = true;
        }
        return false;
      }
      return true;
    });

    for (let i = 0; i < meshes.length; i++) {
      const meshInstance = meshes[i];
      const mesh = meshes[i].ref;
      // A mesh without a file has nothing to load
      if (mesh) {
        if (mesh.url && addSet.has(meshInstance.id)) {
          let model: THREE.Object3D;
          try {
            model = await this.addModel({
              name: meshInstance.id,
              url: resolveMeshUrl(mesh.url),
            });
          } catch (err) {
            // One bad file must not stop the remaining meshes from loading
            console.error(`Mesh ${mesh.name} (${mesh.url}) could not be loaded`, err);
            continue;
          }
          this.previousLoadedMeshes.push(model);
          if (mesh.isTerrain) {
            this.terrainMeshes.push(model);
            terrainChanged = true;
          }
          // Terrain stays opaque, everything else fades when near the camera
          if (this.camera) {
            if (mesh.isTerrain) {
              this.makeObjectTransparentToCamera(
                model,
                this.camera,
                FADE_D1,
                FADE_D1,
                FADE_D3,
                FADE_D4,
              );
            } else {
              this.makeObjectTransparentToCamera(
                model,
                this.camera,
                FADE_D1,
                FADE_D2,
                FADE_D3,
                FADE_D4,
              );
            }
          }
        }
        // Apply location, rotation and scale from meshInstance, also to the ones already loaded
        // so a changed instance is updated without loading its model again
        const loaded = this.previousLoadedMeshes.find((model) => model.name === meshInstance.id);
        if (loaded && this.applyMeshInstanceTransform(loaded, meshInstance) && mesh.isTerrain) {
          terrainChanged = true;
        }
      }
    }

    if (terrainChanged) {
      this.indexTerrain();
    }
  }

  /**
   * Places a loaded model as its mesh instance says. The instance works like a parent of the
   * model: translate(location) * rotateY(rotation) * scale(10^scale) * the model's own transform
   * from the file, which is kept (in userData) so applying it again never accumulates.
   * @returns true when the transform changed
   */
  private applyMeshInstanceTransform(
    model: THREE.Object3D,
    meshInstance: GameMeshInstance,
  ): boolean {
    if (!model.userData['baseTransform']) {
      model.userData['baseTransform'] = {
        position: model.position.clone(),
        quaternion: model.quaternion.clone(),
        scale: model.scale.clone(),
      };
    }
    const base = model.userData['baseTransform'] as {
      position: THREE.Vector3;
      quaternion: THREE.Quaternion;
      scale: THREE.Vector3;
    };
    // Missing values (like the instances created for terrain) mean no change
    const location = meshInstance.location ?? { x: 0, y: 0, z: 0 };
    const degrees = typeof meshInstance.rotation == 'number' ? meshInstance.rotation : 0;
    const exponent = typeof meshInstance.scale == 'number' ? meshInstance.scale : 0;
    const factor = Math.pow(10, exponent);
    // Rotation around the up axis, in degrees
    const rotation = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      THREE.MathUtils.degToRad(degrees),
    );

    const position = base.position
      .clone()
      .multiplyScalar(factor)
      .applyQuaternion(rotation)
      .add(new THREE.Vector3(location.x, location.y, location.z));
    const quaternion = rotation.clone().multiply(base.quaternion);
    const scale = base.scale.clone().multiplyScalar(factor);

    const EPSILON = 1e-9;
    const changed =
      !model.position.equals(position) ||
      Math.abs(1 - Math.abs(model.quaternion.dot(quaternion))) > EPSILON ||
      !model.scale.equals(scale);
    if (changed) {
      model.position.copy(position);
      model.quaternion.copy(quaternion);
      model.scale.copy(scale);
      model.updateMatrixWorld(true);
    }
    return changed;
  }

  /**
   * Live preview of one instance's location, rotation and scale (e.g. while a slider is dragged).
   * Only touches the already loaded model, so it is cheap enough to call on every change.
   */
  previewMeshInstanceTransform(meshInstance: GameMeshInstance): void {
    const loaded = this.previousLoadedMeshes.find((model) => model.name === meshInstance.id);
    if (!loaded || !this.applyMeshInstanceTransform(loaded, meshInstance)) {
      return;
    }
    // Re-indexing terrain is expensive: do it once the changes stop
    if (this.terrainMeshes.includes(loaded)) {
      if (this.previewTerrainTimeout) {
        clearTimeout(this.previewTerrainTimeout);
      }
      this.previewTerrainTimeout = setTimeout(() => {
        this.previewTerrainTimeout = null;
        this.indexTerrain();
      }, 300);
    }
  }

  override useEditInteraction(val: boolean) {
    super.useEditInteraction(val);
    if (!val) {
      // The fake location and the paint mode only exist in edit mode
      this.fakeAvatarLocation = null;
      this.stopMeshPaint(false);
    }
  }

  // null goes back to the real avatar location
  setFakeAvatarLocation(location: Point3D | null): void {
    this.fakeAvatarLocation = location
      ? { positionX: location.x, positionY: location.y, positionZ: location.z, rotationY: 0 }
      : null;
  }

  /**
   * Places the camera so the box fills the view, like AvatarService.postProcess3DModel frames a
   * model: looks at the box center from a direction (here the current one, so the view does not
   * flip) at a distance where the box's bounding sphere fits.
   * The field of view is kept: it is the live camera, so the distance does the framing instead.
   * The orbit controls then rotate around the box center.
   */
  fitCameraToBox(min: Point3D, max: Point3D): void {
    const camera = this.camera;
    if (!camera) {
      return;
    }
    const box = new THREE.Box3(
      new THREE.Vector3(min.x, min.y, min.z),
      new THREE.Vector3(max.x, max.y, max.z),
    );
    if (box.isEmpty()) {
      return;
    }
    const center = box.getCenter(new THREE.Vector3());
    // A box without size (instance without mesh) still gets a small framing
    const radius = Math.max(box.getBoundingSphere(new THREE.Sphere()).radius, 0.5);
    // Current direction from the orbit center to the camera
    const direction = camera.position.clone().sub(this.orbitals?.target ?? center);
    if (direction.lengthSq() < 1e-12) {
      direction.set(1, 0.5, 1);
    }
    direction.normalize();
    // The sphere fits when it is inside the narrowest of the vertical and horizontal fov
    const verticalFov = THREE.MathUtils.degToRad(camera.fov);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect);
    const halfFov = Math.min(verticalFov, horizontalFov) / 2;
    const margin = 1.05;
    const distance = (radius * margin) / Math.sin(halfFov);

    camera.position.copy(center).addScaledVector(direction, distance);
    camera.lookAt(center);
    // Keep the whole box between the clipping planes
    if (camera.far < distance + radius * 1.1) {
      camera.far = distance + radius * 1.1;
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    if (this.orbitals) {
      this.orbitals.target.copy(center);
      this.orbitals.update();
    }
  }

  protected override isEditPickBlocked(): boolean {
    return this.locationEditing !== null || this.meshPaint !== null;
  }

  isMeshPainting(): boolean {
    return this.meshPaint !== null;
  }

  /**
   * Enters paint mode with this mesh: orbit controls are disabled and every left click adds an
   * instance where the mouse ray hits the terrain (or the y=0 plane). It stays on until Escape
   * or stopMeshPaint. The instance itself is created by whoever listens (the editor).
   * @returns false when the scene has no canvas yet
   */
  startMeshPaint(meshId: string): boolean {
    this.stopMeshPaint(false);
    // Only one edit interaction owns the mouse; first, so orbitalsEnabled below is the real one
    this.cancelLocationEditing();
    const element = this.renderer?.domElement;
    if (!element) {
      return false;
    }
    this.meshPaint = {
      meshId,
      element,
      down: null,
      orbitalsEnabled: this.orbitals?.enabled ?? false,
      cursor: element.style.cursor,
    };
    if (this.orbitals) {
      this.orbitals.enabled = false;
    }
    element.style.cursor = 'crosshair';
    element.addEventListener('pointerdown', this.onPaintPointerDown);
    element.addEventListener('pointerup', this.onPaintPointerUp);
    element.addEventListener('pointercancel', this.onPaintPointerCancel);
    window.addEventListener('keydown', this.onPaintKeyDown);
    return true;
  }

  /**
   * Leaves paint mode and gives the mouse back to the orbit controls.
   * @param notify false when the caller already knows (e.g. the editor turned it off)
   */
  stopMeshPaint(notify: boolean = true): void {
    const paint = this.meshPaint;
    if (!paint) {
      return;
    }
    this.meshPaint = null;
    const { element } = paint;
    element.removeEventListener('pointerdown', this.onPaintPointerDown);
    element.removeEventListener('pointerup', this.onPaintPointerUp);
    element.removeEventListener('pointercancel', this.onPaintPointerCancel);
    window.removeEventListener('keydown', this.onPaintKeyDown);
    element.style.cursor = paint.cursor;
    if (this.orbitals) {
      this.orbitals.enabled = paint.orbitalsEnabled;
    }
    if (notify) {
      this.meshPaintListener?.({ meshId: paint.meshId, phase: 'cancel', location: null });
    }
  }

  private onPaintPointerDown = (event: PointerEvent) => {
    const paint = this.meshPaint;
    // Only the main button (left mouse, touch, pen)
    if (!paint || event.button !== 0) {
      return;
    }
    event.preventDefault();
    paint.down = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  };

  // A click (down and up without moving) paints; a drag paints nothing
  private onPaintPointerUp = (event: PointerEvent) => {
    const paint = this.meshPaint;
    const down = paint?.down;
    if (!paint || !down || down.pointerId !== event.pointerId) {
      return;
    }
    paint.down = null;
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > PAINT_MAX_MOVE_PX) {
      return;
    }
    const location = this.locationFromScreen(event.clientX, event.clientY);
    // A click on the sky paints nothing
    if (location) {
      this.meshPaintListener?.({ meshId: paint.meshId, phase: 'paint', location });
    }
  };

  private onPaintPointerCancel = (event: PointerEvent) => {
    if (this.meshPaint?.down?.pointerId === event.pointerId) {
      this.meshPaint.down = null;
    }
  };

  // Escape or Enter stop painting; the instances already painted stay
  private onPaintKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' || event.key === 'Enter') {
      // Also keeps Enter from clicking a focused button or submitting a form
      event.preventDefault();
      this.stopMeshPaint();
    }
  };

  isLocationEditing(): boolean {
    return this.locationEditing !== null;
  }

  /**
   * Enters location editing for this mesh instance: orbit controls are disabled and a left
   * click / drag places the instance where the mouse ray hits the terrain (or the y=0 plane).
   * Releasing the button ends it, Escape cancels it.
   * @returns false when the scene has no canvas yet
   */
  startLocationEditing(instance: GameMeshInstance): boolean {
    this.cancelLocationEditing(false);
    // Only one edit interaction owns the mouse; first, so orbitalsEnabled below is the real one
    this.stopMeshPaint();
    const element = this.renderer?.domElement;
    if (!element) {
      return false;
    }
    const original = instance.location ?? { x: 0, y: 0, z: 0 };
    const originalRotation = typeof instance.rotation == 'number' ? instance.rotation : 0;
    const originalScale = typeof instance.scale == 'number' ? instance.scale : 0;
    this.locationEditing = {
      instance: {
        ...instance,
        location: { ...original },
        rotation: originalRotation,
        scale: originalScale,
      },
      original: { ...original },
      last: null,
      element,
      pointerId: null,
      pendingMove: null,
      frame: null,
      orbitalsEnabled: this.orbitals?.enabled ?? false,
      cursor: element.style.cursor,
      originalRotation,
      originalScale,
      wheelRemainder: 0,
    };
    if (this.orbitals) {
      this.orbitals.enabled = false;
    }
    element.style.cursor = 'crosshair';
    element.addEventListener('pointerdown', this.onLocationPointerDown);
    element.addEventListener('pointermove', this.onLocationPointerMove);
    element.addEventListener('pointerup', this.onLocationPointerUp);
    element.addEventListener('pointercancel', this.onLocationPointerCancel);
    // Not passive: preventDefault keeps the page from scrolling
    element.addEventListener('wheel', this.onLocationWheel, { passive: false });
    window.addEventListener('keydown', this.onLocationKeyDown);
    return true;
  }

  /**
   * Leaves location editing and puts the model back where it was.
   * @param notify false when the caller already knows (e.g. the editor is closing)
   */
  cancelLocationEditing(notify: boolean = true): void {
    const editing = this.locationEditing;
    if (!editing) {
      return;
    }
    // Location, rotation and scale all go back to what they were
    this.previewMeshInstanceTransform({
      ...editing.instance,
      location: editing.original,
      rotation: editing.originalRotation,
      scale: editing.originalScale,
    });
    this.finishLocationEditing(notify ? 'cancel' : null, editing.original, {
      rotation: editing.originalRotation,
      scale: editing.originalScale,
    });
  }

  // Removes listeners, gives the mouse back to the orbit controls and notifies how it ended
  private finishLocationEditing(
    phase: 'end' | 'cancel' | null,
    location: Point3D | null,
    transform: { rotation?: number; scale?: number } = {},
  ): void {
    const editing = this.locationEditing;
    if (!editing) {
      return;
    }
    this.locationEditing = null;
    const { element } = editing;
    if (editing.frame !== null) {
      cancelAnimationFrame(editing.frame);
    }
    if (editing.pointerId !== null && element.hasPointerCapture(editing.pointerId)) {
      element.releasePointerCapture(editing.pointerId);
    }
    element.removeEventListener('pointerdown', this.onLocationPointerDown);
    element.removeEventListener('pointermove', this.onLocationPointerMove);
    element.removeEventListener('pointerup', this.onLocationPointerUp);
    element.removeEventListener('pointercancel', this.onLocationPointerCancel);
    element.removeEventListener('wheel', this.onLocationWheel);
    window.removeEventListener('keydown', this.onLocationKeyDown);
    element.style.cursor = editing.cursor;
    if (this.orbitals) {
      this.orbitals.enabled = editing.orbitalsEnabled;
    }
    if (phase) {
      this.locationEditListener?.({
        instanceId: editing.instance.id,
        phase,
        location,
        ...transform,
      });
    }
  }

  /**
   * Wheel while editing the location: every notch turns the instance one rotation step (degrees),
   * or with Shift changes its scale one step. Wheel up turns counterclockwise seen from above /
   * makes it bigger. Trackpads send many small events: they add up to whole notches.
   */
  private onLocationWheel = (event: WheelEvent) => {
    const editing = this.locationEditing;
    if (!editing) {
      return;
    }
    event.preventDefault();
    // With Shift some browsers scroll sideways: then the movement comes in deltaX
    const delta = event.deltaY !== 0 ? event.deltaY : event.deltaX;
    // In notches: a mouse notch is ~100 px or 3 lines
    const PIXELS_PER_NOTCH = 100;
    const LINES_PER_NOTCH = 3;
    const notches =
      event.deltaMode === WheelEvent.DOM_DELTA_PIXEL
        ? delta / PIXELS_PER_NOTCH
        : event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? delta / LINES_PER_NOTCH
          : delta;
    // Wheel down is a positive delta: up must increase
    editing.wheelRemainder -= notches;
    const ticks = Math.trunc(editing.wheelRemainder);
    if (ticks === 0) {
      return;
    }
    editing.wheelRemainder -= ticks;
    const instance = editing.instance;
    if (event.shiftKey) {
      const scale = Math.min(
        MESH_INSTANCE_SCALE_MAX,
        Math.max(MESH_INSTANCE_SCALE_MIN, instance.scale + ticks * MESH_INSTANCE_SCALE_STEP),
      );
      // Steps of 0.01 add rounding errors: keep 2 decimals like the slider
      editing.instance = { ...instance, scale: Math.round(scale * 100) / 100 };
    } else {
      const rotation = instance.rotation + ticks * MESH_INSTANCE_ROTATION_STEP;
      editing.instance = { ...instance, rotation: ((rotation % 360) + 360) % 360 };
    }
    this.previewMeshInstanceTransform(editing.instance);
    this.locationEditListener?.({
      instanceId: editing.instance.id,
      phase: 'transform',
      location: null,
      rotation: editing.instance.rotation,
      scale: editing.instance.scale,
    });
  };

  // Arrow functions keep `this` and the same reference for removeEventListener
  private onLocationPointerDown = (event: PointerEvent) => {
    const editing = this.locationEditing;
    // Only the main button (left mouse, touch, pen), and one pointer at a time
    if (!editing || event.button !== 0 || editing.pointerId !== null) {
      return;
    }
    event.preventDefault();
    editing.pointerId = event.pointerId;
    // Keeps receiving moves and the release even outside the canvas
    editing.element.setPointerCapture(event.pointerId);
    this.moveLocationEditingTo(event.clientX, event.clientY);
  };

  private onLocationPointerMove = (event: PointerEvent) => {
    const editing = this.locationEditing;
    if (!editing || editing.pointerId !== event.pointerId) {
      return;
    }
    editing.pendingMove = { x: event.clientX, y: event.clientY };
    if (editing.frame === null) {
      editing.frame = requestAnimationFrame(() => {
        editing.frame = null;
        const move = editing.pendingMove;
        editing.pendingMove = null;
        if (move && this.locationEditing === editing) {
          this.moveLocationEditingTo(move.x, move.y);
        }
      });
    }
  };

  private onLocationPointerUp = (event: PointerEvent) => {
    const editing = this.locationEditing;
    if (!editing || editing.pointerId !== event.pointerId) {
      return;
    }
    this.moveLocationEditingTo(event.clientX, event.clientY);
    this.finishLocationEditing('end', editing.last);
  };

  // The browser took the pointer (e.g. a touch became a scroll): nothing is applied
  private onLocationPointerCancel = (event: PointerEvent) => {
    if (this.locationEditing?.pointerId === event.pointerId) {
      this.cancelLocationEditing();
    }
  };

  // Escape undoes the changes; Enter or Tab (the key that entered the mode) apply them,
  // like releasing the button
  private onLocationKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelLocationEditing();
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      // Also keeps Enter from clicking the focused location button again or submitting a form,
      // Tab from moving the focus, and the editor from entering the mode again with this Tab
      event.preventDefault();
      this.applyLocationEditing();
    }
  };

  // Ends location editing keeping the current location, rotation and scale
  private applyLocationEditing(): void {
    const editing = this.locationEditing;
    if (!editing) {
      return;
    }
    // A drag move still waiting for its animation frame is the latest position: apply it first
    const pending = editing.pendingMove;
    if (pending) {
      editing.pendingMove = null;
      this.moveLocationEditingTo(pending.x, pending.y);
    }
    this.finishLocationEditing('end', editing.last, {
      rotation: editing.instance.rotation,
      scale: editing.instance.scale,
    });
  }

  // Places the instance at the point under the mouse; a ray to the sky is ignored
  private moveLocationEditingTo(clientX: number, clientY: number): void {
    const editing = this.locationEditing;
    if (!editing) {
      return;
    }
    const location = this.locationFromScreen(clientX, clientY, editing.instance.id);
    if (!location) {
      return;
    }
    editing.last = location;
    editing.instance = { ...editing.instance, location };
    this.previewMeshInstanceTransform(editing.instance);
    this.locationEditListener?.({ instanceId: editing.instance.id, phase: 'move', location });
  }

  /**
   * Casts a ray from the camera through the screen point and returns the first terrain hit.
   * Without a terrain hit it uses an infinite terrain at height 0, and null when the ray
   * misses that too (pointing above the horizon).
   * @param ignoreName the model being moved is never a target, even if it is terrain
   */
  private locationFromScreen(
    clientX: number,
    clientY: number,
    ignoreName: string | null = null,
  ): Point3D | null {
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
    this.locationRaycaster.setFromCamera(ndc, camera);
    const targets = this.terrainMeshes.filter((terrain) => terrain.name !== ignoreName);
    const hit = this.locationRaycaster
      .intersectObjects(targets, true)
      .find((candidate) => (candidate.object as THREE.Mesh).isMesh);
    const point =
      hit?.point ??
      this.locationRaycaster.ray.intersectPlane(this.groundPlane, new THREE.Vector3());
    return point ? { x: point.x, y: point.y, z: point.z } : null;
  }

  async initializeScenario(scene: GameScenario) {
    // The force refresh erases every old terrain and re-indexes the new ones.
    // terrainMeshes is not reset here: that would run before a queued refresh
    // and could clear the list while a previous refresh is still filling it
    await this.refreshLoadedMeshes(scene, true);
    // Update background if needed
    this.applyBackground(scene);
  }

  applyBackground(scene: GameScenario) {
    if (scene.background) {
      const bgColor = scene.background.color;
      if (scene.background.type == 'color') {
        if (bgColor) {
          this.background = new THREE.Color(bgColor.r / 255, bgColor.g / 255, bgColor.b / 255);
        }
      } else if (scene.background.type == 'image') {
        if (scene.background.image) {
          if (this.renderer) {
            //this.renderer.setClearColor(0x000000, 0);
            this.renderer.setClearAlpha(0);
          }
          this.background = null;
        }
      } else {
        this.background = null;
      }
    } else {
      this.background = null;
      if (this.renderer) {
        this.renderer.setClearAlpha(0);
      }
    }
  }
}
