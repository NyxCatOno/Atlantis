import crowdPose from './crowdPose.js';
import * as THREE from 'three';
import { seeded } from './builder.js';
import { seating } from './seafront.js';
import { eventSites } from './raceDistrict.js';
import { CrowdGroup, resident } from './citizens.js';
import { Figure } from './peopleMesh.js';
import { costume } from './chiton.js';
import { streetDye } from './identity.js';
import {
  activityDensity, dissolve, inPopulation, presence, releaseBatch, releasePose,
} from './activity.js';

const { sin, cos, PI } = Math;
const wardrobes = Array.from({ length: 48 }, (_, i) => costume(i));
const poseCount = 2;

// 席位只有水平旋轉、均勻縮放與平移。先算好兩個旋轉分量，直接寫入實例緩衝區，
// 不為每位觀眾常駐一份 Matrix4 和十六個浮點數。
class Spectator {
  constructor(seed, sit, tint) {
    this.seed = seed;
    this.sit = sit;
    this.tint = tint;
    this.coverage = 0;
    this.distance = 0;
  }

  place(position, azimuth, scale) {
    this.position = position;
    this.scale = scale;
    this.c = cos(azimuth) * scale;
    this.s = sin(azimuth) * scale;
  }

  writeMatrix(array, offset = 0) {
    const { c, s, scale, position } = this;
    array[offset] = c;
    array[offset + 1] = 0;
    array[offset + 2] = -s;
    array[offset + 3] = 0;
    array[offset + 4] = 0;
    array[offset + 5] = scale;
    array[offset + 6] = 0;
    array[offset + 7] = 0;
    array[offset + 8] = s;
    array[offset + 9] = 0;
    array[offset + 10] = c;
    array[offset + 11] = 0;
    array[offset + 12] = position.x;
    array[offset + 13] = position.y;
    array[offset + 14] = position.z;
    array[offset + 15] = 1;
  }

  get matrix() {
    const matrix = new THREE.Matrix4();
    this.writeMatrix(matrix.elements);
    return matrix;
  }
}

// 席次沿各座看台的當地座標排，不以同心圓近似直線台階。每排留出橫向通道。
export function spectators() {
  const random = seeded(847302);
  const sections = [];
  function section(x, z, yaw, radius, kind = 'audience') {
    const members = [];
    sections.push({ members, kind, bounds: new THREE.Sphere(new THREE.Vector3(x, 14, z), radius) });
    return (u, y, v, sit = false, turn = 0) => {
      const seed = Math.floor(random() * 900000);
      const scale = .89 + .17 * random();
      const position = new THREE.Vector3(
        x + u * cos(yaw) + v * sin(yaw), y - (sit ? .453 * scale : 0),
        z - u * sin(yaw) + v * cos(yaw),
      );
      const style = wardrobes[seed % wardrobes.length];
      // 只計算衣色，保留近景人物以底色還原染料的運算順序。
      const tint = streetDye(seed * 59 + 17, style);
      const { base } = style;
      tint.r = base.r * (tint.r / base.r);
      tint.g = base.g * (tint.g / base.g);
      tint.b = base.b * (tint.b / base.b);
      const azimuth = yaw + turn + (random() - .5) * (sit ? .34 : .91);
      const member = new Spectator(seed, sit, tint);
      member.place(position, azimuth, scale);
      members.push(member);
    };
  }
  for (const { r, a, w, bank, ceremonial } of seating()) {
    const place = section(r * sin(a), r * cos(a), a + bank * PI, w * .5 + 9);
    const density = ceremonial ? .93 : .44 + .44 * random();
    for (let j = 1; j <= 6; j += 1) {
      for (let u = -w * .5 + 1.3 + random() * .74; u < w * .5 - 1; u += .76 + random() * .17) {
        if (Math.abs(u) < .84 || random() > density) continue;
        const sit = j < 6 || random() < .26;
        place(u, 12.36 + j * .41, -.74 * j + (sit ? .179 : 0), sit);
      }
    }
    // 場邊聚集成小群，保留看台中央入口及兩端通道。
    for (let u = -w * .46; u < w * .45; u += 3.4 + random() * 4.2) {
      const group = 2 + Math.floor(random() * 4);
      for (let i = 0; i < group; i += 1) {
        const dx = u + i * .78;
        if (Math.abs(dx) < 1.62) continue;
        place(dx, 12.055, .92 + random() * .58);
        if (bank && random() < .62) place(dx, 12.055, 4.22 + random() * 1.12);
      }
    }
  }
  for (const { x, y, z, yaw } of eventSites()) section(x, z, yaw, 4, 'market')(0, y, 0);
  return sections;
}

