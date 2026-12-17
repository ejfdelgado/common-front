import { SelectOptionString } from 'src/types/SelectOptionTypes';

export type LicenseRights =
  | 'CC0'
  | 'PDM'
  | 'CCBY'
  | 'CCBYSA'
  | 'CCBYND'
  | 'CCBYNC'
  | 'CCBYNCSA'
  | 'CCBYNCND'
  | 'COL'
  | 'ARR'
  | 'SL'
  | 'ESL';

export const LICENSE_RIGHTS_SELECT_OPTIONS: SelectOptionString[] = [
  { label: 'Creative Commons Zero', value: 'CC0' },
  { label: 'Public Domain Mark', value: 'PDM' },
  { label: 'CC BY (Attribution)', value: 'CCBY' },
  { label: 'CC BY-SA (Attribution-ShareAlike)', value: 'CCBYSA' },
  { label: 'CC BY-ND (Attribution-NoDerivatives)', value: 'CCBYND' },
  { label: 'CC BY-NC (Attribution-NonCommercial)', value: 'CCBYNC' },
  { label: 'CC BY-NC-SA', value: 'CCBYNCSA' },
  { label: 'CC BY-NC-ND', value: 'CCBYNCND' },
  { label: 'Custom Open Licenses', value: 'COL' },
  { label: 'All Rights Reserved', value: 'ARR' },
  { label: 'Standard License', value: 'SL' },
  { label: 'Extended Stock License', value: 'ESL' },
];

export interface CopyRightCredit {
  title: string;
  author: string;
  sourceUrl: string;
  imageUrl?: string;
  licenseRights: LicenseRights;
}
