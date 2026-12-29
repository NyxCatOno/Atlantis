import balconyGoods from './balconyGoods.js';
import * as THREE from 'three';
import blockLibrary from './chamfer.js';
import { workshop } from './streetWorkshop.js';
import { coastalMarket, landing, marketLane } from './coastalMarket.js';
import { dryingFrame, streetTradition } from './outerRoofs.js';

const { abs, cos, sin, floor, fround, PI, hypot, min, max } = Math;
const fract = (x) => x - floor(x);
const sides = [-1, 1];
const width = 96;
const key = (i, j) => i + 512 * j;
const trim = blockLibrary()(.65, .64, .62, .024);

// 和街屋 shader 共用浮點精度及格間尺寸。地面層的門從沉入地形的部分上方開始，
// 露臺增建的房間則不設外門。
export function openings(w, h, sx, sz, front, upper, aperture, side = 0, tradition = 0) {
  const hue = fract(sx * 2.49 + sz * 1.72);
  const family = fract(sx * 18.07 + sz * 7.51);
  const service = side === 2 || (side === 3 && sx < .67);
  const pitchWidth = 3.34 + sz * 2.68 + (service ? 2.31 : 0) - .51 * tradition;
  const ground = max(1, floor(w / pitchWidth + .58));
  const rows = max(1, floor(h / (4.96 + hue * 1.51) + .58));
  const entry = floor(ground * (.23 + family * .54));
  const sunk = upper ? 0 : min(1.21, .22 * h);
  const tier = (h * .84 - sunk) / rows;
  // A rebuilt upper range can span several old ground-floor bays, or
  // support a lighter, closer set of posts. Match streetside in outskirts.
  const craft = fract(.271 * side + 4.97 * sx + 9.73 * sz);
  const rebuilt = tradition !== 0 && !upper && w >= 10.5 && rows > 1;
  const closer = !service && craft >= .63;
  const course = tradition !== 0 ? .175 + .354 * craft : .317;
  for (let j = 0; j < rows; j += 1) {
    const gallery = tradition !== 0 && !service && !upper && j > 0 && j === rows - 1 && w >= 10.5
      && family < .31 + .2 * tradition && (front || side === 1);
    let cols = ground;
    if (rebuilt && j === rows - 1) {
      if (closer || gallery) cols = min(ground + 1, floor(w / 2.95));
      else if (ground > 2 && craft < .43) cols -= 1;
    }
    const pitch = w / cols;
    for (let i = 0; i < cols; i += 1) {
      const door = !upper && front && i === entry && !j;
      const bay = fract(i * course + j * .743 + sx + side * .237);
      const store = !upper && !j && !door;
      if (!door && !gallery && bay < (store ? .25 : .08) + (service ? .29 : 0)) continue;
      // The return stair has staggered lights along a single outside pier.
      const stair = rebuilt && !gallery && !door && craft < .53 && cols >= 3
        && i === (sz > .5 ? cols - 1 : 0);
      const slit = (store && family >= .4) || (service && bay < .71) || stair;
      const paired = !store && !door && !slit && family < .43 && bay > .19 && !gallery;
      const narrow = !store && !door && family > .66 && bay < .78;
      let r = .108 + .076 * sx;
      let dy = .133 + .096 * sz;
      if (gallery) {
        const corner = i === 0 || i === cols - 1;
        const clearance = .5 - (.023 * w + .12) / pitch;
        r = min(.354 + .032 * sx, corner ? clearance : .5);
        dy = .307;
      } else if (door) r = min(.231, max(.147, .98 / pitch));
      else if (slit) { r = .073; dy = .087; }
      else if (paired) { r = .241 + .041 * sx; dy *= .91; }
      else if (narrow) { r *= .72; dy = min(.226, dy * 1.12); }
      // Match the shifted window coordinates on the distant facade.
      const dx = door || gallery ? 0 : (bay - .5) * .137 + (family - .5) * .046;
      let dySill = door || gallery ? 0 : (bay - .5) * .053;
      if (stair) dySill -= .236;
      const x = ((i + .5 + dx) / cols - .5) * w;
      const y = sunk + (j + .5 + (slit ? .082 : 0) + dySill) * tier;
      const top = min(.805 * h, y + tier * (dy + (door ? .024 : 0)));
      const low = door ? sunk : y - tier * dy;
      if (abs(x) + pitch * r + .1 < .477 * w && top > low + .15) {
        aperture(x, low, top, pitch * r, door, slit, bay, j, family, paired, gallery);
      }
    }
  }
}

