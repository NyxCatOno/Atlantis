import * as THREE from 'three';
import clearBrazierLeaves from './brazierClearance.js';
import { seeded } from './builder.js';
import { husk } from './botany.js';
import { releasePlants } from './groundCover.js';
import petals from './petalSurface.js';
import { overhang, undergrowth, wildflowers } from './wildflowers.js';

function spread(geometry, top = Infinity) {
  const { position } = geometry.attributes;
  let radius = 0;
  for (let i = 0; i < position.count; i += 1) {
    if (position.getY(i) > top) continue;
    radius = Math.max(radius, Math.hypot(position.getX(i), position.getZ(i)));
  }
  return radius;
}

// 從棕櫚樹皮實際輪廓取得花台高度範圍內的底徑，包含主幹的彎曲和節疤。
function clearPalms(scene, cells, catalog) {
  const widths = new Map();
  for (const mesh of scene.children) {
    if (!mesh.isInstancedMesh || mesh.material !== husk) continue;
    const trunk = spread(mesh.geometry, .2);
    const m = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count * 16; i += 16) {
      const x = m[i + 12];
      const z = m[i + 14];
      const radius = trunk * Math.hypot(m[i], m[i + 2]) + .008;
      for (const { u, v, entries } of cells.values()) {
        if (Math.abs(u - x) > 10 || Math.abs(v - z) > 10) continue;
        for (const plant of entries) {
          const matrix = plant.transform.elements;
          if (plant.variety === 12 || Math.abs(matrix[13] - m[i + 13]) > .025) continue;
          const distance = Math.hypot(plant.x - x, plant.z - z);
          if (distance > 1.5) continue;
          if (!widths.has(plant.variety)) {
            const [near, middle] = catalog[plant.variety];
            widths.set(plant.variety, Math.max(spread(near.geometry), spread(middle.geometry)));
          }
          const reach = Math.hypot(matrix[0], matrix[2]) * widths.get(plant.variety);
          if (distance >= radius + reach) continue;
          // 小盆先沿徑向外移，再收攏枝葉，保持根部位於石沿內的土中。
          const target = Math.max(distance, Math.min(.87, radius + reach));
          const stretch = Math.min(1, (target - radius) / reach);
          plant.x = x + (distance ? (plant.x - x) / distance : 1) * target;
          plant.z = z + (distance ? (plant.z - z) / distance : 0) * target;
          plant.transform.scale(new THREE.Vector3(stretch, 1, stretch))
            .setPosition(plant.x, matrix[13], plant.z);
        }
      }
    }
  }
}

