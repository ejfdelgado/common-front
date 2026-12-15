import { AnimationSpecType, AvatarLocationState, Point3D } from './BodyTypes';
import { CopyRightCredit } from './Credits';
import { ImageGalleryType, SelectOptionBoolean, SelectOptionString } from './fieldsTypes';
import { AssistantDataType } from './ragTypes';
import { ABCDType } from './WorldAvatarLibrary';

export type GAME_STATE_TYPE = "stop" | "play" | "edit";

export const ANALYTICS_ID = 'G-0DQTJJ7Q13';
export const ASISTANT_ID: { [key: string]: string } = {
  es: '76MQ3z0RHhNgqdEBHUD5',
  en: '7yOa2i3DzTQqxBSDV6Wp',
};
export const BUCKET_ROOT = 'https://storage.googleapis.com/pro-ejflab-assets/';

// Full urls (https:, blob:) and local assets (/assets/...) are used as they are; anything else is a bucket path
export function resolveMeshUrl(url: string): string {
  if (/^(https?:|blob:|\/)/i.test(url)) {
    return url;
  }
  return BUCKET_ROOT + url;
}
export const LOCAL_AUDIO_PREFIX = '/assets/';
export const MAX_LIFE = 5;

export const MIRROR_OPTIONS: SelectOptionBoolean[] = [
  { label_key: 'ch_front', label: 'Frente', value: true },
  { label_key: 'ch_back', label: 'Espalda', value: false },
];

export const TYPE_OPTIONS: SelectOptionString[] = [
  { label_key: 'ch_question', label: 'preguntas', value: 'preguntas' },
  { label_key: 'ch_record', label: 'record', value: 'op_record' },
  { label_key: 'ch_hands', label: 'hands', value: 'op_hands' },
  { label_key: 'ch_walk', label: 'walk', value: 'op_walk' },
  { label_key: 'ch_walk_old', label: 'walk_old', value: 'op_walk_old' },
  { label_key: 'ch_google_map', label: 'google_map', value: 'op_google_map' },
];

export const OBJECTS_OPTIONS: SelectOptionString[] = [
  //{ label: 'Cubo', value: 'cube' },
  { label_key: 'ch_balls', label: '', value: 'futbol' },
  { label_key: 'ch_fruits', label: '', value: 'fruits' },
  { label_key: 'ch_mine', label: '', value: 'minecraft' },
];

export const BACKGROUND_OPTIONS: SelectOptionString[] = [
  { label_key: 'ch_image', label: '', value: 'image' },
  { label_key: 'ch_color', label: '', value: 'color' },
];

export const INTERACTION_OPTIONS: SelectOptionString[] = [
  { label_key: 'ch_stand', label: '', value: 'stand' },
  { label_key: 'ch_sit', label: '', value: 'sit' },
  { label_key: 'ch_custom', label: '', value: 'custom' },
];

export const VIDEO_PREVIEW_OPTIONS: SelectOptionString[] = [
  { label_key: 'ch_scale_down', label: '', value: 'SCALE_DOWN' },
  { label_key: 'ch_fade_out', label: '', value: 'FADE_OUT' },
];

export interface StartGameOptions {
  keepPoints: boolean;
  keepLife: boolean;
}

export interface WorldAvatarEdit {
  defaultMode: string;
  modes: { [key: string]: GameMode };
}

// The intentatio is to persist this data
export interface WorldAvatar extends WorldAvatarEdit {
  config: WorldConfig;
}

export interface WorldConfig {
  useLivePeer: boolean;
  useVoice: boolean;
}

export interface GameMode {
  menu: {
    name: string;
    icon: string;
  };
  // the type predefined the controllers
  type?: string | null;
  order: number;
  mirror: boolean;
  defaultPosition: AvatarLocationState;
  defaultCameraState: CameraState;
  defaultSenario: string;
  controllers: GameController[];
  scenarios: { [key: string]: GameScenario };
  avatar?: AvatarModel;
}

export interface ColorType {
  r: number;
  g: number;
  b: number;
}

export type VideoPreview = 'SCALE_DOWN' | 'FADE_OUT';

export interface GameScenario {
  useComposer?: boolean;
  videoPreviewType?: VideoPreview | null;
  language?: string;
  background?: {
    type?: 'image' | 'color';
    image?: string;
    color?: ColorType;
  };
  audio?: {
    intro?: string;
    finish?: string;
    loop?: string;
    success?: string;
    loose?: string;
  };
  meshes: GameMesh[];
  mesheInstances: GameMeshInstance[];
  characters: CharacterSpec[];
  stepsConfig?: StepsConfig;
  steps?: GameStep[];
  dictionary?: { [key: string]: any };
  credits?: CopyRightCredit[];
}