// 每戶沿用原地塊、轉角和窗洞，不改動平面佈局。烘乾的木料、石條各佔一次繪製。
function fitOut(home, eye, wood, stone, goods, nearby) {
  const { batch, index, flat, distance } = home;
  const m = batch.instanceMatrix.array;
  const k = index * 16;
  const x = m[k + 12];
  const y = m[k + 13];
  const z = m[k + 14];
  const h = m[k + 5];
  const w = hypot(m[k], m[k + 2]);
  const d = hypot(m[k + 8], m[k + 10]);
  const angle = Math.atan2(m[k + 8], m[k + 10]);
  const sx = fract(fround(x * fround(.361)));
  const sz = fract(fround(z * fround(.812)));
  const hue = fract(sx * 2.49 + sz * 1.72);
  const rows = max(1, floor(h / (4.96 + hue * 1.51) + .58));
  const tier = (h * .84 - min(1.21, .22 * h)) / rows;
  const upper = batch.instanceColor.array[index * 3] < 0;
  const historic = marketLane(x, z, 30);
  const tradition = historic ? 0 : streetTradition(x, z);
  // Match the change of render in streetside. The earlier wall plates
  // remain visible under some (but not all) later storeys.
  const refit = fract(sx * 4.97 + sz * 9.73);
  const shop = fract(sx * 5.61 + sz * 2.95);
  const oldFloors = rows - 1 - floor(shop * .53 * (rows - 1));
  const plate = 1.21 + (oldFloors + .062) * tier;
  const extended = !upper && rows > 1 && refit > .55;
  const fine = distance < 63;
  const medium = distance < 119;
  const dark = 0x704126;
  const beam = 0x976043;
  const pale = 0xb6a48e;
  const base = 0x978575;
  if (flat && !upper && distance < 132) {
    dryingFrame({ x, y, z, w, d, h, angle, sx, sz, distance, batch, index }, nearby, wood, goods);
  }
  for (let side = 0; side < 4; side += 1) {
    const turn = angle + side * PI / 2;
    const span = side % 2 ? d : w;
    const depth = side % 2 ? w : d;
    const s = sin(turn);
    const c = cos(turn);
    const edge = .477 * depth;
    // 背向且離攝影機遠的面不需再作木窗，近處保留以承接日照投影。
    if (!fine && (eye.x - x) * s + (eye.z - z) * c < edge - 1) continue;
    function prop(put, u, v, offset, ...args) {
      const p = edge + offset;
      put(x + c * u + s * p, y + v, z - s * u + c * p, turn, ...args);
    }
    function part(layer, u, v, offset, a, b, e, tint, pitch = 0) {
      prop(layer, u, v, offset, pitch, a, b, e, tint);
    }
    if (flat) {
      part(stone, 0, h * .873, .007 * depth, span, .13, depth * .033, pale);
    } else {
      part(wood, 0, h * .806, .012 * depth, span * .981, .173, .025 * depth, dark);
      if (medium) {
        const braces = Math.ceil(span / 1.13);
        for (let n = 0; n < braces; n += 1) {
          const offset = (n + .5 - braces / 2) * .95 * span / braces;
          part(wood, offset, h * .806 - .164, depth * .011, .159, .185, .026 * depth, beam);
        }
      }
    }
    if (!upper && (sx > .61 || sz < .24)) {
      const courses = Math.ceil(h * .8 / (.58 + .24 * sz));
      const height = h * .8 / courses;
      for (const sign of sides) {
        if (!medium) continue;
        for (let j = 1; j < courses; j += 1) {
          const center = (j + .5) * height;
          if (extended && center > plate - .15) break;
          const cut = fract((j + 1) * .311 + sign * sz + sx * 4.57);
          const long = ((j + side) % 2) === 0;
          const end = (long ? .64 : .31) + .19 * cut;
          part(stone, sign * (.477 * span - end * .5), center,
            .012, end, height - .018, .078 + .055 * cut, cut < .28 ? 0x776455 : base);
        }
      }
    }
    if (extended && medium) {
      const heavy = refit > .81;
      part(wood, 0, plate, .028, .957 * span, heavy ? .245 : .159, .17, dark);
      const count = Math.ceil(.935 * span / (1.49 + .56 * shop));
      for (let i = 0; i < count; i += 1) {
        const u = ((i + .5) / count - .5) * span * .935;
        const cut = fract(i * .297 + refit * 3.17);
        part(wood, u, plate - .025, .134, .18 + .056 * cut, .252, .198 + .073 * cut,
          cut > .41 ? beam : 0x754532);
      }
    }
    let entrance;
    const sills = [];
    openings(span, h, sx, sz, side === 0, upper, (u, low, top, r, door, slit, bay, j, family, paired, gallery) => {
      if (goods && !j && !door && !upper && distance < 108) {
        const shutters = !slit && bay >= .25 && bay < .64;
        sills.push({ u, top, radius: r * (shutters ? 2 : 1) + .34 });
      }
      const mid = (low + top) / 2;
      const wide = 2 * r;
      const lintel = door ? .29 : .153;
      const posts = door ? .196 : .094;
      part(door ? stone : wood, u, top + .5 * lintel, .06, wide + 4 * posts, lintel, .246, door ? pale : beam);
      if (!door) part(stone, u, low - .082, .1, wide + .357, .16, .344, pale);
      if (!(medium || door)) return;
      for (const sign of sides) {
        part(door ? stone : wood, u + sign * (r + .42 * posts), mid, .046,
          posts, top - low, .137, door ? base : dark);
      }
      if (door) {
        entrance = { u, r };
        if (fine && goods && family > .18) {
          const size = .713 + .39 * sz;
          const left = u > 0 ? -1 : 1;
          const a = u + left * (r + .956);
          if (abs(a) + size * .5 < span * .477) {
            part(stone, a, low - .078, .58, size + .13, .338, size + .14, base);
            prop(goods.vessel, a, low + .09, .58, size, family, distance);
          }
        }
        // 門額承接短雨棚，兩道斜撐和石階在門板前留出開合空間。
        part(stone, u, low - .101, .355, wide + .79, .47, .815, base);
        part(stone, u, low - .274, .859, wide + 1.01, .42, .424, pale);
        const canopy = min(wide + 1.23, span - 2 * abs(u) - .25);
        part(wood, u, top + .317, .468, canopy, .162, 1.124, dark, .22);
        const boards = Math.ceil(canopy / .27);
        for (let n = 0; n < boards; n += 1) {
          part(wood, u + (n + .5 - boards / 2) * canopy / boards, top + .416, .484,
            canopy / boards - .012, .069, 1.161, beam, .22);
        }
        for (const sign of sides) {
          part(wood, u + sign * (r + .107), top - .113, .432, .146, .141, .81, dark, -.738);
        }
        for (const q of [.19, .83]) part(wood, u, low + (top - low) * q, .042, wide, .116, .092, dark);
      } else if (gallery) {
        part(wood, u, low + .86, .076, wide + .11, .098, .157, beam);
        for (const step of [-.6, 0, .6]) {
          part(wood, u + step * r, low + .428, .071, .094, .86, .115, dark);
        }
        if (goods && distance < 79 && bay > .66) {
          prop(goods.drape[floor(3 * sx)], u, low + .86, .093, min(wide * .65, 1.47), .98, .86);
        }
      } else if (paired) {
        part(stone, u, mid, .085, .193, top - low, .216, pale);
        part(stone, u, top - .071, .085, .336, .141, .302, base);
      } else if (slit) {
        for (const q of [-.5, 0, .5]) part(wood, u + q * r, mid, .027, .041, top - low, .043, dark);
      } else if (bay >= .25 && bay < .64 && abs(u) + 2 * r + .056 < .477 * span) {
        const paint = family >= .71 ? 0x456561 : 0x81583d;
        for (const sign of sides) {
          // Turn the crossbars with their shutter, around the fixed jamb.
          // Ease it flat as the camera approaches the painted facade LOD.
          const stop = fract(bay * 7.17 + side * .143 + sign * .214 + sz);
          const angle = stop ** 2 * .98 * (1 - THREE.MathUtils.smoothstep(distance, 46, 102));
          const hinge = u + sign * (r + .076);
          const panel = hinge + sign * .435 * r * cos(angle);
          const plane = edge + .082 + .435 * r * sin(angle);
          const yaw = turn - sign * angle;
          const px = x + c * panel + s * plane;
          const pz = z - s * panel + c * plane;
          wood(px, y + mid, pz, yaw, 0, r * .87, top - low, .097, paint);
          for (const q of sides) {
            wood(px + .069 * sin(yaw), y + mid + q * (top - low) * .323,
              pz + .069 * cos(yaw), yaw, 0, r * .88, .083, .052, dark);
          }
        }
      } else if (fine && bay >= .64) {
        part(wood, u, mid, .026, .055, top - low, .082, dark);
      }
      if (j === 1 && !upper && !gallery && !slit && bay > .25 && bay < .61 && span > 14 && sx > .3) {
        const len = min(wide + .84, span * .93 - 2 * abs(u));
        part(wood, u, low - .181, .577, len, .18, 1.19, beam);
        part(wood, u, low + .676, 1.124, len, .097, .093, beam);
        if (goods && distance < 83) {
          const different = fract(bay * 5.47 + sx * 1.04 + side * .32);
          if (different < .8) {
            prop(goods.drape[floor(different * 3.74)], u + len * .126, low + .676, 1.124,
              min(1.37, len * .54), 1.04 + .72 * sz, 1);
          }
          if (len > 1.66) {
            prop(goods.vessel, u - len * .302, low - .093, .684, .62, .32 + .66 * different, distance);
          }
        }
        const count = Math.ceil(len / .353);
        for (let n = 0; n <= count; n += 1) {
          part(wood, u + (n / count - .5) * (len - .092), low + .286, 1.124, .069, .794, .067, dark);
        }
        for (const sign of sides) {
          part(wood, u + sign * (len / 2 - .043), low + .676, .56, .089, .096, 1.121, beam);
          part(wood, u + sign * len * .37, low - .633, .493, .138, .149, 1.18, dark, -.746);
        }
      }
    }, historic ? 0 : side, tradition);
    if (goods && !upper && distance < 108 && tier > 2.9 && side !== home.court) {
      workshop(home, nearby, {
        span, side, sx, sz, entrance, sills, tier, edge, c, s, x, y, z,
      }, { prop, part, stone, wood, goods });
    }
  }
}

