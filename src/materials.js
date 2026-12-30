import { registerTexture } from './textureBudget.js';
import loadKtxMaps from './ktxMaps.js';
import approved from './ktxManifest.js';
import { craft } from './workshop.js';
import { resetRelief, streetWear } from './streetWear.js';
import { votiveFunctions, votiveLighting } from './votiveLights.js';
import { fireVisibility } from './fireShadows.js';
import { chamberLight } from './sanctuary.js';
import { volumeGLSL, galleryLight } from './radiance.js';
import springWater from './springs.js';
import * as THREE from 'three';
import { reflectionGLSL, floorLight } from './reflection.js';
import { lamplight } from './lamps.js';
import { ambientGLSL, shareSky } from './skylight.js';
import { vertex, vary, fragment, functions, relief, illumination } from './surfaces.js';

// 地坪的投影只屬於鋪面與大理石。金屬依舊讀取殿內環境探針。
const slabReflection = `
  #if !defined(METAL_CRAFT) && !defined(PORTICO_SILVER) && !defined(TREASURY_FINISH)
  ${floorLight}
  #endif
`;

const stoneSets = {
  pale: ['white_sandstone_blocks_02', 2.35],
  block: ['red_sandstone_wall', 4.8],
  rock: ['rock_wall_03', 5.3],
  polished: ['marble_rock_02', 1.87],
  floor: ['red_sandstone_pavement', 9.2, 'arm', 'disp'],
  flags: ['monastery_stone_floor', 9.7, 'arm', 'disp'],
  dressed: ['sandstone_cracks', 2.21, 'arm'],
  mineral: ['red_plaster_weathered', 5.35, 'arm'],
  alloy: ['rust_coarse_01', 14.4, 'arm'],
  lime: ['grey_plaster', 4.15],
  wood: ['rough_wood', 7.1],
  sand: ['sand_01', 3.5],
  grass: ['grass_ground', 5.2],
  leaf: ['aerial_grass_rock', 6.1],
};

// Albedo tint, scan, tile length, colour contrast, relief, roughness, metalness.
export const palette = {
  limestone: [0xdccfb8, 'dressed', 2.9, .66, .34],
  ashlar: [0xccb594, 'pale', 4.3, .98, .92],
  crepis: [0xd9ccba, 'polished', 2.74, .65, .24, .49],
  marble: [0xe5d9c3, 'polished', 3.08, .76, .23, .355],
  plaster: [0xf4e3c9, 'lime', 3.8, .62, .8],
  paving: [0xbfb2a1, 'floor', 3.8, .94, 1.04, .65],
  flagstone: [0xbfab92, 'flags', 4.5, .94, .66, .73],
  red: [0x9c5134, 'block', 4.9, .84, .76],
  dark: [0x454340, 'rock', 4.2, .85, .84],
  paint: [0x8d3927, 'mineral', 2.88, .93, 1.15, .56],
  bronze: [0xb68650, 'alloy', 1.92, .54, .46, .38, .8],
  copper: [0xbe7046, 'alloy', 4.1, .93, .71, .43, .75],
  tin: [0xc1c9cb, 'alloy', 3.82, .53, .52, .42, .69],
  ivory: [0xffedd0, 'polished', 2.11, .42, .119, .265, .17],
  oceanBlue: [0x1c567d, 'mineral', 1.88, .56, .32, .375, .27],
  argent: [0xdbe0e3, 'alloy', 2.97, .22, .086, .323, .827],
  silver: [0xe8e9eb, 'lime', 2.2, .28, .2, .29, .71],
  gold: [0xffc163, 'alloy', 1.42, .31, .27, .29, .88],
  teal: [0x376b62, 'mineral', 2, .8, .51, .57, .42],
  wood: [0x744226, 'wood', 2.04, .79, .53, .66],
  dockwood: [0x886042, 'wood', 1.73, .84, .76, .73],
  hemp: [0xc59765, 'lime', .29, .29, .28],
  ochreJar: [0xbe8157, 'mineral', .55, .58, .34, .62],
  wineJar: [0x9d4b32, 'mineral', .65, .54, .38, .58],
  roof: [0xa66048, 'mineral', 3.2, .62, .85],
  cloth: [0xf4d69c, 'lime', .86, .28, .46],
  indigo: [0x244667, 'lime', 1.2, .56, .46],
  sand: [0xc99157, 'sand', 11, .9, .84],
  grass: [0x848044, 'grass', 6.5, .8, .7],
  hedge: [0x576629, 'leaf', 2, .88, .79],
  rock: [0x918473, 'rock', 5, .92, .97],
  quay: [0xae9681, 'dressed', 2.19, .77, .55, .86],
  foundation: [0x7c6854, 'block', 6.8, .96, 1],
};

