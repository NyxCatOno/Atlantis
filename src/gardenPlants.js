import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from './builder.js';

const turn = Math.PI * 2;
const golden = 2.39996;

// 將有折線與葉脈的帶狀曲面寫入同一份網格。每根葉軸與羽片由中央脊線分成兩面。
function ribbons() {
  const positions = [];
  const colors = [];
  const faces = [];
  const blades = [];
  function vertex(x, y, z, tint, light) {
    const id = positions.length / 3;
    positions.push(x, y, z);
    colors.push(tint.r * light, tint.g * light, tint.b * light);
    return id;
  }
  function strip(segments, rib, path, age = -1) {
    const width = rib ? 3 : 2;
    for (let j = 0; j <= segments; j += 1) {
      const p = positions.length / 3;
      for (let side = -1; side <= 1; side += rib ? 1 : 2) {
        blades.push(side, j / segments, age);
        path(j / segments, side, vertex);
      }
      if (!j) continue;
      for (let i = p; i < p + width - 1; i += 1) {
        faces.push(i - width, i, i - width + 1, i + 1, i - width + 1, i);
      }
    }
  }
  function mesh() {
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(faces);
    geometry.setAttribute('pinna', new THREE.Float32BufferAttribute(blades, 3));
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    return geometry;
  }
  return { strip, mesh };
}

// 老葉較重，葉柄向下垂。新葉逐漸直立，小葉沿實際葉軸的切線張開。
// 每條葉軸沿圓弧伸展，讓葉尖彎曲時不會跟著拉長。
function pinnate(seed, close) {
  const rng = seeded(568303 + seed);
  const { strip, mesh } = ribbons();
  const palette = [0x9f7346, 0x89804d, 0x647740, 0x516e45, 0x6e884f, 0x869c4e];
  const stalk = new THREE.Color(0x95844f);
  const [fronds, open, weight] = [[32, .052, 1.09], [37, -.105, .91], [34, .179, .97]][seed % 3];
  const { sin, cos } = Math;
  for (let j = 0; j < fronds; j += 1) {
    const k = j / (fronds - 1);
    const a = golden * j + rng() * .93;
    const x = sin(a);
    const z = cos(a);
    const drift = (rng() - .44) * .086;
    const broad = sin(k * Math.PI);
    const span = (.254 + broad * .177) * (.84 + .33 * rng());
    const lift = Math.min(1.572, -.38 + k * 2.37 + broad * open + .465 * (rng() - .5));
    const flex = (.78 + .833 * broad - .43 * k) * weight * (.78 + rng() * .47);
    const choice = Math.floor(k * 4.74 + rng() * 1.24);
    const green = new THREE.Color(palette[choice]);
    const curl = .47 * cos(a * 6.47 + seed);
    const point = (t, dx, dy, dz) => {
      const radius = span / flex;
      const r = radius * (sin(lift) - sin(lift - flex * t)) + dx;
      const h = radius * (cos(lift - flex * t) - cos(lift)) + dy;
      const sideways = drift * t * t + dz;
      return [r * x + sideways * z, h + .064 * (k - .73), r * z - sideways * x];
    };
    strip(close ? 12 : 7, close, (t, side, add) => {
      const r = .0065 * (1.076 - t) + .0052 * Math.exp(-12 * t);
      add(...point(t, 0, -Math.abs(side) * r, side * r), stalk, .31 + .87 * t);
    });
    const rngLeaf = seeded(Math.floor(rng() * 882632));
    const count = Math.round(27 + 28 * span);
    // 新葉羽片朝上合攏，老葉有缺口；同一側局部成群扭轉。
    for (let i = 0; i < count; i += 1) {
      const fan = sin(i * .473 + a * 2.83);
      for (let s = -1; s <= 1; s += 2) {
        const t = (i + .17 + .65 * rngLeaf()) / count * .845 + .136;
        const slope = lift - flex * t;
        const w = (close ? .00266 : .0051) * (.73 + rngLeaf() * .6);
        const age = THREE.MathUtils.clamp(.706 - .876 * k + rngLeaf() * .39, 0, 1);
        const split = rngLeaf() < .064 + .17 * age ? .43 + rngLeaf() * .54 : 1;
        const reach = (.032 + .054 * sin(t * Math.PI)) * (.72 + .49 * rngLeaf());
        const fanAngle = .37 + .61 * sin(t * Math.PI) + .14 * fan + (rngLeaf() - .5) * .37;
        const roll = k * .79 - .136 + s * curl * t + .32 * (rngLeaf() - .5) + fan * .22;
        const twist = .9 * rngLeaf() - .38;
        const hang = (.83 + .56 * rngLeaf()) * (1. - .58 * k) * reach;
        const tone = (.62 + k * .59) * (.72 + rngLeaf() * .48);
        if (!close && (i + Number(s > 0)) % 2) continue;
        strip(close ? 3 : 2, false, (v, side, add) => {
          const u = v * split;
          const width = side * w * (.91 + .14 * sin(u * 3.1) - .873 * u * u);
          const forward = reach * u * cos(fanAngle) + width * s;
          const out = reach * u * sin(fanAngle);
          const rise = out * sin(roll) + width * s * (.35 + twist * u);
          const dx = forward * cos(slope) - rise * sin(slope);
          const dy = forward * sin(slope) + rise * cos(slope) - hang * u * u * .67;
          const dz = s * out * cos(roll) - width * .51 + twist * u * (.021 * u + width);
          add(...point(t, dx, dy, dz), green, tone * (.68 + u * .5 + side * twist * .21));
        }, age);
      }
    }
  }
  return mesh();
}