function layer(scene, material, maxCount, tag) {
  const surface = new THREE.MeshLambertMaterial({
    map: material?.map || null,
    normalMap: material?.normalMap || null,
    normalScale: new THREE.Vector2(.67, .67),
  });
  surface.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      #ifdef USE_MAP
        vec3 dim = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        vec3 local = position * dim;
        vec2 uv = abs(normal.y)>.9 ? local.xz : abs(normal.x)>.9 ? local.zy : local.xy;
        if (dim.y > dim.x) uv = uv.yx;
        vMapUv = uv * .41 + fract(instanceMatrix[3].xz*.367);
        #ifdef USE_NORMALMAP
          vNormalMapUv = vMapUv;
        #endif
      #endif
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec3 surface = texture2D(map,vMapUv).rgb;
        diffuseColor.rgb *= clamp(.23 + surface*2.21, .36, 1.27);
      #endif
    `);
  };
  const mesh = new THREE.InstancedMesh(trim, surface, maxCount);
  mesh.name = tag;
  mesh.userData.suburb = true;
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3 * maxCount), 3);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  const model = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();
  const rot = new THREE.Euler(0, 0, 0, 'YXZ');
  function add(x, y, z, turn, pitch, w, h, d, tint) {
    if (mesh.count >= maxCount) return;
    model.makeRotationFromEuler(rot.set(pitch, turn, 0));
    model.scale(scale.set(w, h, d));
    model.setPosition(x, y, z);
    mesh.setMatrixAt(mesh.count, model);
    mesh.setColorAt(mesh.count, color.setHex(tint));
    mesh.count += 1;
  }
  function flush() {
    mesh.visible = mesh.count > 0;
    if (!mesh.visible) return;
    for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, mesh.count * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
  return { add, flush, clear() { mesh.count = 0; } };
}

// 整座外城只記錄每戶在原有實例中的序號。靠近地面才建立視野附近的木作，
// 不為數萬幢遠景住宅永久保留每扇窗的矩陣。
export default function outerJoinery(scene, mats, withMarket = false) {
  const cells = new Map();
  const root = new THREE.Group();
  root.name = '外城門窗與陳設';
  root.userData.suburb = true;
  scene.add(root);
  const goods = mats?.streetware && balconyGoods(root, mats);
  const wood = layer(root, mats?.wood, 16400, '外城木作');
  const stone = layer(root, mats?.limestone, 7200, '外城石作');
  const previous = new THREE.Vector3(0, Infinity, 0);
  const nearby = [];
  const courts = new Map();
  function onCourt(x, z, flank) {
    courts.set(`${fround(x)},${fround(z)}`, flank === 0 ? 2 : (flank + 4) % 4);
  }
  function register(batch, flat) {
    const m = batch.instanceMatrix.array;
    for (let index = 0; index < batch.count; index += 1) {
      const k = index * 16;
      const id = key(floor(m[k + 12] / width), floor(m[k + 14] / width));
      if (!cells.has(id)) cells.set(id, []);
      const court = courts.get(`${m[k + 12]},${m[k + 14]}`);
      cells.get(id).push({ batch, index, flat, distance: 0, court });
    }
    // The map is shared by all roof forms in this sector.
    if (flat) courts.clear();
  }
  // Reuse the joinery grid to reject trunks rooted inside a building.
  // Test both rotated axes; canopies overhanging a roof are intentional.
  function insideWall(x, z) {
    for (let i = floor((x - 30) / width); i <= floor((x + 30) / width); i += 1) {
      for (let j = floor((z - 30) / width); j <= floor((z + 30) / width); j += 1) {
        const list = cells.get(key(i, j));
        if (!list) continue;
        for (const { batch, index } of list) {
          const m = batch.instanceMatrix.array;
          const k = 16 * index;
          const dx = x - m[k + 12];
          const dz = z - m[k + 14];
          if (abs(dx) > 30 || abs(dz) > 30 || batch.instanceColor.array[3 * index] < 0) continue;
          if (abs(dx * m[k] + dz * m[k + 2]) < .5 * (m[k] ** 2 + m[k + 2] ** 2)
            && abs(dx * m[k + 8] + dz * m[k + 10]) < .5 * (m[k + 8] ** 2 + m[k + 10] ** 2)) return true;
        }
      }
    }
    return false;
  }
  // Replay just the market blocks with the same placement functions used
  // for rendering. The walk grid must not depend on the current camera LOD.
  function indexMarket(box, round) {
    const local = [];
    const cx = floor(landing.x / width);
    const cz = floor(landing.z / width);
    for (let i = cx - 1; i <= cx + 1; i += 1) {
      for (let j = cz - 1; j <= cz + 1; j += 1) {
        for (const home of cells.get(key(i, j)) ?? []) local.push({ ...home, distance: 0 });
      }
    }
    const ignoreFabric = [() => {}, () => {}, () => {}];
    const pottery = {
      drape: ignoreFabric,
      shade: ignoreFabric,
      vessel(x, y, z, turn, size) {
        if (y < 13.84) round(x, z, size * .41);
      },
    };
    const eye = { x: landing.x, y: 13.66, z: landing.z };
    if (goods && withMarket) coastalMarket(eye, box, box, pottery);
    for (const home of local) {
      const { batch, index } = home;
      const m = batch.instanceMatrix.array;
      const k = index * 16;
      const x = m[k + 12];
      const z = m[k + 14];
      if (!marketLane(x, z, 30) || batch.instanceColor.array[index * 3] < 0) continue;
      const h = m[k + 5];
      box(x, m[k + 13] + h / 2, z, Math.atan2(m[k + 8], m[k + 10]), 0,
        .954 * hypot(m[k], m[k + 2]), h, .954 * hypot(m[k + 8], m[k + 10]));
      fitOut(home, eye, box, box, goods && pottery, local);
    }
  }
  let simplified = false;
  function update(eye, fast = false) {
    if (simplified === fast && previous.distanceToSquared(eye) < 4) return;
    simplified = fast;
    previous.copy(eye);
    nearby.length = 0;
    goods?.clear();
    wood.clear();
    stone.clear();
    const reach = fast ? 36 : 173;
    if (eye.y < reach + 50 && hypot(eye.x, eye.z) > 1750 - reach) {
      const i = floor(eye.x / width);
      const j = floor(eye.z / width);
      for (let u = i - 2; u <= i + 2; u += 1) {
        for (let v = j - 2; v <= j + 2; v += 1) {
          const list = cells.get(key(u, v));
          if (!list) continue;
          for (const home of list) {
            const m = home.batch.instanceMatrix.array;
            const k = home.index * 16;
            home.distance = hypot(eye.x - m[k + 12], eye.y - m[k + 13] - .47 * m[k + 5], eye.z - m[k + 14]);
            if (home.distance < reach) nearby.push(home);
          }
        }
      }
      nearby.sort((a, b) => a.distance - b.distance);
      if (goods && withMarket) coastalMarket(eye, wood.add, stone.add, goods);
      for (const home of nearby) fitOut(home, eye, wood.add, stone.add, goods, nearby);
    }
    goods?.flush();
    wood.flush();
    stone.flush();
  }
  return { register, update, indexMarket, onCourt, insideWall };
}