// 草本依植株實際高度與鏡頭距離分級。花心、莖與著生位置不受切換影響。
// 遠處沿用稀草紋理，近處以整株幾何替代，兩者不重疊。
export default function flowerbeds(herbs) {
  const random = seeded(96183);
  const cells = new Map();
  const matrix = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  function plant(index, x, y, z, yaw, w, h) {
    const u = Math.round(x / 16) * 16;
    const v = Math.round(z / 16) * 16;
    const key = u * 10000 + v;
    if (!cells.has(key)) cells.set(key, { u, v, entries: [] });
    const variety = index + Number(index < 4 && random() < .5) * 4;
    const size = (.74 + h * .31) * (.87 + random() * .26);
    // Rotate each trailing vine around its own root and vary its breadth.
    const azimuth = index === 12 ? yaw + .41 * Math.sin(x * 9.7 + z * 13.4) : yaw;
    const breadth = index === 12 ? .87 + .13 * Math.sin(x * 51.1 - z * 16.8) : 1;
    matrix.makeRotationY(azimuth).scale(scale.set(w * breadth, h, w)).setPosition(x, y, z);
    const light = .72 + .35 * random();
    const color = new THREE.Color(light, light * (.9 + .16 * random()), light * (.79 + .26 * random()));
    cells.get(key).entries.push({
      x, y: y + .53 * h, z, color, transform: matrix.clone(), variety, size,
    });
  }

  // 王島的低籬原有固定寬度，從靜態矩陣讀取四邊，維持原來的步行淨寬。
  function hedges(scene, surface) {
    const rng = seeded(5716);
    for (const mesh of scene.children) {
      if (!mesh.isInstancedMesh || mesh.material !== surface) continue;
      const m = mesh.instanceMatrix.array;
      for (let i = 0; i < mesh.count * 16; i += 16) {
        const x = m[i + 12];
        const y = m[i + 13] + m[i + 5] / 2;
        const z = m[i + 14];
        if (Math.hypot(x, z) > 240 || Math.abs(m[i + 5] - .55) > .01) continue;
        const w = Math.abs(m[i]) / 2;
        const d = Math.abs(m[i + 10]) / 2;
        for (const s of [-1, 1]) {
          for (let u = -w + .11; u < w; u += .27 + .126 * rng()) {
            plant(12, x + u, y, z + d * s, s > 0 ? 0 : Math.PI, 1, .73 + .56 * rng());
          }
          for (let v = -d + .11; v < d; v += .27 + .126 * rng()) {
            plant(12, x + w * s, y, z + v, Math.PI * .5 * s, 1, .73 + .56 * rng());
          }
        }
      }
    }
  }

  function install(scene, hedgeMaterial) {
    const material = petals();
    const root = new THREE.Group();
    root.name = '御苑與港岸花草';
    root.userData.dynamic = true;
    scene.add(root);
    const draws = [];
    function batch(label, geometry, surface, count, shadows = true) {
      const mesh = new THREE.InstancedMesh(geometry, surface, count);
      mesh.name = label;
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.frustumCulled = false;
      draws.push(mesh);
      root.add(mesh);
      return mesh;
    }
    const distantHerbs = batch('遠草', herbs.geometry, herbs.mat, 16200, false);
    const catalog = [];
    for (let code = 0; code < 12; code += 1) {
      const kind = code % 4;
      if (code < 8) {
        const type = Math.floor(code / 4);
        catalog.push([
          batch('花萼與雄蕊', wildflowers(kind, type, 0), material, 90),
          batch('花叢', wildflowers(kind, type, 1), material, 250),
          batch('遠花', wildflowers(kind, type, 2), material, 1420, false),
        ]);
      } else {
        catalog.push([
          batch('草葉與嫩芽', undergrowth(kind, 0), material, 110),
          batch('灌木', undergrowth(kind, 1), material, 560),
          distantHerbs,
        ]);
      }
    }
    catalog.push([
      batch('綠籬細枝', overhang(0), material, 180),
      batch('綠籬外葉', overhang(1), material, 930),
    ]);
    // Allocate a shared close-up only the first time its species comes
    // within arm's reach. The finer mesh replaces its ordinary draw.
    const details = new Map();
    const mobile = globalThis.matchMedia?.('(pointer: coarse)').matches;
    const maxDetail = mobile ? 4 : 18;
    function macro(code) {
      if (!details.has(code)) {
        let geometry;
        if (code < 8) geometry = wildflowers(code % 4, Math.floor(code / 4), -1);
        else if (code < 12) geometry = undergrowth(code % 4, -1);
        else geometry = overhang(-1);
        details.set(code, batch('Leaf and petal detail', geometry, material, maxDetail));
      }
      return details.get(code);
    }
    function place(mesh, plant) {
      if (mesh.count >= mesh.instanceMatrix.count) return;
      mesh.setMatrixAt(mesh.count, plant.transform);
      mesh.setColorAt(mesh.count, plant.color);
      mesh.count += 1;
    }
    const close = [];
    let filled = false;
    const last = new THREE.Vector3(0, -900, 0);
    const facing = new THREE.Vector3();
    const previous = new THREE.Vector3();
    const frustum = new THREE.Frustum();
    const projView = new THREE.Matrix4();
    const pt = new THREE.Vector3();
    let field = 0;
    let lastQuality = -1;
    let lastSealed = false;
    let lastFlora;
    return (camera) => {
      const { flora, percent } = camera.userData.quality ?? {};
      if (flora === 0) {
        if (lastFlora !== 0) releasePlants(root);
        lastFlora = flora;
        return;
      }
      const eye = camera.position;
      const quality = flora ?? percent ?? 50;
      const sealed = Boolean(camera.userData.templeSealed);
      camera.getWorldDirection(facing);
      if (lastFlora === flora && last.distanceToSquared(eye) < .021 && Math.abs(camera.fov - field) < 2
        && previous.dot(facing) > .997 && quality === lastQuality && sealed === lastSealed) return;
      lastQuality = quality;
      lastFlora = flora;
      lastSealed = sealed;
      last.copy(eye);
      previous.copy(facing);
      field = camera.fov;
      const zoom = THREE.MathUtils.clamp(51 / field, .94, 1.51);
      root.visible = !sealed && eye.y < 260 && eye.y > 0;
      if (!root.visible) return;
      camera.updateMatrixWorld();
      projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projView);
      const { planes } = frustum;
      if (!filled && eye.x * eye.x + eye.z * eye.z < 315 * 315) {
        hedges(scene, hedgeMaterial);
        clearPalms(scene, cells, catalog);
        clearBrazierLeaves(cells, catalog);
        filled = true;
      }
      draws.forEach((mesh) => { mesh.count = 0; });
      const budget = quality < 50 ? 0 : Math.min(maxDetail, quality === 100 ? 18 : 10);
      const reach = flora === 50 ? .72 : 1;
      close.length = 0;
      for (const { u, v, entries } of cells.values()) {
        if ((u - eye.x) ** 2 + (v - eye.z) ** 2 > (232 * reach + 16) ** 2) continue;
        // 整格位於視錐外側時直接跳過，保留鄰近相機的格以承接腳邊投影。
        if ((u - eye.x) ** 2 + (v - eye.z) ** 2 > 24 ** 2) {
          pt.set(u, eye.y, v);
          if (planes[0].distanceToPoint(pt) < -18 || planes[1].distanceToPoint(pt) < -18
            || planes[4].distanceToPoint(pt) < -18 || planes[5].distanceToPoint(pt) < -18) continue;
        }
        for (const p of entries) {
          const dx = p.x - eye.x;
          const dy = p.y - eye.y;
          const dz = p.z - eye.z;
          const sq = dx * dx + dy * dy + dz * dz;
          const flower = p.variety < 8;
          if (p.variety === 12 && sq > 24 * 24) continue;
          if (sq > ((flower ? 66 : 232) * reach) ** 2) continue;
          const forward = dx * facing.x + dy * facing.y + dz * facing.z;
          // 近處保留全方位投影與腳邊花草，8 公尺外按實際視錐剔除畫面外植株。
          if (sq > 64) {
            pt.set(p.x, p.y, p.z);
            const margin = -1.8;
            if (planes[0].distanceToPoint(pt) < margin || planes[1].distanceToPoint(pt) < margin
              || planes[2].distanceToPoint(pt) < margin || planes[3].distanceToPoint(pt) < margin
              || planes[4].distanceToPoint(pt) < margin) continue;
          } else if (forward < -3.5 && forward * forward > sq * .01) continue;
          const options = catalog[p.variety];
          const size = p.size * zoom;
          if (budget && sq < Math.min(2.75, 1.71 * size) ** 2 && forward > -.56) {
            // Prefer the flowers actually in front of the lens. Plants at
            // our feet can otherwise take the whole close-up budget.
            const offAxis = Math.max(0, Math.sqrt(sq) - forward);
            close.push({ plant: p, distance: (sq + offAxis * offAxis) / (size * size) });
            continue;
          }
          const near = (flower ? 5.6 : 4.35) * size;
          const mid = (flower ? 15.7 : 11.5) * size;
          let mesh = options[2] || options[1];
          if (sq < mid * mid && options[1].count < options[1].instanceMatrix.count) mesh = options[1];
          if (sq < near * near && options[0].count < options[0].instanceMatrix.count) mesh = options[0];
          place(mesh, p);
        }
      }
      close.sort((a, b) => a.distance - b.distance);
      close.forEach(({ plant }, i) => {
        const [near, middle] = catalog[plant.variety];
        let mesh = i < budget ? macro(plant.variety) : near;
        if (mesh.count >= mesh.instanceMatrix.count) mesh = middle;
        place(mesh, plant);
      });
      for (const mesh of draws) {
        mesh.visible = mesh.count > 0;
        if (!mesh.visible) continue;
        for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
          attr.clearUpdateRanges();
          attr.addUpdateRange(0, mesh.count * attr.itemSize);
          attr.needsUpdate = true;
        }
      }
    };
  }
  return { plant, install };
}
