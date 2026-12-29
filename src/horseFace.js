import * as THREE from 'three';
import { seeded } from './builder.js';
import { brass, edge, hide, sides } from './saddlery.js';

const { sin, cos, PI } = Math;
const tau = 2 * PI;
const hair = [0x291a17, .61, 0, 7];
const hideSkin = [0xffffff, .62, 0, -2];
const horn = [0x120e0d, .46];

// 只在近景網格初建時，沿眼眶和鼻翼外圈投射到頭部曲面。
// 外圈略埋入原皮膚，末兩層逐漸銜接表面法線，避免出現貼片式硬邊。
function fitRim(shell, body, side, count, nasal) {
  const { position } = shell.attributes;
  const base = body.attributes;
  const axis = nasal ? new THREE.Vector3(-.646 * side, 0, -.763) : new THREE.Vector3(-side, 0, 0);
  const ray = new THREE.Ray(new THREE.Vector3(), axis);
  const tri = new THREE.Triangle();
  const nearby = [];
  const a = new THREE.Vector3();
  const center = new THREE.Vector3().fromBufferAttribute(position, count - 1);
  for (let i = 0; i < body.index.count; i += 3) {
    a.fromBufferAttribute(base.position, body.index.getX(i));
    if (a.distanceToSquared(center) < .011) nearby.push(i);
  }
  const edits = [];
  const point = new THREE.Vector3();
  const hit = new THREE.Vector3();
  for (let i = position.count - count * 3; i < position.count; i += 1) {
    const layer = Math.floor((position.count - 1 - i) / count);
    const t = [1, .79, .41][layer];
    const margin = [-.003, .0004, .0023][layer];
    point.fromBufferAttribute(position, i);
    ray.origin.copy(point).addScaledVector(axis, -.087);
    for (const j of nearby) {
      const ids = body.index.array;
      const u = ids[j];
      const v = ids[j + 1];
      const w = ids[j + 2];
      tri.setFromAttributeAndIndices(base.position, u, v, w);
      if (!ray.intersectTriangle(tri.a, tri.b, tri.c, true, hit)) continue;
      const weights = tri.getBarycoord(hit, a);
      if (!weights) continue;
      const n = new THREE.Vector3().fromBufferAttribute(base.normal, u).multiplyScalar(weights.x)
        .addScaledVector(tri.b.fromBufferAttribute(base.normal, v), weights.y)
        .addScaledVector(tri.c.fromBufferAttribute(base.normal, w), weights.z).normalize();
      hit.addScaledVector(n, margin);
      point.lerp(hit, t);
      position.setXYZ(i, point.x, point.y, point.z);
      edits.push([i, t, n]);
      break;
    }
  }
  shell.computeVertexNormals();
  const { normal } = shell.attributes;
  edits.forEach(([i, t, n]) => {
    a.fromBufferAttribute(normal, i).lerp(n, t).normalize();
    normal.setXYZ(i, a.x, a.y, a.z);
  });
}

// 從中央往外逐圈塑形。鏡射時翻轉索引，讓眼瞼和鼻孔內側都能遮擋背面的光。
function rings(shop, side, paint, profile, count, point, body) {
  const vertices = [];
  const indices = [];
  const pigments = [];
  const coords = [];
  profile.forEach((row, layer) => {
    for (let j = 0; j < count; j += 1) {
      const a = tau * j / count;
      const [x, y, z, color, dye = 0, u = 0, v = 0] = point(cos(a), sin(a), row);
      const k = vertices.length / 3;
      vertices.push(side * x, y, z);
      pigments.push([color, dye]);
      coords.push(u, v);
      if (!layer) continue;
      const next = j + 1 < count ? k + 1 : k + 1 - count;
      indices.push(k - count, next - count, k, k, next - count, next);
    }
  });
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  shell.setIndex(side < 0 ? indices.reverse() : indices);
  if (body) fitRim(shell, body, side, count, paint[3] === -3);
  else if (paint[3] === -1) {
    // 由角膜拋物線求解析法線，避免反光在瞳孔中心呈放射狀斷裂。
    const normals = [];
    for (let j = 0; j < coords.length; j += 2) {
      const u = 25.4 * coords[j] * .022;
      const v = 25.4 * coords[j + 1] * .022;
      normals.push(side, v, u + .196 - .09 * v);
    }
    shell.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    shell.normalizeNormals();
  } else shell.computeVertexNormals();
  shop.add(paint, shell, (x, y, z, color, attr, k) => {
    const [tint, dye] = pigments[k / 4];
    color.setHex(tint);
    attr[k + 3] = dye;
  });
  if (paint[3] === -1 || paint[3] === -3) shell.attributes.uv.array.set(coords);
}

