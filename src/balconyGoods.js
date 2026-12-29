import * as THREE from 'three';
import { jar } from './streetJars.js';
import petals from './petalSurface.js';
import { wildflowers } from './wildflowers.js';
import { shopShade } from './streetWorkshop.js';

// 靠欄杆的一段織物壓平，下垂部分才逐漸展開皺褶。兩邊都保留完整布幅。
function runner() {
  const shape = new THREE.PlaneGeometry(1, 1, 31, 38);
  const { position, uv } = shape.attributes;
  for (let k = 0; k < position.count; k += 1) {
    const t = uv.getY(k);
    const u = uv.getX(k) - .5;
    const angle = Math.PI * THREE.MathUtils.smoothstep(t, .44, .56);
    const outer = Math.max(.44 - t, 0);
    const inner = Math.max(t - .56, 0);
    const a = 22 * u + .69 * Math.cos(7 * u + 6 * t);
    const loose = outer + inner;
    const y = .081 * Math.sin(angle) - outer * 2.43 - inner * 1.06;
    const z = Math.cos(angle) * (.075 + loose * (.133 + .11 * Math.sin(a)));
    position.setXYZ(k, u * (.96 + loose * .08), y + loose * (.073 * u + .049 * Math.cos(a)), z);
  }
  shape.computeVertexNormals();
  return shape;
}

export default function balconyGoods(scene, mats) {
  const draws = [];
  const model = new THREE.Matrix4();
  const extent = new THREE.Vector3();
  function batch(name, mesh, material, limit) {
    const inst = new THREE.InstancedMesh(mesh, material, limit);
    inst.name = name;
    inst.userData.suburb = true;
    inst.count = 0;
    inst.visible = false;
    inst.frustumCulled = false;
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(inst);
    draws.push(inst);
    return (x, y, z, angle, w, h, d) => {
      if (inst.count >= limit) return false;
      model.makeRotationY(angle).scale(extent.set(w, h, d)).setPosition(x, y, z);
      inst.setMatrixAt(inst.count, model);
      inst.count += 1;
      return true;
    };
  }
  const textile = runner();
  const drape = [0, 1, 2].map((i) => batch('外城晾布', textile, mats[`marketDye${i}`], 32));
  const awning = shopShade();
  const shade = [0, 1, 2].map((i) => batch('外城工坊布棚', awning, mats[`marketDye${i}`], 96));
  const plant = petals();
  const blooms = [2, 3].map((kind) => {
    const flower = wildflowers(kind, 1, 1);
    const p = flower.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      const fan = .53 + .65 * THREE.MathUtils.smoothstep(p.getY(i), .04, .49);
      p.setXYZ(i, p.getX(i) * fan, p.getY(i), p.getZ(i) * fan);
    }
    flower.computeVertexNormals();
    return batch('外城花枝', flower, plant, 32);
  });
  const clay = jar(false, true);
  const vessels = batch('外城水甕', clay, mats.streetware, 46);
  const distant = batch('外城陶器遠景', clay.userData.distant, mats.streetware, 128);
  function vessel(x, y, z, turn, size, seed, distance) {
    const yaw = turn + seed * 4.92;
    const fine = distance < 21 + 18 * size && vessels(x, y, z, yaw, size, size * 1.11, size);
    if (!fine && !distant(x, y, z, yaw, size, size * 1.11, size)) return;
    if (seed < .27) return;
    const flower = blooms[Number(seed < .64)];
    flower(x, y + size * 1.04, z, turn + 5 * seed, size, size * .85, size);
  }
  function clear() {
    for (const draw of draws) draw.count = 0;
  }
  function flush() {
    for (const draw of draws) {
      draw.visible = draw.count > 0;
      if (!draw.visible) continue;
      draw.instanceMatrix.clearUpdateRanges();
      draw.instanceMatrix.addUpdateRange(0, draw.count * 16);
      draw.instanceMatrix.needsUpdate = true;
    }
  }
  return { vessel, drape, shade, clear, flush };
}
