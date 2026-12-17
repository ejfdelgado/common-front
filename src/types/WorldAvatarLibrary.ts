import { SelectOptionString } from 'src/types/SelectOptionTypes';
import { AvatarPart, FeatureObjectAssetSet } from './WorldAvatar';

const BUCKET_ROOT = 'https://storage.googleapis.com/pro-ejflab-assets/avatar_assets/';

// https://storage.googleapis.com/pro-ejflab-assets/avatar_assets/avatar_meshes/
export const MESH_OPTIONS: SelectOptionString[] = [
  { label: 'None', value: 'none' }, // 0
  { label: 'Custom', value: 'custom' }, // 1
  { label: 'Huesos', value: 'esqueleto009_1_web.glb' }, // 2
  { label: 'Bruno', value: 'skeleton_male_dog_joined3_better01.glb' }, // 3
  { label: 'Brenda', value: 'female_dog_joined_3.glb' }, // 4
  //{ label: 'Tigresa', value: "tigresa009_1_web.glb" },
  //{ label: 'Coco', value: "cocodrilo009_1_web.glb" },
  //{ label: 'Bender', value: "bender2_web.glb" },
  //{ label: 'Steve', value: "steve_raw_web.glb" },
  //{ label: 'Star Wars', value: "starwars_decimate_web.glb" },
];

export const MESH_OPTIONS_DEFAULT = 2;

export const MESH_PREVIEW: { [key: string]: string } = {
  'tigresa009_1_web.glb': 'avatar_assets/avatar_meshes/preview/tigresa.jpg',
  'cocodrilo009_1_web.glb': 'avatar_assets/avatar_meshes/preview/coco.jpg',
  'esqueleto009_1_web.glb': 'avatar_assets/avatar_meshes/preview/esqueleto.png',
  'skeleton_male_dog_joined3_better01.glb': 'avatar_assets/avatar_meshes/preview/mini_boy-dog.png',
  'female_dog_joined_3.glb': 'avatar_assets/avatar_meshes/preview/female-dog.png',
  custom: 'avatar_assets/avatar_meshes/preview/nn.png',
  none: 'avatar_assets/avatar_meshes/preview/none.png',
};

export type AVATAR_PARTS_IDS = 'head' | 'trunk' | 'legs' | 'foot';

export const AVATAR_PARTS: {
  head: AvatarPart[];
  trunk: AvatarPart[];
  legs: AvatarPart[];
  foot: AvatarPart[];
} = {
  head: [
    {
      id: 'female_cat',
      label: 'Brenda',
      meshPath: 'avatar_assets/avatar_meshes/parts/female_cat_head/mesh.glb',
      preview: 'avatar_assets/avatar_meshes/parts/female_cat_head/gallery.png',
    },
    {
      id: 'female_dog',
      label: 'Barbara',
      meshPath: 'avatar_assets/avatar_meshes/parts/female_dog_head/mesh.glb',
      preview: 'avatar_assets/avatar_meshes/parts/female_dog_head/gallery.png',
    },
    {
      id: 'female_tiger',
      label: 'Tamara',
      meshPath: 'avatar_assets/avatar_meshes/parts/female_tiger_head/mesh.glb',
      preview: 'avatar_assets/avatar_meshes/parts/female_tiger_head/gallery.png',
    },
    {
      id: 'male_cat',
      label: 'Victor',
      meshPath: 'avatar_assets/avatar_meshes/parts/male_cat_head/mesh.glb',
      preview: 'avatar_assets/avatar_meshes/parts/male_cat_head/gallery.png',
    },
    {
      id: 'male_dog',
      label: 'Robert',
      meshPath: 'avatar_assets/avatar_meshes/parts/male_dog_head/mesh.glb',
      preview: 'avatar_assets/avatar_meshes/parts/male_dog_head/gallery.png',
    },
    {
      id: 'male_tiger',
      label: 'Thiago',
      meshPath: 'avatar_assets/avatar_meshes/parts/male_tiger_head/mesh.glb',
      preview: 'avatar_assets/avatar_meshes/parts/male_tiger_head/gallery.png',
    },
    {
      id: 'custom',
      label: 'Custom',
      meshPath: '',
      preview: 'avatar_assets/avatar_meshes/preview/nn.png',
    },
  ],
  trunk: [
    {
      id: 'female',
      label: 'Female',
      meshPath: 'avatar_assets/avatar_meshes/parts/female_generic_trunk/mesh.glb',
      preview: 'avatar_assets/avatar_meshes/parts/female_generic_trunk/gallery.png',
    },
    {
      id: 'male',
      label: 'Male',
      meshPath: 'avatar_assets/avatar_meshes/parts/male_generic_trunk/mesh.glb',
      preview: 'avatar_assets/avatar_meshes/parts/male_generic_trunk/gallery.png',
    },
    {
      id: 'custom',
      label: 'Custom',
      meshPath: '',
      preview: 'avatar_assets/avatar_meshes/preview/nn.png',
    },
  ],
  legs: [
    {
      id: 'female',
      label: 'Female',
      meshPath: 'avatar_assets/avatar_meshes/parts/female_generic_legs/mesh.glb',
      preview: 'avatar_assets/avatar_meshes/parts/female_generic_legs/gallery.png',
    },
    {
      id: 'male',
      label: 'Male',
      meshPath: 'avatar_assets/avatar_meshes/parts/male_generic_legs/mesh.glb',
      preview: 'avatar_assets/avatar_meshes/parts/male_generic_legs/gallery.png',
    },
    {
      id: 'custom',
      label: 'Custom',
      meshPath: '',
      preview: 'avatar_assets/avatar_meshes/preview/nn.png',
    },
  ],
  foot: [
    {
      id: 'female',
      label: 'Female',
      meshPath: 'avatar_assets/avatar_meshes/parts/female_generic_foot/mesh.glb',
      preview: 'avatar_assets/avatar_meshes/parts/female_generic_foot/gallery.png',
    },
    {
      id: 'male',
      label: 'Male',
      meshPath: 'avatar_assets/avatar_meshes/parts/male_generic_foot/mesh.glb',
      preview: 'avatar_assets/avatar_meshes/parts/male_generic_foot/gallery.png',
    },
    {
      id: 'custom',
      label: 'Custom',
      meshPath: '',
      preview: 'avatar_assets/avatar_meshes/preview/nn.png',
    },
  ],
};

