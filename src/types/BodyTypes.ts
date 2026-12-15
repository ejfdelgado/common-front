import * as THREE from 'three';
import { FingerPinch, HandIdType } from './BodyParts';
import { Landmark, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { EventEmitter } from '@angular/core';

export const MAX_STATES_PER_SECOND: number = 10;
// Using 1 minute per file is 620KB
export const MAX_FRAMES_PER_FILE = MAX_STATES_PER_SECOND * 60 * 1; // 1 minutes per file

// esqueleto009_1.glb
// avatar005.glb
// tigresa009_1.glb
// cocodrilo009_1.glb
export const DEFAULT_AVATAR_MESH = 'cocodrilo009_1.glb';

export const MEDIA_PIPE_ROOT = [
  'https://storage.googleapis.com/pro-ejflab-assets',
  'https://cdn.jsdelivr.net/npm',
][1];
// Must match the installed @mediapipe/tasks-vision version (JS and wasm must agree)
export const TASKS_VISION_VERSION = '1.0.1';
export const POSE_MODELS_ROOT = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker';
// tasks-vision ships a single hand model (no lite/full variants)
export const HANDS_MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task';
// Indexed by performance.pose: 0 (fast) | 1 | 2 (accurate)

export const ROOT_PATH = '/assets/models/';

export interface Point2D {
  x: number;
  y: number;
}

export function printPoint2D(p: Point2D) {
  return `X: ${p.x.toFixed(2)} Y: ${p.y.toFixed(2)}`;
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface BodyKeyPointData extends Point3D {
  score: number;
  name: string;
}

export interface BodyData {
  score: number;
  keypoints: BodyKeyPointData[];
  keypoints3D: BodyKeyPointData[];
}

export interface BodyState {
  data: any;
}

export interface FrontComputationType {
  x: number;
  z: number;
  angle: number;
  angle_deg: number;
  front: Point3D;
  left: Point3D;
  up: Point3D;
}

export interface BoneBackupType {
  boneName: string;
  position: THREE.Vector3;
  rotation: THREE.Euler;
}

export interface ActorType {
  object: any;
  alias: string;
  x: number;
  y: number;
}

export interface ItemModelRef {
  url: string;
  name: string;
}

export interface RotationType {
  direction: boolean;
  obj: any;
  speed: number;
  rotation: number;
}

export interface PawLocation {
  x: number;
  y: number;
}

export interface SimpleComparable {
  leftArm: Point3D;
  rightArm: Point3D;
  leftLeg: Point3D;
  rightLeg: Point3D;
  leftHand: Point3D;
  rightHand: Point3D;
  leftHand2: Point3D;
  rightHand2: Point3D;
  handL: number;
  handR: number;
  armL: number;
  armR: number;
  footL: number;
  footR: number;
  legsOpen: number;
  armsOpen: number;
}

export interface ScenePoseEventType {
  pose: BodyData;
  keypoints3DMap: {
    [key: string]: BodyKeyPointData;
  };
  frontData: FrontComputationType;
}

export interface ScenePoseAndWalkEventType extends ScenePoseEventType {
  stateBody: StateBody;
  videoSize: GenericSizeType;
  keypoints2DMap: {
    [key: string]: BodyKeyPointData;
  };
  keypoints3DMap: {
    [key: string]: BodyKeyPointData;
  };
  hands: Map<
    HandIdType,
    {
      score: number;
      multiHandLandmarks: NormalizedLandmark[];
      multiHandWorldLandmarks: Landmark[];
    }
  >;
}

export type CubeLetter = 'A' | 'B' | 'C' | 'D';

export type AvatarEvent =
  // drag / pointer
  | 'HAND_LEFT_SDRAG' | 'HAND_LEFT_DRAG' | 'HAND_LEFT_EDRAG'
  | 'HAND_RIGHT_SDRAG' | 'HAND_RIGHT_DRAG' | 'HAND_RIGHT_EDRAG'
  | 'HAND_LEFT_ON' | 'HAND_LEFT_OFF' | 'HAND_RIGHT_ON' | 'HAND_RIGHT_OFF'
  | `${HandIdType}_HAND_OPEN` | `${HandIdType}_HAND_CLOSE`
  | `PINCH_${string}_ON` | `PINCH_${string}_OFF`
  // poses
  | 'LEFT_HAND_UP_ON' | 'LEFT_HAND_UP_OFF' | 'RIGHT_HAND_UP_ON' | 'RIGHT_HAND_UP_OFF'
  | 'HANDS_JOINED_ON' | 'HANDS_JOINED_OFF' | 'T_POSE_ON' | 'T_POSE_OFF'
  | 'JUMP_ON' | 'JUMP_OFF' | 'MAKE_STEP_FORWARD' | 'MAKE_STEP_BACKWARD'
  | 'HANDS_ZOOM_ROTATION_START' | 'HANDS_ZOOM_ROTATION' | 'HANDS_ZOOM_ROTATION_END'
  // cubes
  | `CUBE_${CubeLetter}_ON` | `CUBE_${CubeLetter}_SELECT_ON` | `CUBE_${CubeLetter}_SELECT_OFF`
  | 'CUBE_CONTROLL_ON' | 'CUBE_CONTROLL_OFF' | 'CUBE_LISTEN_ON' | 'CUBE_LISTEN_OFF'
  // app / scene
  | 'START_ALL' | 'STOP_ALL' | 'SCENE_LOADED' | 'WON_MODE'
  | 'SAVE_APPLY_SCENARIO' | 'VOICE_COMMAND' | 'STAND2MATRIX'
  // edit mode: object picked with a mouse click, data: { name: string | null }
  | 'EDIT_PICK'
  // edit mode: mesh instance placed with the mouse, data: MeshInstanceLocationEditEvent
  | 'EDIT_LOCATION'
  // edit mode: paint mode click or cancel, data: MeshPaintEvent
  | 'EDIT_PAINT'
  // google map
  | 'MAP_GESTURE'
  // Leader board
  | 'LEADERBOARD_SAVE' | 'LEADERBOARD_SHOW';


export interface AvatarBodyEvent {
  name: AvatarEvent;
  voiceCommand?: string;
  data?: any;
}

export interface GenericSizeType {
  width: number;
  height: number;
}

export interface ControllerUpdateResponse {
  avatarTransform?: THREE.Matrix4;
  comparable?: ComparableBody;
}

export const AVATAR_NAME = 'avatar';
export const AVATAR_PELVIS_HEIGHT = 0.95;
export const AVATAR_ELEVATION_FIX = 0.1;
// Collision with mesh instances (collide = true), in world units (meters)
// The avatar is a vertical cylinder: this radius, from its feet (positionY) up to this height
export const AVATAR_COLLISION_RADIUS = 0.3;
export const AVATAR_COLLISION_HEIGHT = 1.8;
// Objects whose top is lower than this over the feet do not block (the avatar steps over them)
export const AVATAR_STEP_HEIGHT = 0.3;
export const VERTICAL_JUMP_PONDERATION = 1.2;

export interface AvatarLocationState {
  positionX: number;
  positionY: number;
  positionZ: number;
  rotationY: number;
}

export interface StoredAvatarBoneState {
  n: string;
  v: number[]; //px,py,pz,rx,ry,rz
}

export interface StoredAvatarState {
  t: number; //millis
  bones: StoredAvatarBoneState[];
  matrix: number[];
  lr: number[]; //positionX, positionZ, rotationY
  d?: number;
}

export type LR_MODE = '+' | '=';

export interface StoredAvatarAnimation {
  // Animation version
  v: string;
  // The skeleton configuration + position
  a: StoredAvatarState[];
  //positionX, positionZ, rotationY
  // If this is assigned, the state is overrided with this
  lr?: number[];
  lrMode?: LR_MODE;
  nextSufix?: number;
  url?: string;
  lock?: boolean;
}

export type AnimationEventsType = "STARTED" | "STOPED";

export interface AnimationEvents {
  name: AnimationEventsType;
}

export interface AnimatedElements {
  avatar: THREE.Object3D<THREE.Object3DEventMap>;
  state: StoredAvatarAnimation;
  startingTime: number;
  loop: boolean;
  events: EventEmitter<AnimationEvents>;
  currentState: AnimationEventsType;
}

export const AVATAR_ANIM_VERSION = '1.0';

export interface ComparableBody extends SimpleComparable {
  front: Point3D;
  up: Point3D;
  left: Point3D;
}

export interface StateBody {
  height: number;
  isTPose: boolean;
  front: Point3D;
  up: Point3D;
  left: Point3D;
  comparable: ComparableBody;
}

export interface WorkerData {
  poses: BodyData[];
  videoSize: GenericSizeType;
  mirror: boolean;
}

export interface AnimationSpecType {
  animationUrl?: string;
  animationName?: string;
  animationBin?: StoredAvatarAnimation;
  loop: boolean;
  // Set location in 2D from top view and rotation in radians
  lr?: number[];
  startingTimeMillis: number;
}

export interface HandPinchData {
  handId: HandIdType;
  finger: FingerPinch;
  pinchState: boolean;
}

export type CursorDataSide = 'L' | 'R';

export interface CursorData {
  x: number;
  y: number;
  type: CursorDataSide;
}

export interface CursorStateData {
  type: CursorDataSide;
  state: 'on' | 'off' | 'invisible';
}

export type HudDisplatType = 
    "top"
    | "bgDx"
    | "bgDy"
    | "bgScale"
    | "bgRotateDeg"
    | "bottom"
    | "left"
    | "right"
    | "left_bottom"
    | "right_bottom"
    | "score"
    | "life"
    | "percentage"
    | "kcal";

export interface HudDisplayData {
  key: HudDisplatType;
  value: any;
  lang?: string;
  speak?: boolean;
}

export interface CursorPositioner {
  // Set HUD cursor location
  setCursor(data: CursorData): void;
  // Set HUD cursor open/close image
  setCursorState(data: CursorStateData): void;
  setHudDisplay(data: HudDisplayData): Promise<void>;
  detectChanges(): void;
}

export interface CursorPointerGUI {
  style: {
    top: string;
    left: string;
  };
  open: boolean;
  visible: boolean;
}

export type OrthogonalXY = 'X' | 'Y';

export interface DragDataType {
  current: Point2D;
  start: Point2D | null;
  delta: Point2D | null;
  intentionXY: OrthogonalXY | null;
}

export enum MediaPipePoseEnum {
  lite = 'pose_landmarker_lite',
  full = 'pose_landmarker_full',
  heavy = 'pose_landmarker_heavy',
}

export interface MediaPipeOptionType {
  id: any;
  name: string;
  sizeMB: number;
  model: string;
}

export const MediaPipePoseOptions: MediaPipeOptionType[] = [
  {
    id: MediaPipePoseEnum.lite,
    name: 'Lite',
    sizeMB: 3,
    model: 'pose_landmark_lite.tflite',
  },
  {
    id: MediaPipePoseEnum.full,
    name: 'Full',
    sizeMB: 6,
    model: 'pose_landmark_full.tflite',
  },
  {
    id: MediaPipePoseEnum.heavy,
    name: 'Heavy',
    sizeMB: 26,
    model: 'pose_landmark_heavy.tflite',
  },
];

export interface MediaPipePerformanceType {
  pose: MediaPipePoseEnum;
  filterBackPeople: boolean;
}
