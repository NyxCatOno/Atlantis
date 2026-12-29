import * as THREE from 'three';
import { breakwater } from './breakwater.js';
import sprayBurst from './sprayBurst.js';
import { fragmentSlots } from './parcelLaunch.js';

// One row of the lookup holds 256 particle states, four RGBA texels each.
// Main view, mirrored spray and surface impacts share this exact table.
const slots = 256;
const stride = 16;
const rowLength = slots * stride;

export default function encounters(group, time) {
  const collisionTable = { value: null };
  const hasCollisions = { value: false };
  const packets = new Map();
  const sent = new Set();
  let worker;
  let pending;
  let broken = false;
  let current;
  let cursor = 0;
  let used = 0;
  const touched = new Set();
  const dirty = new Set();
  function remember(key, changes) {
    packets.set(key, changes);
    if (packets.size > 4) packets.delete(packets.keys().next().value);
    return changes;
  }

  // Once a view has its first packet, predict the next crest off the
  // render thread. Cold jumps and unsupported workers use the same solver.
  function predict(key, eye, second, side, attributes) {
    if (broken || pending || packets.has(key) || typeof Worker === 'undefined') return;
    function fallback() {
      worker?.terminate();
      worker = null;
      pending = null;
      broken = true;
    }
    try {
      if (!worker) {
        worker = new Worker(new URL('./sprayWorker.js', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => {
          if (data.key === pending) remember(data.key, data.changes);
          pending = null;
        };
        worker.onerror = fallback;
      }
      pending = key;
      const source = sent.has(side) ? null : {
        origin: attributes.origin.array, launch: attributes.launch.array,
      };
      worker.postMessage({ key, eye, second, side, source });
      sent.add(side);
    } catch {
      fallback();
    }
  }
  function release() {
    if (!collisionTable.value) return;
    worker?.terminate();
    worker = null;
    pending = null;
    packets.clear();
    sent.clear();
    touched.clear();
    current = null;
    for (const bank of group.children) {
      const { geometry } = bank.children[1];
      geometry.instanceCount = geometry.attributes.origin.count - fragmentSlots;
    }
    collisionTable.value.dispose();
    collisionTable.value = null;
  }

  function write(changes, now) {
    const table = collisionTable.value;
    const { data } = table.image;
    if (current !== changes || (cursor && now < changes[cursor - 1].time)) {
      for (const row of touched) {
        data.fill(0, row * rowLength, (row + 1) * rowLength);
        dirty.add(row);
      }
      touched.clear();
      current = changes;
      cursor = 0;
      used = 0;
    }
    while (cursor < changes.length && changes[cursor].time <= now) {
      const { row, slot } = changes[cursor];
      data.set(row, stride * slot);
      used = Math.max(used, slot + 1);
      const line = Math.floor(slot / slots);
      dirty.add(line);
      touched.add(line);
      cursor += 1;
    }
    if (dirty.size) {
      for (const row of dirty) table.addUpdateRange(row * rowLength, rowLength);
      table.needsUpdate = true;
      dirty.clear();
    }
    hasCollisions.value = cursor !== 0;
  }

  function update(camera) {
    hasCollisions.value = false;
    if (!time || !group.visible) {
      release();
      return;
    }
    const { x, y, z } = camera.position;
    const { centerX, headZ, width, radius, fromZ } = breakwater;
    const a = Math.abs(x) - centerX;
    const b = z - headZ;
    const separation = Math.min(Math.abs(Math.hypot(a, b) - radius),
      Math.hypot(a - width / 2, b - THREE.MathUtils.clamp(b, fromZ - headZ, 0)));
    if (y >= 12 || separation > 9) {
      release();
      return;
    }
    const side = Math.sign(x);
    const bank = group.children.find((obj) => obj.userData.side === side);
    const { geometry } = bank.children[1];
    const { attributes } = geometry;
    if (!collisionTable.value) {
      const count = Math.max(...group.children.map((m) => m.children[1].geometry.attributes.origin.count));
      const rows = Math.ceil(count / slots);
      const data = new Float32Array(rows * rowLength);
      const table = new THREE.DataTexture(data, rowLength / 4, rows, THREE.RGBAFormat, THREE.FloatType);
      table.name = 'Airborne spray collisions';
      collisionTable.value = table;
    }
    // Snap only the neighbourhood. The launches themselves never move.
    // Within a few cm of the waterline, also track the local crest limiter.
    const grid = y < .61 ? .25 : 3;
    const eye = {
      x: Math.round(x / grid) * grid,
      z: Math.round(z / grid) * grid,
      y: Math.min(.61, Math.round(y * 32) / 32),
    };
    const now = time.value;
    const second = Math.floor(now);
    const tile = [eye.x, eye.y, eye.z, side].join('/');
    const key = tile + '/' + second;
    const changes = packets.get(key) || remember(key, sprayBurst(attributes, eye, second));
    write(changes, now);
    geometry.instanceCount = Math.max(attributes.origin.count - fragmentSlots, used);
    predict(tile + '/' + (second + 1), eye, second + 1, side, attributes);
  }
  return { update, uniforms: { collisionTable, hasCollisions } };
}
