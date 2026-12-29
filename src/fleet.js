import { anchorages, secureBoat } from './anchorage.js';
import { voyages } from './canal.js';
import { followVessel, passages, sailing, mooredView } from './pilotage.js';
import { active, activityDensity, releaseBatch, releasePose } from './activity.js';
import { shipSheds } from './seafront.js';
import tieShip from './moorings.js';
import { paintedShip, livery } from './sailmakers.js';
import * as THREE from 'three';
import { passenger } from './passenger.js';
import { seeded } from './builder.js';
import shipyard, { riggingMaterials, vesselSize } from './shipyard.js';
import { oarWaterline } from './steeringOar.js';

export { sailing };

const { sin, cos, asin } = Math;
const lanes = [
  // 每組半徑對準一個橋孔，第一艘船保留預設觀景點。
  [300, 35, 1.58, 58], [280, 28, -1.39, 127], [320, 30, -1.77, -66],
  [620, 54, 2.05, 54], [640, 52, -1.97, -105], [660, 69, 1.73, -43], [680, 57, -1.65, 121],
  [1120, 70, -1.85, 158], [1180, 73, 2.23, -88], [1240, 84, 1.76, 53], [1280, 68, -2.14, 188],
  [1140, 69, 1.54, 40], [1200, 84, -1.28, -169], [1260, 77, -1.95, -41],
];

export function routes(seed = 6317) {
  const rng = seeded(2775 ^ (seed ^ 6317));
  const ships = [];
  lanes.forEach(([r, count, speed, first], lane) => {
    const group = passages(r, count, lane, seed);
    group.forEach((channel,i) => {
      const a = asin(first/r) + (channel?.offset ?? 0);
      // Draw even for a close-up so later vessels keep their seeded sequence.
      const type = i ? Math.floor(rng() * 4) : lane % 4;
      ships.push({ a, r, speed, channel, type: channel?.fixedType ?? type });
    });
  });
  // 閒置船收帆、泊在船塢的兩道深槽內。
  // 四座船塢各停靠一種待發船，保留漁具、張篷和前帆。中央主帆全部收束。
  const ready = new Map([[0, 0], [3, 1], [12, 2], [14, 3]]);
  shipSheds.forEach((shed, i) => {
    const type = ready.get(i) ?? 3;
    ships.push({ a: shed.angle + .00748, r: 1065, speed: 0, type, shed, outfitted: ready.has(i) });
  });
  // 運河隊列接在舊泊船之後，保留船塢既有的船色和索具編號。
  const anchored = anchorages(seed);
  ships.push(...voyages(seed, anchored), ...anchored);
  return ships;
}