// 馬的瞳孔為橫長形，角膜曲率連續至上下眼瞼。薄薄的瞼緣壓進毛皮。
function eye(shop, side, body) {
  const shape = (x, y, [r, offset, color, dye]) => {
    const u = x * r * .0297;
    const v = y * r * (y > 0 ? .0144 : .0121) * (1 - .28 * x * x);
    const bulge = .124 - 12.7 * (u * u + v * v) - .196 * u + offset;
    return [bulge, 1.934 + v + .09 * u, 1.104 + u, color, dye, u / .022, v / .022];
  };
  rings(shop, side, [0xffffff, .118, 0, -1],
    [.0001, .22, .46, .64, .78, .92, 1.055].map((r) => [r, 0, 0xffffff]), 36, shape);
  rings(shop, side, hideSkin, [
    [.94,-.0013,0x351d18], [1,.0016,0x1f1614], [1.14,.0027,0x34231e],
    [1.26,.0013,0x42332d,.14], [1.4,-.003,0x442f29,.37],
    [1.72,-.004,0x927a64,.73], [1.93,-.008,0x97816c,.88], [2.2,-.034,0x998579,.95],
  ], 36, shape, body);
  const random = seeded(442 + side);
  for (let i = 0; i < 17; i += 1) {
    const a = .34 + (i + random()) * .145;
    const [x,y,z] = shape(cos(a), sin(a), [1.115, .0021]);
    const length = .008 + .009 * random();
    shop.tube(hair, [[x * side,y,z], [(x + length * .52) * side,y + .0004,z - .002],
      [(x + length) * side,y + .002 + random() * .008,z - .003 - random() * .005]],
    (t) => .00082 * (1 - t), 3, 4);
  }
}

function muzzle(shop, side, body) {
  rings(shop, side, [0xffffff,.68,0,-3], [
    [.0001,-.013,0x030203], [.51,-.012,0x060405], [.73,-.008,0x0d0809],
    [.9,-.001,0x140e0f], [1,.002,0x2c2022], [1.19,.006,0x3d3030],
    [1.35,.001,0x403434], [1.59,-.002,0x483e3b], [1.83,-.011,0x4e413c,.12],
    [1.95,-.033,0x57433b,.24],
  ], 36, (x,y,[r,offset,color,dye]) => {
    const u = r * .0169 * x * (1 - .176 * y) + r * .002 * y + y * y * .0049 * r;
    const v = r * .0255 * y;
    const h = offset - 3.1 * u * u - 2.3 * v * v + (.003 * x + .007 * y) * Math.min(1, r);
    return [.071 + h * .646 - .763 * u, 1.652 + v, 1.375 + .763 * h + .646 * u, color, dye, r, y];
  }, body);
  const p = (x,y,z) => [side * x,y,z];
  shop.tube(horn, [p(.057,1.625,1.26), p(.061,1.589,1.3), p(.043,1.557,1.359),
    p(0,1.558,1.385)], (t) => .0036 + .001 * sin(t * PI), 18, 6);
  const random = seeded(123 + side);
  for (let i = 0; i < 19; i += 1) {
    const a = .45 + (i + random()) * .058;
    const z = 1.36 + .069 * cos(a);
    const x = .069 * sin(a);
    const y = 1.582 + random() * .033;
    const span = .013 + random() * .021;
    const drop = .005 + random() * .021;
    shop.tube(hair, [p(x*.9,y,z-.004),p(x+.006,y-.003,z+.006),
      p(x+span*sin(a),y-drop,z+.007*cos(a))], (t) => .00036*(1-t), 3, 3);
  }
}