export function datePalm(seed) {
  const near = pinnate(seed, true);
  near.userData.distant = pinnate(seed, false);
  near.userData.canopy = true;
  return near;
}

function coreShape(t, a) {
  const r = .308 + .045 * Math.sin(t * 7.3) + .167 * Math.exp(-17 * t)
    + .078 * Math.pow(t, 7);
  const ripple = 1 + Math.sin(a * 5 + t * 18.1) * .031
    + Math.sin(t * 189 + Math.sin(a * 8 + t * 42)) * .062 + Math.cos(a * 4 + t * 3) * .026;
  const bend = t * (1 - t) * Math.sin(3.5 * t);
  return [r * ripple, bend * .73, -bend * .33];
}

// 枯葉脫落後殘留的木質葉鞘，從幹內向外冒出，末端纖維收成略斜的斷面。
function sheaths() {
  const geometry = new THREE.BufferGeometry();
  const index = [];
  const positions = [];
  const coords = [];
  const rng = seeded(317635);
  for (let i = 0; i < 83; i += 1) {
    const yaw = golden * i + .083 * rng();
    const h = .711 + i * .00339;
    const size = .35 + .65 * THREE.MathUtils.smoothstep(h, .715, .958);
    const length = (.068 + .091 * rng()) * size;
    const reach = .34 + .196 * rng();
    const u = .11 + .64 * rng();
    const v = .05 + .77 * rng();
    const angle = rng() - .5;
    const profile = [[-.024,-.083,.74], [-.005,.05,1], [.009,length,.84],
      [.014,length * .79,.69], [.018,-.07,.52]];
    profile.forEach(([height, offset, width], row) => {
      for (let j = -1; j <= 1; j += 1) {
        const t = h + height + j * .014 * angle;
        const a = yaw + j * reach * width;
        const [radius, x, z] = coreShape(t, a);
        const r = radius + offset - (.042 + Math.max(0, offset) * .65) * Math.abs(j);
        const k = positions.length / 3;
        positions.push(Math.sin(a) * r + x, t, Math.cos(a) * r + z);
        coords.push(u + .082 * j, v + .037 * row);
        if (row && j > -1) index.push(k - 4, k - 3, k, k - 4, k, k - 1);
      }
    });
  }
  geometry.setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2));
  geometry.computeVertexNormals();
  return geometry;
}

function stem(rows, sides) {
  const geometry = new THREE.LatheGeometry(Array.from({ length: rows + 1 }, (_, row) =>
    new THREE.Vector2(1, row / rows)), sides);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const t = uv.getY(i);
    const a = uv.getX(i) * turn;
    const [radius, x, z] = coreShape(t, a);
    position.setXYZ(i, Math.sin(a) * radius + x, t + .001 * Math.cos(a * 8 + t * 42),
      Math.cos(a) * radius + z);
    uv.setY(i, t * 3.72);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function palmStem() {
  const trunk = mergeGeometries([stem(60, 26), sheaths()]);
  trunk.userData.distant = stem(27, 12);
  trunk.userData.canopy = true;
  return trunk;
}