export default function fleet(scene, sea, seed = typeof window === 'undefined' ? 6317 : Math.floor(Math.random() * 1e9)) {
  const materials = riggingMaterials(sea.time);
  scene.userData.lightVessel?.(materials.planks);
  scene.userData.lightVessel?.(materials.sail);
  const ships = routes(seed);
  // 跟船快轉只改變運河船隊。波浪、日照、環港船與街上行人維持原來的時間。
  const canalShips = ships.filter((ship) => ship.passage);
  const anchored = ships.filter((ship) => ship.anchor);
  const nextSchedule = seeded(seed ^ 0x53aa1e67);
  let firstVoyage = true;
  const passage = {
    offset: 0,
    aboard: null,
    board() {
      // Reuse the same hulls and crew. A deliberate new trip gets a new traffic
      // schedule, while seeking, pausing and switching detail keep the old one.
      if (!firstVoyage) {
        const plan = voyages(Math.floor(nextSchedule() * 1e9), anchored);
        canalShips.forEach((ship, i) => { ship.passage = plan[i].passage; });
      }
      firstVoyage = false;
    },
  };
  sea.passage = passage;
  sea.follow = (eye,index,t,step) => followVessel(eye,ships[index],t,step);
  const docked = ships.filter((ship) => !ship.speed);
  const berthsByIndex = docked.map((ship) => ships.indexOf(ship));
  const spares = new Map(docked.filter((t) => t.outfitted).map((t) => [t.type, t]));
  sea.atBerth = (eye, aim, i) => mooredView(eye, aim, ships[i], spares.get(ships[i].type));
  const detailed = [];
  const root = new THREE.Group();
  root.userData.dynamic = true;
  root.name = '環港船隊';
  scene.add(root);
  // 客船航行時升帆。收束在桁上的帆另成一批，只給泊靠的船使用。
  const berth = 4;
  const variant = (track) => {
    if (track.speed) return track.type;
    if (track.anchor && track.type === 2) return berth + 3;
    return track.outfitted ? berth + 1 + track.type : berth;
  };
  const library = [0, 1, 2, 3, 3, 0, 1, 2, 3].map((type, index) => {
    const build = (detail, far = false) => shipyard(type, materials, detail, index >= berth, index > berth, far);
    let model;
    return {
      low: build(false, false),
      far: build(false, true),
      // 特寫只在靠近該型船時建立一次。
      get high() {
        model ??= build(true, false);
        return model;
      },
      size: vesselSize(type),
      paint: new Map(),
    };
  });
  const makeBatch = (group) => group.children.map(({ geometry, material }) => {
    const mesh = new THREE.InstancedMesh(geometry, material, ships.length);
    const owners = new THREE.InstancedBufferAttribute(new Float32Array(ships.length), 1);
    geometry.setAttribute('owner', owners.setUsage(THREE.DynamicDrawUsage));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  });
  const distant = library.map(({ low }) => makeBatch(low));
  const farBatches = library.map(({ far }) => makeBatch(far));
  const allBatches = distant.concat(farBatches);
  const sailingBatches = [...distant.slice(0, berth), ...farBatches.slice(0, berth)];
  let suspended = false;
  let retainedVessel = null;
  const obj = new THREE.Object3D();
  function outfit(index, track) {
    const { type } = track;
    const ship = paintedShip(library[variant(track)], livery(index));
    const berths = [[0, .807, -4.36, .21], [-.64, .705, 1.62, .35], [.39, .697, 3.76, -.27]];
    if (type === 3) berths.push([-.54, .698, -1.83, -.3], [.54, .698, -1.86, -.15]);
    if (track.speed) berths.forEach(([x, y, z, facing], i) => {
      const person = passenger(index + i * 3, i === 2 ? 'seated' : 'standing');
      person.position.set(x, y, z);
      person.rotation.y = facing;
      ship.add(person);
    });
    return ship;
  }
  const nearest = [];
  const frustum = new THREE.Frustum();
  const transform = new THREE.Matrix4();
  // 水面同時繪製船和它的倒影，剔除時預留倒映的桅杆高度。
  const hull = new THREE.Sphere(new THREE.Vector3(), 14);
  return (camera, seconds, cycle) => {
    const eye = camera.position;
    frustum.setFromProjectionMatrix(transform.multiplyMatrices(
      camera.projectionMatrix, camera.matrixWorldInverse,
    ));
    nearest.length = 0;
    let berthDistance = 48;
    sea.berth?.set(9e4, 9e4, 0, 1);
    for (const batch of allBatches) for (const mesh of batch) mesh.count = 0;
    const populated = activityDensity('fleet', cycle) !== 0;
    // 只關航行船隊時，搭船模式仍保留所在船隻。人口總數為零時維持原本的空景航線。
    const aboard = cycle?.population === 0 ? null : passage.aboard;
    // 停航期間下船或將總人口降到零，連原本保留的座船也一併釋放。
    if (!populated && (!suspended || (retainedVessel != null && retainedVessel !== aboard))) {
      for (const batch of sailingBatches) batch.forEach(releaseBatch);
      ships.forEach((track, i) => {
        if (track.speed && i !== aboard) track.ship?.traverse(releasePose);
      });
    }
    suspended = !populated;
    retainedVessel = populated ? null : aboard;
    // 電影版需要 62 公尺內的船身骨架計算槳葉水線。效能版只保留船首浪及尾流，
    // 近景以外的船帆和船身可合批繪製。
    const fast = camera.userData.quality?.performance === true;
    const range = fast ? 32 : Math.min(118, 65 + (camera.userData.quality?.percent ?? 100));
    const farRange = fast ? 155 : 260;
    // 停航時只更新船塢。先隱藏上一幀的近船，避免留下船員或位置錯亂的投影。
    for (const ship of detailed) ship.visible = false;
    const show = (track, i) => {
      if (track.speed && i !== aboard && !active('fleet', i, cycle)) return;
      const { type } = track;
      const [x, z, yaw, rate, curve, opacity = 1, serial = 0] = sailing(
        track, track.passage ? seconds + passage.offset : seconds,
      );
      if (!opacity) return;
      const identity = i + 179 * serial + (seed ^ 6317);
      const scale = track.channel?.scale ?? track.passage?.scale ?? 1;
      const d = Math.hypot(eye.x - x, eye.z - z, eye.y);
      if (d > (eye.y < 0 ? 74 : eye.y < 60 ? 1600 : 6800)) return;
      hull.center.set(x, 0, z);
      if (d > 125 && !frustum.intersectsSphere(hull)) return;
      const phase = seconds * 1.28 + 1.72 * i;
      obj.scale.setScalar(scale);
      obj.position.set(x, .043 * sin(phase) + .022 * cos(phase * .75), z);
      obj.rotation.set(.009 * cos(phase), yaw, .023 * sin(phase * 1.29), 'YXZ');
      if (d < range && opacity === 1) {
        if (!track.ship || track.identity !== identity) {
          track.identity = identity;
          track.ship = outfit(identity, track);
          if (track.anchor) {
            track.adjust = secureBoat(track.ship, track, library[type].size, materials.planks);
          }
          if (track.shed) {
            track.adjust = tieShip(track.ship, track, library[type].size, materials.planks);
          }
        }
        if (!track.ship.parent) {
          root.add(track.ship);
          detailed.push(track.ship);
        }
        track.ship.visible = true;
        track.ship.scale.copy(obj.scale);
        track.ship.position.copy(obj.position);
        track.ship.quaternion.copy(obj.quaternion);
        track.adjust?.();
        if (track.shed) {
          if (d < berthDistance) {
            berthDistance = d;
            sea.berth?.set(x, z, sin(yaw), cos(yaw));
          }
        }
      } else {
        obj.updateMatrix();
        const tier = d > farRange ? farBatches : distant;
        for (const mesh of tier[variant(track)]) {
          mesh.geometry.attributes.owner.setX(mesh.count, livery(identity) + .25 * (1 - opacity));
          mesh.setMatrixAt(mesh.count, obj.matrix);
          mesh.count += 1;
        }
      }
      if (track.speed && d < 390) nearest.push({ d, x, z, yaw, track, rate, curve, scale, opacity });
    };
    if (populated) ships.forEach(show);
    else {
      docked.forEach((track, index) => show(track, berthsByIndex[index]));
      if (aboard != null && ships[aboard]?.speed) show(ships[aboard], aboard);
    }
    for (let i = detailed.length - 1; i >= 0; i -= 1) {
      if (!detailed[i].visible) {
        root.remove(detailed[i]);
        detailed.splice(i, 1);
      }
    }
    for (const batch of allBatches) {
      for (const mesh of batch) {
        mesh.visible = mesh.count > 0;
        if (!mesh.visible) continue;
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
        mesh.instanceMatrix.needsUpdate = true;
        const { owner } = mesh.geometry.attributes;
        owner.clearUpdateRanges();
        owner.addUpdateRange(0, mesh.count);
        owner.needsUpdate = true;
      }
    }
    nearest.sort((a, b) => a.d - b.d);
    const wakeCount = fast ? 4 : sea.wake.length;
    sea.wakeLimit.value = nearest[wakeCount]?.d ?? 390;
    sea.wake.forEach((data, i) => {
      const wake = i < wakeCount ? nearest[i] : null;
      if (wake) {
        const { type } = wake.track;
        const { half, long } = library[type].size;
        data.set(wake.x, wake.z, sin(wake.yaw), cos(wake.yaw));
        sea.vesselForms[i].set(half * wake.scale, long * wake.scale, wake.rate * wake.opacity, wake.curve);
        if (!fast && sea.oars && wake.d < 62 && wake.opacity === 1) {
          const { oars } = library[type].low.userData;
          oarWaterline(sea.oars[2 * i], wake.track.ship, oars[0]);
          oarWaterline(sea.oars[2 * i + 1], wake.track.ship, oars[1]);
          return;
        }
      } else {
        data.set(9e4, 9e4, 0, 1);
        sea.vesselForms[i].set(0, 0, 0, 0);
      }
      if (sea.oars) {
        sea.oars[2 * i].set(9e4, 9e4, 0, 0);
        sea.oars[2 * i + 1].set(9e4, 9e4, 0, 0);
      }
    });
  };
}