// 耳基與頭顱相交，耳背圓弧包住向前翻折的軟骨。
function ear(shop, side) {
  rings(shop, side, hideSkin, [
    [.0001,-.021,0x33241b], [.36,-.015,0x513c33], [.62,.007,0x88594a],
    [.75,.021,0x573b30], [.858,.027,0xa9866d,.63], [.94,.023,0xcab19e,.85],
    [1,.013,0xe4d5c4,.97], [.94,-.013,0xcebbb0,.96],
    [.69,-.032,0xb5a393,.93], [.0001,-.048,0xa69994,.93],
  ], 25, (x,y,[r,offset,color,dye]) => {
    const v = r * y;
    const tip = Math.max(0,v);
    const u = .039 * x * r * (1 - .72 * tip);
    const h = 2.139 + .1085 * v;
    const slope = side < 0 ? .027 : .017;
    return [.079 + slope * v - u, h, .943 + .052 * v + .021 * v * v + offset - .41 * u,
      color, dye];
  });
}

function tack(shop, side) {
  const p = (x,y,z) => [side*x,y,z];
  const stud = (paint, x,y,z,w,h) => shop.add(paint, new THREE.SphereGeometry(1,16,9)
    .scale(w,h,h).translate(...p(x,y,z)));
  stud(brass,.131,1.986,1.012,.018,.021);
  stud(brass,.087,1.687,1.247,.016,.018);
  stud(brass,.128,1.845,1.091,.015,.032);
  stud([0x29504d,.245,.14],.141,1.845,1.091,.011,.018);
  const ring = (x,y,z,r,w) => shop.add(brass, new THREE.TorusGeometry(r,w,7,26)
    .rotateY(PI / 2).translate(...p(x,y,z)));
  ring(.14,1.845,1.091,.019,.0022);
  ring(.095,1.615,1.27,.049,.0065);
  for (let i = 0; i < 10; i += 1) {
    const a = tau * i / 10;
    shop.bead(brass,p(.136,1.845+.025*cos(a),1.091+.025*sin(a)),.0032);
  }
  for (let i = 0; i < 7; i += 1) {
    const t = i / 7;
    shop.bead(brass, p(.09+.045*t,1.691+t*.14,1.234-t*.131),.0043);
  }
}

export default function face(shop, low, fur, body) {
  for (const s of sides) {
    const p = (x,y,z) => [x*s,y,z];
    if (low) shop.tube(fur, [p(.058,2.047,.941),p(.069,2.132,.934),p(.096,2.207,.975),
      p(.103,2.247,.997)], (t) => .036 * (1-t)**.59 * (1 + .64 * sin(PI*t)), 12, 12, 1.3);
    shop.tube(hide,[p(0,2.098,.891),p(.11,2.041,.979),p(.132,1.907,1.027),
      p(.121,1.83,1.102),p(.079,1.692,1.234),p(.094,1.615,1.27)],.017,21,10,.65);
    if (!low) {
      ear(shop,s);
      eye(shop,s,body);
      muzzle(shop,s,body);
      tack(shop,s);
    }
  }
  // 額帶和鼻革跨過正中央，皮帶邊緣共用切線。
  shop.tube(hide,[[-.004,1.607,1.213],[-.084,1.669,1.243],[-.088,1.726,1.295],
    [-.048,1.739,1.355],[0,1.743,1.374],[.048,1.739,1.355],
    [.088,1.726,1.295],[.084,1.669,1.243],[.004,1.607,1.213]],.015,34,11);
  if (low) return;
  shop.tube(edge,[[-.131,1.988,1.012],[-.117,2.004,1.06],[-.092,2.017,1.132],
    [-.047,2.025,1.173],[0,2.026,1.19],[.047,2.025,1.173],[.092,2.017,1.132],
    [.117,2.004,1.06],[.131,1.988,1.012]],.0156,34,10);
}
