import { Frustum, Matrix4, Sphere, Vector3, MathUtils } from 'three';
import { activityDensity, inPopulation, presence } from './activity.js';
import pedestrianMap from './pedestrianMap.js';
import strolling from './strolling.js';
import cartClearance from './cartClearance.js';

const tile = (v) => Math.floor(v / 64);

// 以實際位置分區。跨街口後把人移到新格，不再用出生地或固定往返路段裁切。
// 骨架和遠景實例共用同一個人、同一組腳步和朝向。
export default function streetView(actors, limit, walk) {
  const cells = new Map();
  const active = [];
  const near = [];
  const distant = [];
  const view = new Frustum();
  const matrix = new Matrix4();
  const head = new Sphere(new Vector3(), 2.27);
  const move = walk && strolling(actors, pedestrianMap(walk), cartClearance());
  let last = null;
  function locate(person) {
    const { x, z } = person.position;
    const i = tile(x);
    const j = tile(z);
    const id = i * 512 + j;
    if (person.cell && person.cell === cells.get(id)) return;
    person.cell?.people.delete(person);
    if (!cells.has(id)) {
      const center = new Vector3(i * 64 + 32, 26, j * 64 + 32);
      // 32√2 的半對角線、最低碼頭到最高殿頂踏面的高差，以及畫面外投影。
      cells.set(id, { id, bounds: new Sphere(center, 65), people: new Set() });
    }
    person.cell = cells.get(id);
    person.cell.people.add(person);
  }
  actors.forEach(locate);

  const update = (camera, time, cycle) => {
    const dt = last === null ? 0 : MathUtils.clamp(time - last, 0, .15);
    last = time;
    near.length = 0;
    distant.length = 0;
    active.length = 0;
    const eye = camera.position;
    const density = activityDensity('street', cycle) ?? camera.userData.population ?? 1;
    if (density <= 0 || eye.y < 0 || cycle?.hour < 4 || cycle?.hour >= 23) return;
    camera.updateMatrixWorld();
    view.setFromProjectionMatrix(matrix.multiplyMatrices(
      camera.projectionMatrix, camera.matrixWorldInverse,
    ));
    const zoom = MathUtils.clamp(54 / camera.fov, .81, 2.6);
    const quality = camera.userData.quality?.percent ?? 100;
    const detailed = (Math.min(118, 56 + 1.05 * quality) * zoom) ** 2;
    const maxNear = Math.min(limit, Math.ceil(limit * (.34 + quality * .012)));
    const extent = zoom * MathUtils.lerp(442, 2230, MathUtils.smoothstep(eye.y, 52, 185));
    const stall = cycle?.featured?.market;
    for (const { bounds, people } of cells.values()) {
      if (bounds.distanceToPoint(eye) > extent
        || (!view.intersectsSphere(bounds) && bounds.distanceToPoint(eye) > 114)) continue;
      for (const person of people) {
        // Keep the pictured pair together while the market is open.
        person.coverage = ((stall && person.stall === stall) || inPopulation(person.arrival, density))
          ? presence(person.activity, person.arrival, cycle) : 0;
        if (!person.coverage) continue;
        head.center.copy(person.position);
        head.center.y += .87;
        person.distance = head.center.distanceToSquared(eye);
        if (person.distance <= extent * extent) active.push(person);
      }
    }
    move?.(active, dt, eye, time, cycle);
    for (const person of active) {
      if (move) locate(person);
      head.center.copy(person.position);
      head.center.y += .87;
      const d = head.center.distanceToSquared(eye);
      // 畫面外的近鄰仍可將火影或日影投進畫面。
      if (d > 10 ** 2 && !view.intersectsSphere(head)) continue;
      person.distance = d;
      if (d < detailed && eye.y < 232) near.push(person);
      else distant.push(person);
    }
    if (near.length > maxNear) {
      near.sort((a, b) => a.distance - b.distance);
      for (let i = maxNear; i < near.length; i += 1) distant.push(near[i]);
      near.length = maxNear;
    }
  };
  return { update, near, distant, total: actors.length };
}