export type ABCDType = 'cube' | 'futbol' | 'fruits' | 'minecraft';

export const ABCDSet: FeatureObjectAssetSet = {
  name: 'abcd',
  set: [
    {
      name: 'cube',
      objects: [
        {
          name: 'cube_a',
          meshUrl: BUCKET_ROOT + 'accessories/cube001.glb',
          diffuseUrl: BUCKET_ROOT + 'accessories/textures/a_cube.jpg',
        },
        {
          name: 'cube_b',
          meshUrl: BUCKET_ROOT + 'accessories/cube001.glb',
          diffuseUrl: BUCKET_ROOT + 'accessories/textures/b_cube3.jpg',
        },
        {
          name: 'cube_c',
          meshUrl: BUCKET_ROOT + 'accessories/cube001.glb',
          diffuseUrl: BUCKET_ROOT + 'accessories/textures/c_cube.jpg',
        },
        {
          name: 'cube_d',
          meshUrl: BUCKET_ROOT + 'accessories/cube001.glb',
          diffuseUrl: BUCKET_ROOT + 'accessories/textures/d_cube.jpg',
        },
      ],
    },
    {
      name: 'futbol',
      objects: [
        {
          name: 'cube_a',
          meshUrl: BUCKET_ROOT + 'accessories/ball_web.glb',
          diffuseUrl: BUCKET_ROOT + 'accessories/textures/a_ball.jpg',
        },
        {
          name: 'cube_b',
          meshUrl: BUCKET_ROOT + 'accessories/ball_web.glb',
          diffuseUrl: BUCKET_ROOT + 'accessories/textures/b_ball.jpg',
        },
        {
          name: 'cube_c',
          meshUrl: BUCKET_ROOT + 'accessories/ball_web.glb',
          diffuseUrl: BUCKET_ROOT + 'accessories/textures/c_ball.jpg',
        },
        {
          name: 'cube_d',
          meshUrl: BUCKET_ROOT + 'accessories/ball_web.glb',
          diffuseUrl: BUCKET_ROOT + 'accessories/textures/d_ball.jpg',
        },
      ],
    },
    {
      name: 'fruits',
      objects: [
        {
          name: 'cube_a',
          meshUrl: BUCKET_ROOT + 'accessories/apple_web.glb',
        },
        {
          name: 'cube_b',
          meshUrl: BUCKET_ROOT + 'accessories/banana_web2.glb',
        },
        {
          name: 'cube_c',
          meshUrl: BUCKET_ROOT + 'accessories/mora_web.glb',
        },
        {
          name: 'cube_d',
          meshUrl: BUCKET_ROOT + 'accessories/pinia_web.glb',
        },
      ],
    },
    {
      name: 'minecraft',
      objects: [
        {
          name: 'cube_a',
          meshUrl: BUCKET_ROOT + 'accessories/mine01_1.glb',
        },
        {
          name: 'cube_b',
          meshUrl: BUCKET_ROOT + 'accessories/mine02_1.glb',
        },
        {
          name: 'cube_c',
          meshUrl: BUCKET_ROOT + 'accessories/mine03_1.glb',
        },
        {
          name: 'cube_d',
          meshUrl: BUCKET_ROOT + 'accessories/mine04_1.glb',
        },
      ],
    },
  ],
};