// 中距離留出頭頸、肘、膝與拖地衣緣，遠處保留衣料顏色和深色頭髮。
function silhouette(sit, detail) {
  const g = new Figure(false);
  const skin = new THREE.Color(0xb77952);
  const cloth = new THREE.Color(0xffffff);
  const hair = new THREE.Color(0x33241e);
  const belt = new THREE.Color(0x68422d);
  cloth.surface = 1;
  const down = sit ? .4 : 0;
  const rings = (rows, shade, n = 7) => g.rings(rows, n, shade, 0);
  if (!detail) {
    rings([[sit ? .38 : .11, .21, sit ? .29 : .147, 0, sit ? .2 : 0, .56],
      [1.38 - down, .261, .17], [1.51 - down, .086, .092]], cloth, 5);
    rings([[1.44 - down, .105, .11], [1.67 - down, .124, .132], [1.75 - down, .02, .02]], hair, 4);
  } else {
    const bust = (rows) => rows.map(([y, ...rest]) => [y - down, ...rest]);
    rings(bust([[.95, .172, .133], [1.05, .181, .14], [1.28, .193, .126],
      [1.396, .224, .134], [1.484, .08, .098]]), cloth, 11);
    rings(bust([[1.412, .081, .076], [1.504, .061, .068], [1.561, .081, .093, 0, .013],
      [1.64, .084, .101, 0, .012], [1.7, .071, .066]]), skin, 9);
    rings(bust([[1.56,.061,.061,0,-.061], [1.661,.098,.11,0,-.009],
      [1.725,.083,.089], [1.762,.016,.026]]), hair, 9);
    rings(bust([[.996, .19, .149], [1.053, .19, .15]]), belt);
    if (sit) {
      rings([[.19, .19, .101, 0, .426, .63], [.424, .23, .325, 0, .2, .72],
        [.61, .2, .292, 0, .216], [.669, .184, .15]], cloth, 12);
    } else {
      rings([[.244, .24, .202, 0, 0, .83], [.876, .206, .148], [1.02, .18, .14]], cloth, 10);
    }
    for (const s of [-1, 1]) {
      const x = s * .1;
      const z = sit ? .43 : .069 * s;
      const k = .207 * s;
      rings([[.064,.035,.045,x,z],[.35,.062,.067,x,z],[.5,.054,.053,x,z]], skin);
      rings([[.025,.053,.131,x,z+.05],[.103,.039,.081,x,z+.032]], belt);
      rings(bust([[1.259,.08,.086,k,0,.76],[1.42,.067,.078,k],[1.446,.022,.055,k]]), cloth);
      rings(bust([[1.04,.048,.045,k,.04],[1.302,.059,.069,k]]), skin);
      rings(bust([[1.05,.047,.055,k,.041],[1.092,.043,.052,k,.128],
        [sit ? 1.108 : 1.367,.029,.038,k*.79,.32],[sit ? 1.135 : 1.473,.037,.057,k*.69,.356]]), skin);
    }
  }
  const geo = g.finish();
  const weights = g.fabric.map((n) => Number(n === 1));
  geo.setAttribute('dye', new THREE.Float32BufferAttribute(weights, 1));
  return geo;
}

