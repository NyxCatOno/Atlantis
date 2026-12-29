import { MathUtils, Vector4 } from 'three';

const key = (x, z) => x * 1024 + z;
const cell = (x) => Math.floor(x / 24);
const limit = 8;
const vectors = () => Array.from({ length: limit }, () => new Vector4());

// 相同的浮點座標與窗光種子，決定關窗及熄燈時間。近景取亮度與距離加權的八扇窗。
export default function windowLight() {
  const blocks = new Map();
  const lights = vectors();
  const normals = vectors();
  const count = { value: 0 };
  function add(matrix) {
    const m = matrix.elements;
    const x = Math.fround(m[12]);
    const y = Math.fround(m[13]);
    const z = Math.fround(m[14]);
    if (y > 59) return;
    const id = key(cell(x), cell(z));
    if (!blocks.has(id)) blocks.set(id, []);
    const size = Math.hypot(m[8], m[10]);
    const a = m[8] / size;
    const b = m[10] / size;
    const hash = x * .8723 + y * .385 + z * .129;
    const seed = hash - Math.floor(hash);
    blocks.get(id).push({ x, y, z, a, b, seed });
  }
  function update(eye, level, asleep, seconds) {
    count.value = 0;
    if (eye.y > 77 || eye.y < 0 || level <= .001) return;
    const list = [];
    for (let u = cell(eye.x) - 1; u <= cell(eye.x) + 1; u += 1) {
      for (let v = cell(eye.z) - 1; v <= cell(eye.z) + 1; v += 1) {
        const panes = blocks.get(key(u, v));
        if (!panes) continue;
        for (const p of panes) {
          const { x, y, z, seed, a, b } = p;
          const d = eye.distanceToSquared(p);
          if (d >= 576 || (eye.x - x) * a + (eye.z - z) * b < -.7) continue;
          const on = MathUtils.smoothstep(level, seed * .55, seed * .55 + .45);
          const open = 1 - MathUtils.smoothstep(asleep, seed * .92, seed * .92 + .18);
          const power = on * open * (seed < .38 ? 1 : .67) * (1 - MathUtils.smoothstep(d, 225, 576));
          if (power > .001) list.push({ p, power, score: power / (1 + d) });
        }
      }
    }
    list.sort((a, b) => b.score - a.score);
    count.value = Math.min(list.length, limit);
    const threshold = list[limit]?.score ?? 0;
    for (let i = 0; i < count.value; i += 1) {
      const { p, power, score } = list[i];
      const fade = MathUtils.smoothstep(score, threshold, 1.6 * threshold + .0001);
      const flicker = .94 + .06 * Math.sin(seconds * 6 + p.seed * 31);
      lights[i].set(p.x, p.y, p.z, power * fade * flicker);
      normals[i].set(p.a, p.b, 0, 0);
    }
  }
  return {
    add, update,
    uniforms: { roomLight: { value: lights }, facadeNormal: { value: normals }, roomCount: count },
  };
}

export const spill = `
  uniform vec4 roomLight[8], facadeNormal[8];
  uniform int roomCount;
  vec3 throughWindows(vec3 pos, vec3 N, vec3 albedo) {
    vec3 light = vec3(0.);
    for (int i=0; i<8; i++) {
      if(i>=roomCount) break;
      vec3 delta = roomLight[i].xyz - pos;
      float d2 = dot(delta,delta);
      if(d2>68.) continue;
      vec2 outward = facadeNormal[i].xy;
      float front = dot(-delta.xz,outward);
      float aperture = smoothstep(-.2,.4,front);
      delta.xz += .48*outward;
      float cosine = max(.0,dot(N,normalize(delta)));
      float falloff = (1.-smoothstep(19.,68.,d2))/(1.43+d2);
      float energy = (.034+.68*cosine)*(.24+.76*aperture)*falloff*roomLight[i].w;
      light += vec3(1.61,.68,.217)*albedo*energy;
    }
    return light;
  }
`;
