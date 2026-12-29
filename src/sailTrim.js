import * as THREE from 'three';

const { smoothstep } = THREE.MathUtils;
const phase = (v) => v - Math.floor(v);

// 船籍決定轉桁、斜度、收帆量和左右帆腳的不對稱量，數值只建一次。
// 同一批保留全張、偏收、半收及幾乎束回帆桁的輪廓，不受剔除順序影響。
export const settings = Array.from({ length: 32 }, (_, id) => {
  const furl = phase(id * .7683);
  const yaw = (phase(.5 + id * .41421356) - .5) * .94;
  const rake = (phase(.5 + id * .28971) - .5) * .161;
  const reef = .913 * smoothstep(furl, .105, .981);
  const lift = (phase(.5 + id * .59197) - .5) * 1.47 * Math.min(reef, 1 - reef);
  return [yaw, rake, reef, lift];
});

const table = settings.map((row) => (
  `vec4(${row.map((n) => n.toFixed(7)).join(',')})`
)).join(',\n');

// 只對有繫點的頂點變形。原位、移動深度、實例和近景使用同一張表。
// 桁端略往下放，最高點不超過原桅頂。收帆只提帆腳，側風沿帆桁轉向。
export const rigVertex = `
  attribute vec4 rigTie;
  const vec4 sailPlans[32] = vec4[32](${table});
  float setRig(inout vec3 vertex, inout vec3 orientation, float scheme) {
    if (rigTie.w <= 0.) return 1.;
    vec4 plan = sailPlans[int(floor(scheme+.5))];
    vec3 pin = rigTie.xyz * .001;
    float attached = rigTie.w * .001;
    float reef = plan.z + plan.w * clamp(pin.x * .29,-1.,1.);
    float depth = 1. - .89 * reef;
    float low = .95 * plan.z * plan.z + abs(plan.y) * 1.1;
    float c = sqrt(1.-plan.x*plan.x);
    mat2 swing = mat2(c,-plan.x,plan.x,c);
    // 收攏的下襬在各道索間垂成弧形。帆邊銅環和帆腳索沿用帆角的座標。
    float gap = abs(fract(pin.x * 1.173 + .5)-.5);
    float fold = 4.*gap*(1.-gap)*reef*reef*smoothstep(.1,2.3,-pin.y);
    vec3 pulled = pin;
    pulled.y = pin.y * (1.-reef) + plan.y * pin.x - low - .303*fold;
    pulled.xz = swing * vec2(pin.x, pin.z * depth + .081*fold);
    vertex += attached * (pulled-pin);
    vec3 tilted = orientation;
    if (pin.y < -.01) {
      tilted.y /= 1.-reef;
      tilted.z /= depth;
    }
    tilted.x -= tilted.y * (plan.y - .29*plan.w*pin.y);
    tilted.xz = swing * tilted.xz;
    orientation = mix(orientation, normalize(tilted), attached);
    return depth;
  }
`;

// 每個頂點八位元組，前三項是相對帆桁中心的毫米座標，最後一項是千分比。
// 繫在甲板上的索頭保持固定，中間各點依其距離分攤帆角的位移。
export default function rigging(height, docked) {
  const marked = new WeakMap();
  function tag(part, from, to) {
    if (docked) return;
    if (!from) {
      marked.set(part, {});
      return;
    }
    const top = new THREE.Vector3(...from);
    const delta = to && new THREE.Vector3(...to).sub(top);
    marked.set(part, { top, delta });
  }

  function attach(geometry, parts) {
    const data = new Int16Array(geometry.attributes.position.count * 4);
    geometry.setAttribute('rigTie', new THREE.BufferAttribute(data, 4));
    if (docked) return;
    let offset = 0;
    const p = new THREE.Vector3();
    const relative = new THREE.Vector3();
    for (const part of parts ?? [geometry]) {
      const tie = parts ? marked.get(part) : {};
      const { position, uv } = part.attributes;
      if (tie) {
        const { top, delta } = tie;
        for (let i = 0; i < position.count; i += 1) {
          if (!parts && uv.getX(i) > 1) continue;
          p.fromBufferAttribute(position, i);
          const pin = top ?? p;
          const weight = delta
            ? 1 - THREE.MathUtils.clamp(relative.subVectors(p, top).dot(delta) / delta.lengthSq(), 0, 1)
            : 1;
          const j = 4 * (offset + i);
          data[j] = Math.round(pin.x * 1000);
          data[j + 1] = Math.round(Math.min(0, pin.y - height + .063) * 1000);
          data[j + 2] = Math.round((pin.z - .28) * 1000);
          data[j + 3] = Math.round(weight * 1000);
        }
      }
      offset += position.count;
    }
  }
  return { tag, attach };
}