function batches(group, clock, capacity, detail) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.userData.crowdClock = clock;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.applause = clock;
    const varying = 'varying float attendance;\n';
    shader.fragmentShader = varying + shader.fragmentShader.replace('#include <alphatest_fragment>', dissolve);
    shader.vertexShader = varying + 'attribute float dye, turnout; attribute vec2 footstep; uniform float applause;\n' + shader.vertexShader
      .replace('#include <color_vertex>', 'vColor.xyz = color * mix(vec3(1.),instanceColor,dye);')
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        attendance = turnout;
        ${crowdPose}
      `);
  };
  return Array.from({ length: poseCount }, (_, i) => {
    const mesh = new THREE.InstancedMesh(silhouette(Boolean(i), detail), material, capacity[i]);
    const turnout = new THREE.InstancedBufferAttribute(new Float32Array(capacity[i]), 1);
    mesh.geometry.setAttribute('turnout', turnout.setUsage(THREE.DynamicDrawUsage));
    const footstep = new THREE.InstancedBufferAttribute(new Float32Array(capacity[i] * 2), 2);
    mesh.geometry.setAttribute('footstep', footstep.setUsage(THREE.DynamicDrawUsage));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  });
}

export default function audience(scene, crowd = { total: 0, distant: [] }) {
  const group = new CrowdGroup();
  group.name = 'Θεαταί';
  group.userData.dynamic = true;
  scene.add(group);
  const sections = spectators();
  const capacity = [0, 0];
  sections.forEach(({ members }) => members.forEach((m) => { capacity[Number(m.sit)] += 1; }));
  const transform = new THREE.Matrix4();
  const walker = new Spectator(0, false, null);
  capacity[0] += crowd.total;
  const clock = { value: 0 };
  const distant = batches(group, clock, capacity, false);
  const middle = batches(group, clock, capacity, true);
  const batchesAll = [...distant, ...middle];
  const frustum = new THREE.Frustum();
  const head = new THREE.Sphere(new THREE.Vector3(), 1.05);
  const view = new THREE.Matrix4();
  const nearby = [];
  const active = new Set();
  const pool = new Map();
  let suspended = false;
  const draw = (meshes, m) => {
    const mesh = meshes[Number(m.sit)];
    mesh.geometry.attributes.turnout.setX(mesh.count, m.coverage);
    mesh.geometry.attributes.footstep.setXY(mesh.count, m.phase ?? 0, m.stride ?? -1);
    m.writeMatrix(mesh.instanceMatrix.array, mesh.count * 16);
    mesh.setColorAt(mesh.count, m.tint);
    mesh.count += 1;
  };
  return (camera, time, cycle) => {
    const eye = camera.position;
    const density = activityDensity('audience', cycle) ?? camera.userData.population ?? 1;
    if (!suspended && density <= 0) {
      batchesAll.forEach(releaseBatch);
      group.traverse(releasePose);
    }
    suspended = density <= 0;
    // 遠處的街道和運河行人共用看台的站姿批次。效能模式保留這條路徑，
    // 略過整座賽場的座席抽樣、近景骨架和投影範圍檢查。
    const walkersOnly = camera.userData.quality?.performance;
    const empty = density <= 0 || eye.y < 0 || cycle?.hour < 4 || cycle?.hour >= 23
      || (walkersOnly && !crowd.distant.length);
    if (empty && !group.visible) return;
    group.visible = !empty;
    active.forEach((actor) => { actor.visible = false; });
    active.clear();
    for (const mesh of batchesAll) {
      mesh.count = 0;
      mesh.visible = false;
    }
    nearby.length = 0;
    if (empty) return;
    clock.value = time;
    const zoom = THREE.MathUtils.clamp(54 / camera.fov, .75, 2.5);
    if (!walkersOnly) {
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const limit = eye.y > 72 ? 2230 * zoom : 442 * zoom;
      for (const { bounds, members, kind } of sections) {
        if (!frustum.intersectsSphere(bounds) || bounds.distanceToPoint(eye) > limit) continue;
        for (const m of members) {
          if (!inPopulation(m.seed, density)) continue;
          m.coverage = presence(kind, m.seed, cycle);
          if (!m.coverage) continue;
          const d = m.position.distanceToSquared(eye);
          if (d < (15 * zoom) ** 2) {
            m.distance = d;
            nearby.push(m);
          } else draw(d < (74 * zoom) ** 2 ? middle : distant, m);
        }
      }
    }
    for (const actor of crowd.distant) {
      walker.coverage = actor.coverage;
      walker.place(actor.position, actor.yaw, actor.scale);
      walker.tint = actor.tint;
      walker.phase = (actor.phase + (actor.journey?.distance ?? 0) / (1.18 * actor.scale)) * 2 * PI;
      walker.stride = actor.journey?.stride ?? 0;
      draw(actor.distance < (74 * zoom) ** 2 ? middle : distant, walker);
    }
    nearby.sort((a, b) => a.distance - b.distance);
    for (const m of nearby) {
      head.center.copy(m.position);
      head.center.y += .93;
      if (!frustum.intersectsSphere(head)) continue;
      if (active.size >= 48) {
        draw(middle, m);
        continue;
      }
      const key = m.seed % 48 + (m.sit ? 48 : 0);
      let models = pool.get(key);
      if (!models) { models = []; pool.set(key, models); }
      let person = models.find((model) => !model.visible);
      if (!person) {
        person = resident(m.seed, m.sit ? 'seated' : 'standing');
        models.push(person);
        group.add(person);
      }
      person.userData.assign?.(m.seed);
      person.visible = true;
      m.writeMatrix(transform.elements);
      transform.decompose(person.position, person.quaternion, person.scale);
      person.userData.animate?.(time, m.coverage);
      active.add(person);
    }
    for (const mesh of batchesAll) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      const { turnout, footstep } = mesh.geometry.attributes;
      for (const attribute of [mesh.instanceMatrix, mesh.instanceColor, turnout, footstep]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, mesh.count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
  };
}