export interface GameMesh {
  id: string; //uuid
  name: string;
  url: string;
  bbox: Point3D;
  corner: Point3D;
  gallery: ImageGalleryType[];
  isTerrain: boolean;
  sizeMB: number;
}

export interface GameMeshInstance {
  id: string; //own uiid
  meshId: string; //uuid of GameMesh
  collide: boolean;
  pickable: boolean;
  ref?: GameMesh; //transient, not intended to be saved
  location: Point3D;
  rotation: number;//Rotation around Up axis in degrees
  scale: number;
}

/**
 * Location editing of a mesh instance with the mouse in the 3D view.
 * - move: pointer down or drag, location is the new point
 * - end: pointer released, location is the final point (null when no valid point was found)
 * - cancel: Escape, location is the original one
 */
export interface MeshInstanceLocationEditEvent {
  instanceId: string;
  phase: 'move' | 'end' | 'cancel';
  location: Point3D | null;
}

export interface GameStep {
  label: string;
  options: GameStepOption[];
}

export interface SelectionObjectConfig {
  offsetX: number;
  shiftX: number;
  offsetYUp: number;
  offsetYDown: number;
  shiftY: number;
  rotate: boolean;
  rotateMinSpeed: number;
  rotateAditionalSpeed: number;
  randomOrder: boolean;
}

export interface StepsConfig {
  introTitle?: string;
  looseLabel?: string;
  winLabel?: string;
  includeProgress?: boolean;
  maxQuestions?: number;
  abcdType?: ABCDType;
  interaction?: string;
  selectionObjects?: SelectionObjectConfig;
}

export interface GameStepOption {
  label: string;
  points: number;
  answer: string;
}

export interface CameraState {
  position: Point3D;
  lookAt: Point3D;
  fov: number;
  near: number;
  far: number;
}

export enum GameControllerEnum {
  ComparableController = 'ComparableController',
  CubeController = 'CubeController',
  HandsCloseController = 'HandsCloseController',
  RecordPoseController = 'RecordPoseController',
  SimplePosesDetection = 'SimplePosesDetection',
  SoundFeedbackController = 'SoundFeedbackController',
  Stand2dController = 'Stand2dController',
  TerrainElevationController = 'TerrainElevationController',
  SharePoseController = 'SharePoseController',
  WalkController = 'WalkController',
  FingerController = 'FingerController',
  HandPointerController = 'HandPointerController',
  ArmsPointerController = 'ArmsPointerController',
  QuestionaireController = 'QuestionaireController',
  HandsNavigationController = 'HandsNavigationController',
  HandsWalkController = 'HandsWalkController',
  HandsZoomRotationController = 'HandsZoomRotationController',
  AmbienceMusicController = 'AmbienceMusicController',
  HandsBackgroundController = 'HandsBackgroundController',
  HandsGoogleMapController = 'HandsGoogleMapController',
}

export const POSE_CONTROLLERS: GameControllerEnum[] = [
  GameControllerEnum.QuestionaireController,
  GameControllerEnum.ArmsPointerController,
  GameControllerEnum.ComparableController,
  GameControllerEnum.CubeController,
  GameControllerEnum.RecordPoseController,
  GameControllerEnum.SimplePosesDetection,
  GameControllerEnum.Stand2dController,
  GameControllerEnum.WalkController,
];

export const HANDS_CONTROLLERS: GameControllerEnum[] = [
  GameControllerEnum.FingerController,
  GameControllerEnum.HandPointerController,
  GameControllerEnum.HandsCloseController,
];

export interface GameController {
  id: GameControllerEnum;
  params: { [key: string]: any };
}

export interface CharacterSpec {
  name: string;
  mesh?: AvatarModel;
  defaultAnimation?: string;
  animations: { [key: string]: AnimationSpecType };
}

export interface AvatarPart {
  id: string;
  label: string;
  meshPath: string;
  preview: string;
}

export interface AvatarByParts {
  headMeshPath: string;
  trunkMeshPath: string;
  legsMeshPath: string;
  footMeshPath: string;
}

export interface AvatarBodyParts {
  headMeshPath: string;
  trunkMeshPath: string;
  legsMeshPath: string;
  footMeshPath: string;
}

export interface AvatarModel {
  meshPath?: string | null;
  texturePath?: string;
  type?: 'PARTS' | 'ONE';
  parts?: AvatarBodyParts;
}

export interface AvatarStoredDataType extends AssistantDataType {
  jsonModel?: string;
}

export interface GameSelection {
  scenario: string | null;
  mode: string | null;
}

export interface ObjectAsset {
  name: string;
  meshUrl: string;
  diffuseUrl?: string;
}

export interface ObjectAssetSet {
  name: string;
  objects: ObjectAsset[];
}

export interface FeatureObjectAssetSet {
  name: string;
  set: ObjectAssetSet[];
}
