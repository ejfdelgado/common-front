import { DropDownOptionDataType } from './ragTypes';

export interface TemplateDetailDataType {
  template: string;
  secret?: boolean;
  pass?: string;
}

export interface FieldDataType {
  type:
    | 'chip'
    | 'text'
    | 'number'
    | 'select'
    | 'textarea'
    | 'contenteditable'
    | 'md'
    | 'toggle'
    | 'rating'
    | 'image'
    | 'file'
    | 'json'
    | 'json_raw'
    | 'json_path'
    | 'dynamic_variable'
    | 'condition'
    | 'composite_condition'
    | 'phone'
    | 'image-gallery'
    | 'camera-picker'
    | 'mic-picker'
    | 'slider'
    | 'emoji'
    | 'location'
    | 'date'
    | 'datetime';
  label: string;
  key: string;
  required?: boolean;
}

// Image

export interface FieldImageDataType extends FieldDataType {
  image: ImageDetailDataType;
}

export interface ImageDetailDataType extends TemplateDetailDataType {
  withThumbnail?: boolean;
  maxSizePixels?: number;
  thumbnailMaxSizePixels?: number;
  squareMaxSizePixels?: number;
}

// File

// What FileFieldComponent passes to postProcess once the picked file is held in memory
export interface FilePickedDataType {
  // The picked file, still local (not uploaded yet)
  blob: Blob;
  // Original name of the picked file, null if unknown
  fileName: string | null;
  // Extension taken from fileName ('' when there is none)
  extension: string;
  // Bucket path the file will be uploaded to on save
  path: string;
}

export interface FieldFileDataType extends FieldDataType {
  file: FileDetailDataType;
}

export interface FileDetailDataType extends TemplateDetailDataType {
  // Allowed mime types and/or extensions, e.g. ['application/pdf', '.glb']. Empty or missing allows any type.
  // Use extensions for types the OS may not know (like .glb): Chrome hides those when filtering by mime.
  mimeTypes: string[];
  // Max file size in megabytes. Missing or 0 means no limit.
  maxSizeMB: number;
  // Optional hook called after a file is picked, validated and held in memory
  postProcess?: (data: FilePickedDataType) => void | Promise<void>;
}

export interface AudioDetailDataType extends TemplateDetailDataType {
  maxMb: number;
}

// Chip

export interface ChipDataType extends FieldDataType {
  chip: ChipDetailDataType;
}

export interface ChipDetailDataType {
  stringOptions: string[];
}

// Content editable

export interface ContenteditableDataType extends FieldDataType {
  contenteditable: ContentEditableDetailDataType;
}

export interface ContentEditableDetailConfigDataType {
  useBold: boolean;
  useItalic: boolean;
  useUnderline: boolean;
  useEmoji: boolean;
}

export interface ContentEditableDetailDataType {
  maxHeight?: string;
  minHeight?: string;
  configs?: ContentEditableDetailConfigDataType;
}

// MD

export interface MDDataType extends FieldDataType {
  md: MDDetailDataType;
}

export interface MDDetailDataType {
  maxHeight?: string;
  minHeight?: string;
  saveName?: string;
}

// Image Gallery

export interface ImageGalleryDataType extends FieldDataType {
  gallery: ImageGalleryConfigDataType;
}

export interface ImageGalleryConfigDataType extends ImageDetailDataType {}

export type ImageGalleryType = {
  id: string;
  image: string;
  description: string;
};

// JSON

export interface FieldJSONDataType extends FieldDataType {
  json: JSONDetailDataType;
}

export interface FieldJSONRawDataType extends FieldDataType {}

// JSON path (picks the dot separated path of a leaf inside a json)

export interface FieldJSONPathDataType extends FieldDataType {
  jsonPath: FieldJSONPathDetailDataType;
}

// Dynamic variable (DynamicVariableRef: a constant, a path inside a json or a function)

export interface FieldDynamicVariableDataType extends FieldDataType {
  // Same source options as json_path: the json used to pick the path when type is VAR
  dynamicVariable: FieldJSONPathDetailDataType;
}

// Condition (ConditionDataType: a <type> b, each one a DynamicVariableRef)

export interface FieldConditionDataType extends FieldDataType {
  // Same source options as json_path: the json used to pick the variables paths
  condition: FieldJSONPathDetailDataType;
}

// Composite condition (CompositeConditionDataType: nested groups of conditions joined by AND / OR)

export interface FieldCompositeConditionDataType extends FieldDataType {
  // Same source options as json_path: the json used to pick the variables paths
  compositeCondition: FieldJSONPathDetailDataType;
}

export interface FieldJSONPathDetailDataType {
  // Static json used to pick the path from
  json?: any;
  // Key of another field of the same form whose value is the json to pick from.
  // When present and found, it takes precedence over json.
  jsonKey?: string;
}