export async function loadMaterials(cover, progress, renderer) {
  const loader = new THREE.TextureLoader();
  const compressed = loadKtxMaps(renderer);
  const textures = {};
  const total = Object.values(stoneSets).reduce((count, entry) => count + entry.length, 2);
  const portico = loader.loadAsync('./light/portico.png').then((map) => {
    map.flipY = false;
    map.wrapT = THREE.RepeatWrapping;
    textures.portico = map;
    progress(total);
  });
  const workshop = loader.loadAsync('./textures/workshop.png').then((tex) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    textures.workshop = registerTexture(tex);
    progress(total);
  });
  await Promise.all([portico, workshop, ...Object.entries(stoneSets).map(async ([key, [id, , ...aux]]) => {
    const get = async (type) => {
      const name = `${id}_${type}`;
      // 原圖及資料圖集與 KTX2 平行載入。無支援或個別轉碼失敗時再取該張原圖。
      const native = approved.includes(name) && (await compressed).get(name);
      const tex = native || await loader.loadAsync(`./textures/${name}.jpg`);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = type === 'diff' ? 4 : type === 'nor_gl' ? 2 : 1;
      tex.colorSpace = type === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      progress(total);
      return registerTexture(tex);
    };
    textures[key] = await Promise.all(['diff', 'nor_gl', ...aux].map(get));
  })]);
  const mats = {};
  Object.entries(palette).forEach(([name, values]) => {
    const [color, id, scale, contrast, strength, roughness = .84, metalness = 0] = values;
    const [map, normalMap, arm, height] = textures[id];
    const patina = craft[name] === 5;
    const wear = { paint: .26, teal: .31, red: .26, plaster: .33, wood: .11, roof: .19 };
    const m = new THREE.MeshStandardMaterial({ color, map, normalMap, roughness, metalness });
    m.name = name;
    m.userData.zPrepass = true;
    m.userData.batchStone = m.id;
    // 快速材質與原版共用掃描圖的尺寸、亮度校正和對比，複製雕像材質時一併保留。
    m.userData.scan = [1 / scale, stoneSets[id][1], contrast];
    if (height) m.defines.STREET_PAVING = 1;
    else if (name === 'sand') m.defines.HIPPODROME_SAND = 1;
    else if (name === 'argent') m.defines.PORTICO_SILVER = 1;
    else if (craft[name] === 5 || craft[name] === 6) m.defines.METAL_CRAFT = 1;
    else {
      m.defines.STONE_CRAFT = 1;
      if (name === 'ashlar') m.defines.BONDED_ASHLAR = 1;
    }
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, cover);
      shader.uniforms.stoneGrain = { value: m.userData.harbor || textures.dressed[1] };
      // 銀柱不用銹蝕遮蔽圖，同一個材質槽留給柱廊四向光照。
      const silver = name === 'argent';
      shader.uniforms.cavities = { value: silver ? textures.portico : arm || map };
      shader.uniforms.displacement = { value: height || textures.workshop };
      shader.uniforms.bonded = { value: name === 'ashlar' };
      shader.uniforms.craft = { value: craft[name] || 0 };
      shader.uniforms.surface = {
        value: new THREE.Vector4(height ? .008 : 0, arm && !silver ? 1 : 0,
          name === 'marble' ? -1 : Number(patina), wear[name] || 0),
      };
      shader.uniforms.weather = { value: textures.rock[0] };

      shader.uniforms.substrate = {
        value: new THREE.Vector3(
          ({ limestone: 1, marble: .37, crepis: .54, ashlar: .87, quay: .82, dark: .83, red: .82, plaster: .67, paint: .52,
            paving: .57, flagstone: .78, roof: .5 })[name] || 0,
          Number(metalness > .6), m.userData.harbor ? -1 : Number(name === 'sand'),
        ),
      };
      shader.uniforms.finish = {
        value: new THREE.Vector4(1 / scale, stoneSets[id][1], contrast, strength),
      };
      shader.vertexShader = vary + shader.vertexShader.replace(
        '#include <project_vertex>', `${vertex}\n#include <project_vertex>`,
      );
      shader.fragmentShader = vary + volumeGLSL + reflectionGLSL + functions
        + fireVisibility + votiveFunctions + shader.fragmentShader
        .replace('void main() {', ambientGLSL + '\nvoid main() {')
        .replace('#include <map_fragment>', height ? fragment + streetWear : fragment)
        .replace('#include <normal_fragment_maps>', height ? relief + resetRelief : relief)
        .replace('#include <aomap_fragment>', illumination + galleryLight + lamplight + slabReflection + chamberLight + votiveLighting);
    };
    if (name === 'plaster') shareSky(m, cover);
    mats[name] = m;
  });
  mats.shadow = new THREE.MeshStandardMaterial({ color: 0x19130f, roughness: 1 });
  mats.shadow.userData.zPrepass = true;
  mats.pool = springWater(cover);
  return mats;
}
