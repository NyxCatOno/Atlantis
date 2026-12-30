import outerJoinery from './outerJoinery.js';
import * as THREE from 'three';
import landUse from './landUse.js';
import { seeded } from './builder.js';
import { streetHeight } from './hinterland.js';
import foothills, { forestShade } from './foothills.js';
import outerBranches from './outerBranches.js';
import canopy from './outerCrown.js';
import { groundPlan, masonry, streetside } from './outskirts.js';
import { outerDefences } from './seaDefences.js';
import { shadeTrees, landing, marketLane } from './coastalMarket.js';
import {
  neighbourhoodHeight, pitchedFaces, quarter, roofForms, roofType, streetHeightLimit, streetTradition,
} from './outerRoofs.js';
import splitHouse, { bendStreets, portico, retainLots, streetBend } from './outerHouses.js';
import { canvasThickness, dryingSlope, precincts } from './precincts.js';

export { landUse };
export const cityRadius = 6350;
const tau = Math.PI * 2;
const { smoothstep } = THREE.MathUtils;

// 遠處仍有各自的屋面和牆身。把屋簷、暗窗、百葉、瓦脊放在同一批繪製。
// 屋頂用頂點色指定坡度和向陽、背陽的瓦色。牆面往巷底逐漸變暗。
export function dwelling(profile, detail = false) {
  const terrace = !profile;
  const pos = [];
  const colors = [];
  const joints = [];
  const indices = [];
  const face = (points, tones, edges) => {
    const base = pos.length / 3;
    points.forEach((p, j) => {
      pos.push(...p);
      if (edges) joints.push(...edges[j]);
      else joints.push(0, 0, 0);
      colors.push(tones[j], tones[j], tones[j]);
    });
    indices.push(base, base + 1, base + 2);
    if (points.length === 4) indices.push(base, base + 2, base + 3);
  };
  const eaves = [[-.5, .84, .5], [.5, .84, .5], [.5, .84, -.5], [-.5, .84, -.5]];
  const rim = (p, f, y) => [p[0] * f, y, p[2] * f];
  eaves.forEach((a, i) => {
    const b = eaves[(i + 1) % 4];
    const size = detail ? .954 : 1;
    face([rim(a, size, 0), rim(b, size, 0), rim(b, size, .84), rim(a, size, .84)],
      [.2, .22, .91, .91]);
    if (detail) {
      face([rim(a, size, .806), rim(b, size, .806), rim(b, 1, .807), rim(a, 1, .807)],
        [.41, .41, .61, .61]);
      const lip = terrace ? .873 : .84;
      face([rim(a, 1, .807), rim(b, 1, .807), rim(b, 1, lip), rim(a, 1, lip)],
        [.42, .42, .91, .91]);
      if (terrace) {
        face([rim(a, 1, lip), rim(b, 1, lip), rim(b, .936, lip), rim(a, .936, lip)],
          [1.13, 1.13, 1.1, 1.1]);
        face([rim(b, .936, .84), rim(a, .936, .84), rim(a, .936, lip), rim(b, .936, lip)],
          [.43, .4, .74, .74]);
      }
    }
  });
  if (terrace) face(eaves, [.87, .97, 1.13, 1.02]);
  else pitchedFaces(profile, face);
  const geo = new THREE.BufferGeometry();
  geo.userData.form = profile?.kind ?? 'terrace';
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('roofJoints', new THREE.Float32BufferAttribute(joints, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// The upper room follows the house axes, including the small turn on an
// irregular plot. Keep its eaves inside the parapet on all four sides.
export function terraceRoom(x, z, width, depth, turn, custom = 0) {
  const fraction = (value) => value - Math.floor(value);
  const u = fraction(x * .613 + z * .709);
  const v = fraction(x * .224 - z * .347);
  // A long stair room can run across the back wall or sit over one end
  // of the front range, leaving an unbroken patch for drying cloth.
  const range = fraction(x * .457 - z * .541);
  let w = (.395 + .225 * v) * width;
  let d = (.47 + .285 * u) * depth;
  if (width > 14 && depth > 12) {
    if (custom > .04 && range < .23 + .54 * custom) {
      // Set back a whole upper floor over the load-bearing walls and
      // leave one continuous open terrace instead of a small stair hut.
      const acrossStreet = fraction(z * .775 - x * .392) < .43;
      w = (acrossStreet ? .47 + .21 * v : .754 + .145 * v) * width;
      d = (acrossStreet ? .743 + .144 * u : .481 + .199 * u) * depth;
    } else if (custom < -.07 && range > .79 + .52 * custom) {
      // A compact stair tower occupies just one corner on older streets.
      w = Math.min(6.8, (.331 + .104 * v) * width);
      d = Math.min(7.1, (.363 + .103 * u) * depth);
    } else if (range < .34) {
      w = (.63 + .21 * v) * width;
      d = (.31 + .1 * u) * depth;
    } else if (range > .73) {
      w = (.29 + .09 * v) * width;
      d = (.68 + .145 * u) * depth;
    }
  }
  const along = (u < .5 ? -1 : 1) * (.462 * width - w / 2) * (.54 + .46 * v);
  const across = (v < .5 ? -1 : 1) * (.462 * depth - d / 2) * (.23 + .77 * u);
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const tall = d > w * 1.17;
  return {
    x: x + c * along + s * across,
    z: z - s * along + c * across,
    w: tall ? d : w, d: tall ? w : d,
    angle: tall ? turn + Math.PI / 2 : turn,
  };
}

// 依街廓分批裁切，外圈只給空中和外港相機看，不參與城內碰撞與室內反射。
export default function outerCity(scene, mats, terrain, cache) {
  const saved = cache?.saved?.suburbs;
  let records = cache?.draft ? [] : null;
  const random = seeded(saved?.random ?? 32035);
  const near = outerBranches(scene);
  const wind = seeded(saved?.wind ?? 27114);
  const terrace = dwelling(null);
  const joinery = outerJoinery(scene, mats, true);
  const ornament = new Map([[terrace, dwelling(null, true)]]);
  const { tex, mark, height, field, paths } = groundPlan(saved?.streets.slice());
  const wall = streetside(mats, tex);
  const { geometry: foliage, material: green, depth: treeDepth } = canopy(tex);
  const body = new THREE.BoxGeometry();
  const rock = masonry(mats);
  const tiles = [0x9c543c, 0x764332, 0xab6748, 0xb9714d, 0xaf6849, 0x9a5138, 0x894330, 0xb85e41];
  const plaster = [0xb3987b, 0xcbb192, 0xc3b19e, 0xa48a70, 0xd8c5a0, 0x9f7660];
  const leaf = seeded(saved?.leaf ?? 45793);
  const leaves = [0x617342, 0x536543, 0x81905a, 0x5c704b, 0x84894b, 0x8c995e, 0x626f42];
  const needles = [0x364f37, 0x43563c, 0x536339, 0x4e6743, 0x495935];
  const choose = (palette) => palette[Math.floor(random() * palette.length)];
  const meshes = [];
  const square = [];
  const trunks = saved?.trunks ?? [];
  const districtTrees = [];
  const matrix = new THREE.Matrix4();
  const rake = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const tint = new THREE.Color();
  const fired = new THREE.Color(0x713627);
  const salt = new THREE.Color(0xc59473);
  const soil = new THREE.Color(0x785846);
  const chalk = new THREE.Color(0xe0ccad);
  const umber = new THREE.Color(0x9e7358);
  const shade = () => .76 + random() * .39;
  function place(data, x, z, h, turn, w, d, color, height = 12, upper = false, tone = shade()) {
    // 以色調的正負標示露臺增建層，頂點著色器讀回絕對值，保留同一批次與屋色。
    data.push(x, height, z, h, turn, w, d, color, upper ? -tone : tone);
  }
  function flush(data, geometry, material, label, far, forest = false, windEnd = data.length, roof) {
    if (data.length === 0) return;
    const batch = new THREE.InstancedMesh(geometry, material, data.length / 9);
    let drawn = 0;
    for (let k = 0; k < data.length; k += 9) {
      matrix.makeRotationY(geometry === foliage && k < windEnd ? wind() * tau : data[k + 4]);
      if (geometry === foliage && !forest && joinery.insideWall(data[k], data[k + 2])) continue;
      v.set(data[k + 5], data[k + 3], data[k + 6]);
      if (material === rock && v.y === canvasThickness) {
        const slope = dryingSlope(data[k], data[k + 2]);
        matrix.multiply(rake.makeRotationZ(Math.atan(slope)));
        v.x *= Math.hypot(1, slope);
      }
      matrix.scale(v);
      matrix.setPosition(data[k], data[k + 1], data[k + 2]);
      batch.setMatrixAt(drawn, matrix);
      tint.setHex(data[k + 7]);
      if (material === wall) {
        const district = quarter(data[k], data[k + 2]);
        if (geometry === terrace) {
          tint.lerp(district > 0 ? umber : chalk, Math.abs(district) * .76);
        } else {
          const weathered = Math.sin(data[k] * .124 + data[k + 2] * .37);
          const source = district > 0 ? fired : salt;
          tint.lerp(source, Math.min(.74, .14 + Math.abs(district) * .78));
          if (weathered < -.52) tint.lerp(soil, .61);
        }
      }
      batch.setColorAt(drawn, tint.multiplyScalar(data[k + 8]));
      drawn += 1;
    }
    batch.count = drawn;
    if (!drawn) return;
    if (records) {
      records.push({
        label, far, forest, roof, count: drawn,
        matrices: batch.instanceMatrix.array,
        colors: batch.instanceColor.array,
      });
    }
    attach(batch, label, far, forest, data === square);
    return batch;
  }

  // 重播仍逐批註冊門窗、碰撞和枝葉，視點專用的明細和陰影判斷一律重建。
  function attach(batch, label, far, forest, market = false) {
    const { geometry, material } = batch;
    if (geometry === foliage) {
      batch.userData.outerCrown = true;
      batch.customDepthMaterial = treeDepth;
      near.add(batch, market);
    }
    if (material === wall) joinery.register(batch, geometry === terrace);
    batch.name = label;
    batch.userData.suburb = true;
    batch.userData.simple = geometry;
    if (forest) batch.userData.forest = batch.count;
    batch.matrixAutoUpdate = false;
    batch.castShadow = !far;
    batch.receiveShadow = !far && geometry !== foliage;
    if (far && (material === wall || (geometry === foliage && !forest))) {
      batch.userData.localSun = true;
    }
    batch.computeBoundingSphere();
    scene.add(batch);
    meshes.push(batch);
  }

  // 林帶與屋舍分別取樣，變更樹種不改變原來的街道。運河兩岸保留牽船道。
  function plant(data, x, z, h, w, tall, paved = false) {
    const radius = Math.hypot(x, z);
    if (radius < 1750 || radius > cityRadius - 18 || (z > 0 && Math.abs(x) < 28 + w)) return;
    if (marketLane(x, z, 2)) trunks.push({ x, z, radius: paved ? 1.57 : Math.max(.22, .078 * w) });
    const tones = tall ? needles : leaves;
    const color = tones[Math.floor(leaf() * tones.length)];
    const exposure = .096 * Math.sin(x * .028 + .022 * z) + .18 * Math.cos(z * .031 - x * .014);
    const bend = .92 + .12 * Math.sin(x * .187 + z * .293);
    data.push(x, streetHeight(x, z) - .6, z, h * bend, 0, w, w, color, .8 + leaf() * .33 + exposure);
    mark(x, z, w * .94, !paved);
    height(x, z, 1.51 * w, 1.51 * w, 0, h * .72, true);
  }

  // 不同尺度的次幹道沿街區延伸。離港漸遠後，庭院、果園與高地逐漸取代密集民居。
  function district(start, end, sector, count) {
    const far = start > 2800;
    const houses = [];
    const roofs = [];
    const parcels = [];
    const halls = [];
    const trees = [];
    const stone = [];
    const grove = (x, z, r, park = false, lane = false) => {
      const tall = random() < (lane ? .49 : .29);
      const vigor = .88 + .32 * random();
      const angle = random() * tau;
      const reach = 4 + random() * 5;
      const r1 = r * (.83 + random() * .33);
      const h = Math.min(tall ? 32 : 26, r1 * (tall ? 3.08 : 1.98) * vigor + 3.4);
      const w = h * (tall ? .10 + .078 * leaf() : .37 + .163 * leaf());
      const radius = park ? reach * 1.36 : 0;
      const px = x + Math.cos(angle) * radius;
      const pz = z + Math.sin(angle) * radius;
      plant(trees, px, pz, h, w, tall);
      if (lane) return;
      const count = park ? 2 + Math.floor(leaf() * 3) : 1 + Math.floor(leaf() * 2);
      for (let j = 0; j < count; j += 1) {
        const a = angle + 2.4 * j;
        const size = (park ? 6.6 : 5.1) + leaf() * (park ? 13 : 6);
        const band = w * (.64 + leaf() * .57) + 2.6;
        const slim = leaf() < .23;
        plant(trees, px + Math.cos(a) * band, pz + Math.sin(a) * band,
          size * (slim ? 1.52 : 1), size * (slim ? .21 : .49), slim);
      }
    };
    const span = tau / count;
    const rows = Math.max(1, Math.round((end - start) / (108 + start * .015)));
    for (let j = 0; j < rows; j += 1) {
      const blockDepth = (end - start) / rows;
      const r = start + (j + .5) * blockDepth;
      const gradient = THREE.MathUtils.smoothstep(r, 1930, 5970);
      const shore = 1 - THREE.MathUtils.smoothstep(r, 1750, 2380);
      const districtSize = 106 + gradient * 102;
      const blocks = Math.round(span * r / (districtSize * (.92 + .43 * random())));
      const blockWidth = span * r / blocks;
      const avenue = 5 + (j === 0 ? 10 : 0);
      for (let i = 0; i < blocks; i += 1) {
        const a = span * (sector + (i + .5) / blocks);
        const s = Math.sin(a);
        const c = Math.cos(a);
        const red = choose(tiles);
        const stoneType = choose(plaster);
        const estate = random();
        const density = Math.sin(13 * a + .0017 * r) * Math.cos(.004 * r - a * 5);
        const drift = Math.sin(a * 32 - r * .0021);
        const pitch = (22 + 15 * gradient + 3.6 * shore) * (.85 + .34 * random() + .09 * density);
        const cols = Math.max(2, Math.round(blockWidth / pitch));
        const levels = Math.max(2, Math.round(blockDepth / pitch));
        const north = Math.sin(a * 3 + r * .0037);
        const roadway = i === 0 ? 14 + 8 * gradient : 5.2;
        const dx = (blockWidth - roadway) / cols;
        const dz = (blockDepth - avenue) / levels;
        const high = 10 + random() * 6 + gradient * 3 - density * 2.4 - shore * 2.25;
        const offset = .14 * drift + (random() - .5) * (.29 + .14 * shore);
        const block = landUse(s * r, c * r);
        const park = estate < .028 + .017 * density;
        const hall = block.density > .68 && block.street > 55 && !block.plaza
          && estate > .921 && (c < 0 || Math.abs(s * r) > districtSize);
        const flats = .38 + .19 * north - .17 * gradient + .15 * shore;
        // 選定若干相連街段種行道樹。依坡向、街廓留缺口，轉彎時密度逐漸變化。
        const boulevard = .59 * Math.cos(a * 14 + j * .62) + .41 * drift + .32 * leaf();
        if ((block.density > .56 && boulevard > .56) || hall) {
          const radial = i === 0 || leaf() < .44;
          const extent = radial ? blockDepth : blockWidth;
          const slim = leaf() < .24;
          const maturity = leaf() * 6 + (slim ? 18 : 13);
          for (let t = -extent * .44; t < extent * .43; t += 11 + leaf() * 9) {
            if (leaf() < .17) continue;
            const side = radial ? -blockWidth * .5 : t;
            const along = radial ? t : blockDepth * .5;
            const x = s * (r + along) + c * side;
            const z = c * (r + along) - s * side;
            const h = maturity * (.8 + .47 * leaf());
            plant(trees, x, z, h, h * (slim ? .13 : .412), slim);
          }
        }
        if (hall) {
          const x = s * r;
          const z = c * r;
          const y = streetHeight(x, z);
          const { w, d, cornice, caps } = portico(x, z);
          halls.push({ x, z, w: w * .5 + 5, d: d * .5 + 6.5, c, s });
          const shaft = cornice - 4.2;
          mark(x, z, w / 2);
          place(stone, x, z, 7, a, w + 10, d + 13, 0xc8b393, y - .12);
          place(stone, x, z, shaft, a, w - 12, d - 11, 0x573229, y + 3 + shaft / 2);
          place(stone, x, z, 1.8, a, w + 2, d + 1, 0xcdb795, y + cornice - .9);
          const tone = shade();
          for (const cap of caps) {
            const px = x + c * cap.u + s * cap.v;
            const pz = z - s * cap.u + c * cap.v;
            const yaw = cap.across ? a + Math.PI / 2 : a;
            place(houses, px, pz, cap.h, yaw, cap.w, cap.d, red, y + cornice - .12, true, tone);
            height(px, pz, cap.w, cap.d, yaw, cornice + .89 * cap.h);
          }
          for (let l = -5; l <= 5; l += 1) {
            [-1, 1].forEach((side) => {
              const u = l * (w - 8) / 10;
              const v = side * (d - 5) / 2;
              place(stone, x + c * u + s * v, z - s * u + c * v,
                shaft, a, 2.6, 2.6, 0xe9d7af, y + 3 + shaft / 2);
            });
          }
        }
        for (let u = 0; u < cols; u += 1) {
          for (let k = 0; k < levels; k += 1) {
            const l = (u + .5 - cols / 2 + (random() - .5) * .22) * dx;
            const d = (k + .5 - levels / 2 + (random() - .5) * .25) * dz
              + 2.6 * Math.sin(l * .044 + drift);
            // 在港口背街挪動整段巷道，路肩和院落跟著轉彎。靠近
            // 運河或柱廊時回到原有地界，首排向後讓出臨港步道。
            const meander = hall ? 0 : shore * (c < 0 ? 1 : smoothstep(Math.abs(s * r), 125, 315));
            const lane = l + meander * 4.4 * Math.sin(.033 * d + drift) * Math.cos(l / blockWidth * Math.PI);
            const setback = meander * 5.6 * Math.sin(l * .028 + north) * Math.cos(d / blockDepth * Math.PI);
            const radius = Math.max(1775, r + d + setback);
            const x = s * radius + c * lane;
            const z = c * radius - s * lane;
            if (z > 0 && Math.abs(x) < 32 + dx * .52) continue;
            if (hall && Math.abs(l) < 42 + dx * .29 && Math.abs(d) < 27 + dz * .29) continue;
            const use = landUse(x, z);
            const clearance = 6.5 + .45 * Math.max(dx, dz);
            if (use.plaza || use.street < clearance) continue;
            if (random() > use.density) {
              const spread = Math.max(dx, dz);
              field(x, z, Math.min(spread * 1.31, use.street - 5));
              const woods = smoothstep(use.woodland, -.05, .43);
              if (random() < .047 + .75 * woods && use.street > 26) {
                const size = 4.5 + woods * 4 + random() * 4;
                grove(x, z, size, woods > .34);
              }
              continue;
            }
            if (park || random() < .074 + .057 * gradient) {
              const size = 4 + random() * (park ? 8.1 : 4.6);
              grove(x, z, size, park);
              if (park) {
                grove(x + dx * .32, z + dz * .28, size * .63, true, true);
                if (random() < .72) grove(x + dx * .21, z - dz * .32, size * .87, true, true);
              }
              continue;
            }
            const beginHouse = houses.length;
            const beginRoof = roofs.length;
            const scale = .916 - .19 * (1 - use.density) - .048 * meander;
            const historic = marketLane(x, z, 30);
            const turn = a + offset + (random() - .5) * (historic ? .41 : .28);
            const w = dx * (.64 + .25 * random() + .042 * shore) * scale;
            const depth = dz * (.53 + .32 * random() + .043 * shore) * scale;
            const original = high * (.52 + 1.05 * random()) + .89;
            const district = quarter(x, z);
            const tradition = streetTradition(x, z);
            const level = neighbourhoodHeight(x, z, original, district, tradition);
            // Keep tall ranges on the wider, busier streets. Narrow cottages
            // and houses on the edge of a grove have a lower roofline.
            const h = historic ? original
              : streetHeightLimit(x, z, level, Math.min(w, depth), use, tradition);
            // Keep the old plot decision to consume exactly the same
            // sequence for its annexe, tree and all following parcels.
            const originalFlat = random() < flats;
            const breeze = Math.sin(x * .9174 + z * .369);
            const hue = random() < .52 ? red : choose(tiles);
            const lime = random() < .43 ? stoneType : choose(plaster);
            const y = streetHeight(x, z);
            const tone = shade();
            const upper = originalFlat && random() < .58;
            const tiled = !historic && !upper && breeze < -.97 - .5 * tradition;
            const deck = !historic && breeze > 1.01 + district * .19 - .66 * tradition;
            const flat = (originalFlat && !tiled) || deck;
            const wing = !upper && random() < .21 + .22 * (1 - gradient)
              ? { flat: random() < .5, side: random() < .5 ? -1 : 1, tone: shade() } : null;
            const ranges = (!historic || wing) && !upper
              && splitHouse(x, z, w, depth, h, turn, flat, wing);
            if (ranges) {
              for (const [index, part] of ranges.entries()) {
                const value = index === 0 ? tone : wing?.tone ?? .89 + .15 * district;
                const base = streetHeight(part.x, part.z) - 1.21;
                place(part.flat ? roofs : houses, part.x, part.z, part.h, part.angle,
                  part.w, part.d, part.flat ? lime : hue, base, false, value);
              }
            } else {
              const main = h / (flat ? .84 : 1);
              place(flat ? roofs : houses, x, z, main, turn, w, depth, flat ? lime : hue, y - 1.21, false, tone);
            }
            if (upper) {
              // Keep the same random draws for following lots. A run of
              // stepped upper storeys follows a street across sector edges.
              const custom = historic ? 0 : .58 * district + .42 * tradition;
              const loft = random() > .74 - .26 * custom;
              const cap = random() < .045 ? h * .85 + 12 : 3.7 + 2.57 * random();
              const room = terraceRoom(x, z, w, depth, turn, custom);
              const broad = room.w * room.d > .34 * w * depth;
              const profile = broad && custom > 0 ? 1.08 + .35 * custom : 1;
              const roomHeight = Math.min(cap * profile, Math.max(6.27, Math.min(room.w, room.d) * 1.23));
              place(loft ? roofs : houses, room.x, room.z, roomHeight,
                room.angle, room.w, room.d, loft ? lime : hue, y + h - 1.36, true);
            } else if (!ranges && !wing && flat && !originalFlat && breeze > .89) {
              // A small off-centre utility room on the added sun terrace.
              const room = terraceRoom(x, z, w, depth, turn, district);
              const cap = 3.93 + 1.47 * Math.abs(Math.sin(x * 1.03 - z * .371));
              place(houses, room.x, room.z, cap, room.angle, room.w, room.d,
                hue, y + h - 1.36, true, .94 + district * .13);
            }
            const parts = [];
            for (let p = beginHouse; p < houses.length; p += 9) parts.push({ data: houses, i: p, flat: false });
            for (let p = beginRoof; p < roofs.length; p += 9) parts.push({ data: roofs, i: p, flat: true });
            const flank = Math.min((i + .5) * blockWidth + lane, (blocks - i - .5) * blockWidth - lane);
            let bend;
            if (Math.min(flank, radius - start, end - radius) > 17) {
              const candidate = streetBend(x, z, use.street - clearance);
              if (candidate.yaw && (use.street > 83 || !landUse(candidate.x, candidate.z).plaza)) {
                bend = candidate;
              }
            }
            parcels.push({ x, z, bend, parts });
            if (random() < .23 + .11 * drift + .28 * shore) {
              grove(x + c * w * .56, z - s * w * .56, 3.62 + random() * 3.83, false, true);
            }
          }
        }
      }
    }
    const windEnd = trees.length;
    const centre = (sector + .5) * span;
    bendStreets(parcels, mark, height, (wall) => {
      const { x, z, w, d, c, s } = wall;
      const edge = Math.hypot(w, d);
      const radius = Math.hypot(x, z);
      if (radius < start + edge || radius > end - edge) return false;
      if (z > 0 && Math.abs(x) < 28.01 + w * Math.abs(c) + d * Math.abs(s)) return false;
      const delta = Math.atan2(x, z) - centre;
      const angle = Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)));
      if (radius * (.5 * span - angle) < edge) return false;
      const use = landUse(x, z);
      if (use.plaza || use.street < edge + 6) return false;
      if (use.street > 90 + edge) return true;
      for (const u of [-w, w]) {
        for (const v of [-d, d]) {
          const corner = landUse(x + c * u + s * v, z - s * u + c * v);
          if (corner.street < 6 || corner.plaza) return false;
        }
      }
      return true;
    }, halls);
    retainLots(parcels, houses, roofs);
    precincts(houses, roofs, stone, trees, {
      mark, height, start, end, sector, count, landUse,
      onCourt(x, z, flank) {
        if (records) records.push({ court: [x, z, flank] });
        joinery.onCourt(x, z, flank);
      },
    });
    // Roof groups share the original material and transform layout. Pick a
    // profile only after placing neighbours so no random stream is consumed.
    const forms = roofForms(sector, start / 1000);
    const types = forms.map(() => []);
    for (let k = 0; k < houses.length; k += 9) {
      const x = houses[k];
      const z = houses[k + 2];
      const type = roofType(x, z, houses[k + 5], houses[k + 6], houses[k + 3], quarter(x, z));
      for (let n = k; n < k + 9; n += 1) types[type].push(houses[n]);
    }
    forms.forEach((profile, i) => {
      if (!types[i].length) return;
      const shape = dwelling(profile);
      ornament.set(shape, dwelling(profile, true));
      flush(types[i], shape, wall, '外城里坊', far, false, types[i].length, [sector, start, i]);
    });
    const decks = flush(roofs, terrace, wall, '外城露臺', far);
    // Keep loose textiles off terraces with a stair room. The negative
    // green channel retires with the batch and survives a cached replay.
    if (decks) {
      for (const { x, z, parts } of parcels) {
        if (marketLane(x, z, 30) || parts.some(({ data, i }) => data[i + 8] < 0)) continue;
        for (const { i, flat } of parts) {
          if (flat) decks.instanceColor.array[i / 3 + 1] *= -1;
        }
      }
    }
    districtTrees.push({ trees, far, windEnd });
    flush(stone, body, rock, '外城柱廊', far);
  }
  let woodland;
  if (saved) {
    for (const entry of saved.records) {
      if (entry.court) {
        joinery.onCourt(...entry.court);
        continue;
      }
      const { roof, label, matrices, colors, count, far, forest } = entry;
      let geometry = foliage;
      let material = green;
      if (roof) {
        const [sector, start, slot] = roof;
        const profile = roofForms(sector, start / 1000)[slot];
        geometry = dwelling(profile);
        ornament.set(geometry, dwelling(profile, true));
        material = wall;
      } else if (label === '外城露臺') {
        geometry = terrace;
        material = wall;
      } else if (label === '外城柱廊') {
        geometry = body;
        material = rock;
      }
      const batch = new THREE.InstancedMesh(geometry, material, matrices.length / 16);
      batch.instanceMatrix.array.set(matrices);
      batch.instanceColor = new THREE.InstancedBufferAttribute(colors.slice(), 3);
      batch.count = count;
      attach(batch, label, far, forest);
    }
    woodland = forestShade(terrain, saved.shade.slice());
  } else {
    const rings = [1750, 2810, 4310, cityRadius - 36];
    for (let i = 0; i < 20; i += 1) {
      for (let j = 1; j < rings.length; j += 1) {
        district(rings[j - 1], rings[j], i, 20);
      }
    }
    // Houses on the opposite side of a sector boundary are now registered.
    // Submit the foliage in its original order, consuming the same wind field.
    for (const { trees, far, windEnd } of districtTrees) {
      flush(trees, foliage, green, '外城樹冠', far, false, windEnd);
    }
    districtTrees.length = 0;

    // 堤岸上的松柏與無花果樹遮蔽日照，避開橋頭及外牆門樓。
    for (let start = 1764; start < cityRadius - 95; start += 900) {
      const towpath = [];
      [-1, 1].forEach((side) => {
        const end = Math.min(start + 900, cityRadius - 80);
        for (let z = start; z < end; z += 9 + leaf() * 10) {
          const avenue = Math.cos(z * .026 + side) + Math.sin(z * .012 - side);
          if (avenue < -.84 || leaf() < .086) continue;
          const slim = avenue > 1 || leaf() < .21;
          const h = slim ? 15 + leaf() * 12 : 11 + leaf() * 9;
          plant(towpath, (37.6 + leaf() * 3) * side, z, h, h * (slim ? .123 : .437), slim);
          if (leaf() < .48) {
            plant(towpath, 35.5 * side, z + 4.5, 7.8, 3.2, false);
            for (let j = 0; j < 4; j += 1) {
              const size = 1.9 + 2.7 * leaf();
              plant(towpath, (33.6 + 3.8 * leaf()) * side, z + j * 2.5,
                size, size * (.45 + .22 * leaf()), false);
            }
          }
        }
      });
      flush(towpath, foliage, green, '運河林蔭', start > 2800);
    }

    paths();
    if (terrain) {
      woodland = foothills(terrain, (data) => flush(data, foliage, green, '山麓森林', true, true));
    }
    if (records && woodland) {
      // 保存城牆與市集植栽即將使用的亂數位置。地圖記錄的是最後補植完的像素。
      cache.draft.suburbs = {
        records, trunks: trunks.slice(), streets: tex.image.data, shade: woodland.image.data,
        random: random.state(), wind: wind.state(), leaf: leaf.state(),
      };
      records = null;
    }
  }

  outerDefences(cityRadius, mats, place, flush, ornament);
  // Use the existing branch and canopy LODs. Plant after the rest of the
  // landscape to leave the random sequence of every district undisturbed.
  for (const [x, z, h, w] of shadeTrees) plant(square, x, z, h, w, false, true);
  flush(square, foliage, green, '外城樹冠', true);
  mark(landing.x, landing.z, 2.9);
  scene.userData.indexMarket = (box, round) => {
    for (const { x, z, radius } of trunks) round(x, z, radius);
    joinery.indexMarket(box, round);
  };
  const eye = new THREE.Vector3();
  const frustum = new THREE.Frustum();
  const projView = new THREE.Matrix4();
  const update = (position, quality = 100, camera, sealed = false) => {
    const fast = camera?.userData?.quality?.performance === true;
    const trees = fast ? 0 : camera?.userData?.quality?.canopy;
    if (!sealed || trees === 0) near.update(position, trees ?? quality, trees === 0);
    if (sealed) {
      for (let i = 0; i < meshes.length; i += 1) meshes[i].visible = false;
      return;
    }
    const detailRange = fast ? 0 : Math.min(426, 148 + 4.4 * quality);
    joinery.update(position, fast);
    eye.set(position.x, 16, position.z);
    const height = Math.max(0, position.y - 23);
    const reach = fast ? Math.min(3800, 255 + height * 12) : 420 + height * 54;
    let planes = null;
    if (camera) {
      projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projView);
      planes = frustum.planes;
    }
    meshes.forEach((mesh) => {
      const sphere = mesh.boundingSphere;
      const distance = sphere.distanceToPoint(eye);
      // 山麓從低處只看得到遠方的稜線。依觀察高度和距離逐漸補回整片森林。
      const { forest } = mesh.userData;
      if (forest) {
        const detail = THREE.MathUtils.smoothstep(position.y, 24, 198);
        const far = THREE.MathUtils.smoothstep(distance, 2200, 4900);
        mesh.count = Math.ceil(forest * (fast ? .1 : 1 - .79 * (1 - detail) * far));
      }
      let visible = Boolean(forest) || distance < reach + (mesh.material === green ? 430 : 0);
      // 僅以左右及前後四個裁切面剔除，保留上方山嶺在水面鏡射中的完整輪廓。
      if (visible && planes && distance > 180) {
        const guard = -(sphere.radius + 45);
        if (planes[0].distanceToPoint(sphere.center) < guard
          || planes[1].distanceToPoint(sphere.center) < guard
          || (fast && (planes[2].distanceToPoint(sphere.center) < guard
            || planes[3].distanceToPoint(sphere.center) < guard))
          || planes[4].distanceToPoint(sphere.center) < guard
          || planes[5].distanceToPoint(sphere.center) < guard) {
          visible = false;
        }
      }
      mesh.visible = visible;
      if (!visible) return;
      const { simple } = mesh.userData;
      if (ornament.has(simple)) {
        mesh.geometry = position.y < 290 && distance < detailRange ? ornament.get(simple) : simple;
      }
      // 外城遠處仍由地表高度圖投影。靠近郊區時才把當地屋舍與行道樹納入日光深度圖。
      if (mesh.userData.localSun) {
        mesh.castShadow = distance < 580 && position.y < 324;
        mesh.receiveShadow = mesh.castShadow && simple !== foliage;
      }
    });
  };
  update.streets = tex;
  update.woodland = woodland;
  return update;
}