// Toggle

export interface FieldToggleDataType extends FieldDataType {
  toggle: FieldToggleDetailDataType;
}

export interface FieldToggleDetailDataType {
  iconName: string;
}

// Select

export interface FieldSelectDataType extends FieldDataType {
  select: FieldSelectDetailDataType;
}

export interface FieldSelectDetailDataType {
  options: DropDownOptionDataType[];
}

// Finish

export type AllFieldsDataType =
  | FieldDataType
  | FieldImageDataType
  | FieldFileDataType
  | FieldJSONDataType
  | FieldJSONRawDataType
  | FieldJSONPathDataType
  | FieldDynamicVariableDataType
  | FieldConditionDataType
  | FieldCompositeConditionDataType
  | ChipDataType
  | ContenteditableDataType
  | MDDataType
  | ImageGalleryDataType
  | FieldToggleDataType
  | FieldSelectDataType
  | SliderDataType
  | DateDataType
  | DateTimeDataType;

export interface JSONDetailDataType extends TemplateDetailDataType {
  fields: (
    | FieldDataType
    | FieldImageDataType
    | FieldFileDataType
    | FieldJSONDataType
    | FieldJSONRawDataType
    | FieldJSONPathDataType
    | FieldDynamicVariableDataType
    | FieldConditionDataType
    | FieldCompositeConditionDataType
    | ChipDataType
    | ContenteditableDataType
    | MDDataType
    | ImageGalleryDataType
    | FieldToggleDataType
    | FieldSelectDataType
    | SliderDataType
    | DateDataType
    | DateTimeDataType
  )[];
}

export interface SliderDetailDataType {
  min: number;
  max: number;
  // Optional increment between values. Missing means 1
  step?: number;
}

export interface SliderDataType extends FieldDataType {
  slider: SliderDetailDataType;
}

export interface DateDetailDataType {
  // Both included; missing means 100 years back / 20 years ahead of today
  minDate?: CustomDate;
  maxDate?: CustomDate;
}

export interface DateDataType extends FieldDataType {
  date?: DateDetailDataType;
}

export interface DateTimeDetailDataType {
  // Both included; each may use its own time zone (compared by epoch)
  minDate?: CustomDateTime;
  maxDate?: CustomDateTime;
}

export interface DateTimeDataType extends FieldDataType {
  dateTime?: DateTimeDetailDataType;
}

export interface CustomLocation {
  lat: number;
  lng: number;
  formattedAddress: string;
  complement: string;
}

export interface CustomDate {
  // Formatted using left padding and base 1
  yearMonthDay: string;
}

export type { IANAType } from './IANATimeZones';
import { IANAType, isIANAType } from './IANATimeZones';

export interface CustomDateTime {
  epoch: number;
  // IANA Zone
  timeZone: IANAType;
}

const UTC_ALIASES = new Set([
  'UTC', 'Etc/UTC', 'Etc/UCT', 'UCT', 'Etc/Universal', 'Universal', 'Etc/Zulu', 'Zulu',
  'GMT', 'Etc/GMT', 'Etc/GMT0', 'Etc/GMT+0', 'Etc/GMT-0', 'GMT0', 'GMT+0', 'GMT-0', 'Etc/Greenwich', 'Greenwich',
]);

function normalizeIANAZone(zone: unknown): IANAType | null {
  if (typeof zone !== 'string' || zone.trim() === '') {
    return null;
  }
  const value = zone.trim().replace(/^:/, ''); // POSIX TZ may start with ':'
  if (UTC_ALIASES.has(value)) {
    return 'UTC';
  }
  if (isIANAType(value)) {
    return value;
  }
  // Ask the engine for the canonical name of an alias (e.g. "Asia/Calcutta" -> "Asia/Kolkata").
  try {
    const canonical = new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone;
    if (UTC_ALIASES.has(canonical)) {
      return 'UTC';
    }
    if (isIANAType(canonical)) {
      return canonical;
    }
  } catch {
    // RangeError: unknown time zone
  }
  return null;
}

/**
 * Returns the IANA zone of the current runtime.
 * - Browser: the zone configured in the user's OS/browser.
 * - Node.js: the TZ environment variable if set, otherwise the host zone.
 * Falls back to "UTC" when the zone can't be found or isn't a known IANA name.
 */
export function getCurentIANAZone(): IANAType {
  // Works in browsers and in Node.js (with ICU, which is the default build).
  try {
    const zone = normalizeIANAZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    if (zone) {
      return zone;
    }
  } catch {
    // Intl not available (very old or stripped runtime)
  }
  // Node.js fallback, accessed through globalThis so browsers and front-end bundles don't need "process".
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  const zone = normalizeIANAZone(env?.['TZ']);
  if (zone) {
    return zone;
  }
  return 'UTC';
}