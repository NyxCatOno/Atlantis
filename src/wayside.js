import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from './builder.js';
import { streetBed } from './streetBeds.js';
import drawingPail from './drawingPail.js';

const { PI, sin, cos } = Math;

// Reserve the through route and the alley crossing. The pocket shifts away
// from the nearest road, staying inside the unused plot.
export function pocket(site, landUse) {
  const { x, z, angle, span } = site;
  const { street } = landUse(x, z);
  if (span < 14 || street < 4 || street > 17 || Math.hypot(x, z) > 1736) return null;
  const random = seeded(Math.imul(Math.round(x), 85471) ^ Math.round(z));
  const roll = random();
  const type = random();
  if (roll > .81) return null;
  const step = landUse(x + cos(angle), z - sin(angle)).street > street ? 1 : -1;
  const margin = Math.max(0, 10.5 - street);
  if (margin > span * .5 - 5.6) return null;
  const px = x + step * cos(angle)*margin;
  const pz = z - step * sin(angle)*margin;
  if (landUse(px, pz).street < 9.6) return null;
  const lean = (random()-.5)*.52;
  const side = angle - step * PI/2;
  return {
    x: px, z: pz, yaw: side + lean,
    well: type > .76, bench: type > .23, height: 8.4 + random()*5.6,
    narrow: random() < .18,
  };
}

// Three courses of tapered blocks, each cut short of the next to leave an
// open mortar joint. The central drum below the rim also blocks walking.
function coping() {
  const blocks = [];
  for (let row = 0; row < 3; row += 1) {
    const count = [9, 8, 10][row];
    const r = [1.09, .963, 1.034][row];
    for (let i = 0; i < count; i += 1) {
      const shape = new THREE.Shape();
      const a = i * PI*2/count + row*.33;
      const start = a + .018;
      const end = a + PI*2/count - .018;
      shape.absarc(0, 0, r, start, end, false);
      shape.absarc(0, 0, .67, end, start, true);
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: .302, bevelSize: .012, bevelThickness: .012, bevelSegments: 1, curveSegments: 2,
      });
      blocks.push(g.rotateX(-PI/2).translate(0, row*.334+.012, 0));
    }
  }
  const geo = mergeGeometries(blocks);
  geo.userData.detailDistance = 122;
  return geo;
}

function wellHead(b, stone, line, shaft) {
  b.add('dark', shaft);
  b.add('limestone', stone);
  b.cyl('teal', 0, .13, 0, .65, .65, .018, 24);
  for (const side of [-1, 1]) {
    b.detailBox('wood', side * 1.236, 1.355, 0, .181, 2.71, .213);
    b.detailBox('ashlar', side * 1.236, .192, 0, .277, .384, .362);
    b.box('bronze', side * 1.236, 2.4, 0, .223, .354, .244);
  }
  b.cyl('dockwood', 0, 2.4, 0, .132, .132, 3.34, 14, 0, 0, PI/2);
  b.add('hemp', line);
  b.box('wood', -1.662, 2.193, 0, .118, .578, .124);
  b.cyl('wood', -1.83, 1.95, 0, .061, .051, .39, 8, 0, 0, PI/2);
}

function coil() {
  const points = [];
  for (let i = 0; i <= 88; i += 1) {
    const a = i*PI/4;
    points.push(new THREE.Vector3((i-44)*.006, 2.4+.156*sin(a), .156*cos(a)));
  }
  const winding = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 135, .021, 6);
  const loose = new THREE.CylinderGeometry(.021, .021, 2.32, 7).translate(-.264, 1.24, .156);
  const geo = mergeGeometries([winding, loose]);
  geo.userData.detailDistance = 46;
  return geo;
}

// Darken the existing flagstones where water drips over the lip and a wet
// pail is regularly set down. Retain their original seams and relief.
function dampStone() {
  const noise = new ImprovedNoise();
  const pixels = new Uint8Array(192 * 192 * 4);
  const { smoothstep } = THREE.MathUtils;
  for (let i = 0; i < 192 * 192; i += 1) {
    const x = (i % 192 - 96) / 32;
    const z = (96 - Math.floor(i / 192)) / 32;
    const d = Math.hypot(x, z);
    const scatter = noise.noise(x * 3, z * 3, .52) + .36 * noise.noise(x * 27, z * 27, 0);
    const wet = 1 - smoothstep(d + scatter * .52, 1, 1.76);
    const spill = Math.hypot(x + .48, z - 1.48);
    const puddle = 1 - smoothstep(spill + scatter * .54, .29, .83);
    pixels[4 * i + 3] = Math.round(255 * (.28 * Math.max(wet, puddle)
      + .31 * (1 - smoothstep(d, .98, 1.22)) + .26 * (1 - smoothstep(spill, .2, .32))));
  }
  const map = new THREE.DataTexture(pixels, 192, 192);
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipMapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  });
  const patch = new THREE.PlaneGeometry(6, 6);
  patch.userData.detailDistance = 53;
  return (b) => b.add(material, patch, 0, .006, 0, 0, -PI / 2);
}

export default function wayside(b, plots, landUse, { pot, groundPlan }) {
  const stone = coping();
  const line = coil();
  const pail = drawingPail(b);
  const damp = dampStone();
  const shaft = new THREE.LatheGeometry([
    [.94, 0], [.93, .94], [.653, .94], [.653, 0],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 32);
  for (const site of plots) {
    const place = pocket(site, landUse);
    if (!place) continue;
    const { x, z, yaw, height, narrow, bench, well } = place;
    const tx = x-1.71*sin(yaw);
    const tz = z-1.71*cos(yaw);
    groundPlan(Math.atan2(tx, tz) + (tx < 0 ? 2 * PI : 0), Math.hypot(tx, tz), yaw, 4.6, 6.8, true);
    b.group(tx, 12, tz, yaw, () => {
      streetBed(b, [[0, 0]], 4.6, tx, tz, yaw);
      b.tree(0, .074, 0, height, narrow ? 'cypress' : 'olive');
    });
    b.group(x, 12, z, yaw, () => {
      if (bench) {
        const u = well ? -3.46 : 0;
        for (const side of [-1, 1]) b.detailBox('ashlar', u+side*.91,.226,2.21,.32,.452,.51);
        b.detailBox('limestone',u,.522,2.21,2.61,.154,.641);
      }
      if (well) {
        b.group(.25, 0, 3.04, 0, () => {
          wellHead(b, stone, line, shaft);
          pail(-.48, 0, 1.48, .37 + .62 * sin(x));
          damp(b);
        });
        pot(2.17, 2.41, .84);
        pot(2.98, 2.64, .56, true);
      }
    });
  }
}
