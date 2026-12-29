import * as THREE from 'three';
import { herd, profile, riderColors } from './teamProfile.js';
import { seeded } from './builder.js';
import { cargoVariant, freightStyles } from './coachwork.js';
import { steering, turnSteps } from './hoofPath.js';

const { smoothstep } = THREE.MathUtils;
const matrix = new THREE.Matrix4();

// 每輛車一片地面投影。將四蹄、頸背、輪軸與車夫各自按其離地高度投向沙面，
// 合併後只混色一次。建物遮住日光時，局部仍保留馬腹與車底的接觸影。
function umbra(direction, cast) {
  const material = new THREE.ShadowMaterial({
    color: 0x211b18, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.sunSlope = { value: direction };
    shader.uniforms.projectShadow = cast;
    const varyings = `
      uniform bool projectShadow;
      varying vec2 uvGround, slope;
      varying vec4 steps;
      varying float pair, strength;
    `;
    shader.vertexShader = varyings + `
      uniform vec2 sunSlope;
      attribute vec4 route;
      attribute vec2 corner;
      vec2 hooves(float id) {
        float period = mix(1.447, 2.19, pair) + mod(id, 5.) * .023;
        float t = fract(route.w / period + .147 * id + corner.x);
        vec2 u = fract(vec2(t, t + .5));
        float lock = mix(.601, .414, pair);
        return period * (1. - .25 * abs(corner.y)) * (lock * .5 - u + smoothstep(lock, 1., u));
      }
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      pair = route.x;
      strength = route.y;
      steps = vec4(0.);
      slope = vec2(0.);
      if (projectShadow) {
        steps = vec4(hooves(route.z), hooves(route.z + 7.));
        slope = vec2(dot(instanceMatrix[0].xz, sunSlope), dot(instanceMatrix[2].xz, sunSlope));
      }
      vec2 pad = abs(slope) * 1.32;
      uvGround = (vec2(1.32, 3.04) + pad) * position.xz + vec2(0., 1.51) - 1.13 * slope;
      vec3 transformed = vec3(uvGround.x, .017, uvGround.y);
    `);
    shader.fragmentShader = varyings + `
      float beam(vec2 p, vec2 a, vec2 b, float radius) {
        vec2 v = b - a;
        float u = clamp(dot(p - a, v) / max(.0001, dot(v, v)), 0., 1.);
        return 1. - smoothstep(radius * .64, radius, length(p - a - v * u));
      }
      float animal(vec2 p, vec2 gait) {
        vec2 back = -1.268 * slope;
        vec2 chin = vec2(0., 1.08) - 1.871 * slope;
        vec2 shoulder = vec2(0., .447) + back;
        float trunk = beam(p, back - vec2(0., .535), shoulder, .374);
        float neck = beam(p, shoulder, chin, .226);
        float head = beam(p, chin, vec2(0., 1.331) - 1.61 * slope, .146);
        float animalShade = max(trunk, max(neck, head));
        for (int j = 0; j < 2; j++) {
          vec2 fore = vec2((float(j) * 2. - 1.) * .153, .601);
          vec2 hind = fore - vec2(0., 1.239);
          vec2 foreFoot = fore + vec2(0., gait[j]);
          vec2 hindFoot = hind + vec2(0., gait[1 - j]);
          animalShade = max(animalShade, beam(p, foreFoot, fore + back, .083));
          animalShade = max(animalShade, beam(p, hindFoot, hind + back, .088));
        }
        return animalShade;
      }
    ` + shader.fragmentShader.replace('gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );', `
      vec2 p = uvGround;
      vec2 body = p - vec2(0., mix(2.69, 2.48, pair));
      float spread = .489 * pair;
      vec2 floorMark = vec2((abs(body.x) - spread) * 1.56, body.y * .59);
      float ambient = .38 * max(pow(max(0., 1. - dot(floorMark, floorMark)), 2.),
        pow(max(0., 1. - dot(p, p)), 2.));
      float sun = 0.;
      if (projectShadow) {
        float h = mix(.609, .527, pair);
        vec2 axle = -h * slope;
        vec2 frame = p - axle + vec2(0., .102 - pair * .131);
        float deck = 1. - smoothstep(.578, .681, max(abs(frame.x), abs(frame.y) * mix(.55, 1.288, pair)));
        float shadow = max(deck, beam(p, axle - vec2(.827, 0.), axle + vec2(.827, 0.), .091));
        for (int j = 0; j < 2; j++) {
          vec2 wheel = vec2((float(j) * 2. - 1.) * .787, 0.);
          shadow = max(shadow, beam(p, wheel, wheel + axle * 2., .129));
        }
        vec2 driver = vec2(0., (1. - pair) * .252);
        shadow = max(shadow, beam(p, axle + driver, driver - mix(2.02, 2.32, pair) * slope, .222));
        shadow = max(shadow, animal(body + vec2(spread, 0.), steps.xy));
        if (pair > .5) shadow = max(shadow, animal(body - vec2(spread, 0.), steps.zw));
        sun = shadow * .641 * getShadowMask();
      }
      gl_FragColor = vec4(color, max(ambient, sun) * strength);
    `);
  };
  return material;
}

// 同一張帶有不同尺度亂流的密度圖供所有尾塵共用。
function sandCloud() {
  const random = seeded(350);
  const n = 128;
  const data = new Uint8Array(n * n);
  const field = new Float32Array(n * n);
  for (let size = 2; size <= 32; size *= 2) {
    const grid = Float32Array.from({ length: (size + 1) ** 2 }, random);
    for (let i = 0; i < field.length; i += 1) {
      const x = (i % n) * size / n;
      const y = Math.floor(i / n) * size / n;
      const u = smoothstep(x % 1, 0, 1);
      const v = smoothstep(y % 1, 0, 1);
      const k = Math.floor(y) * (size + 1) + Math.floor(x);
      const top = grid[k] * (1 - u) + grid[k + 1] * u;
      const bottom = grid[k + size + 1] * (1 - u) + grid[k + size + 2] * u;
      field[i] += (top * (1 - v) + bottom * v - 0.5) / Math.sqrt(size);
    }
  }
  for (let i = 0; i < field.length; i += 1) {
    const r = ((i % n) / n * 2 - 1) ** 2 + (Math.floor(i / n) / n * 2 - 1) ** 2;
    data[i] = 255 * smoothstep(1 - r, 0, 1) * smoothstep(field[i], -0.57, 0.43);
  }
  const map = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function plume(clock) {
  const position = [];
  const indices = [];
  for (let i = 0; i < 18; i += 1) {
    const k = i * 4;
    position.push(-1, -1, i, 1, -1, i, 1, 1, i, -1, 1, i);
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setIndex(indices);
  const mat = new THREE.ShaderMaterial({
    uniforms: { density: { value: sandCloud() }, clock },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float clock;
      attribute vec2 drift;
      varying vec2 patchUv;
      varying float alpha, air;
      void main() {
        float age = fract((position.z + drift.y / 1.34) / 18.);
        float seed = drift.x * 33.4 + position.z * 7.34;
        float side = sin(seed + clock * .18);
        float wake = age * 24.12;
        float radius = (.53 + 4.2 * age) * (.94 + .18 * cos(seed));
        vec3 local = vec3(side * (.7 + 1.21 * age) + age * age * .27,
          radius * (.28 + .12 * sin(seed + clock * .42)), 1.67 - wake);
        vec4 view = modelViewMatrix * instanceMatrix * vec4(local, 1.);
        float range = length(view.xyz);
        float spin = seed + .2 * clock;
        patchUv = position.xy * .5 + .5;
        vec2 p = mat2(cos(spin), -sin(spin), sin(spin), cos(spin)) * position.xy;
        air = local.y / radius + dot(viewMatrix[1].xy, p);
        view.xy += p * radius;
        // 雲團的直徑與行跡長度固定。遠處只保留較薄的揚沙，不以尾塵取代車影。
        float visibility = 1. - .61 * smoothstep(340., 2460., range);
        float build = mix(.141, .326, smoothstep(26., 214., range));
        alpha = build * visibility * (1. - age) * smoothstep(0., .151, age);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      uniform sampler2D density;
      varying vec2 patchUv;
      varying float alpha, air;
      void main() {
        float strength = texture2D(density, patchUv).r * smoothstep(.008, .286, air);
        gl_FragColor = vec4(1.52, .975, .503, alpha * strength);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return { geo, mat };
}

// 鏡頭變焦只改變交接區間。近、中、遠三層都使用同一條路徑和公尺單位。
export function coverage(range, detail) {
  const medium = smoothstep(range, detail * 0.78, detail);
  const far = smoothstep(range, detail * 3.24, detail * 4.31);
  return { medium, far, shade: smoothstep(range, 35, 51) };
}

export default function distantTeams(root, roadCount, raceCount, direction) {
  const clock = { value: 0 };
  const cast = { value: true };
  const groups = [];
  function batch(name, count, geo, mat, attribute, order = 0) {
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const size = attribute === 'drift' ? 2 : 4;
    const channel = (key, width = size) => {
      const values = new THREE.InstancedBufferAttribute(new Float32Array(count * width), width);
      values.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(key, values);
      return values;
    };
    const extra = channel(attribute);
    const dyes = attribute === 'gait' ? channel('dyes') : null;
    const corner = attribute === 'route' || mat === carriage ? channel('corner', 2) : null;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.name = name;
    mesh.count = 0;
    mesh.renderOrder = order;
    mesh.receiveShadow = attribute !== 'drift';
    root.add(mesh);
    groups.push({ mesh, channels: [extra, dyes, corner].filter(Boolean) });
    return (a, b, turn, opacity, paint, steps, steer) => {
      const i = mesh.count;
      mesh.setMatrixAt(i, matrix);
      if (size === 4) extra.setXYZW(i, a, b, turn, opacity);
      else extra.setXY(i, a, b);
      if (dyes) dyes.array.set(paint, i * 4);
      if (corner) corner.setXY(i, steps, steer);
      mesh.count += 1;
    };
  }
  const carriage = herd(false);
  const shadows = batch('車馬斜影', raceCount + roadCount,
    new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), umbra(direction, cast), 'route', 3);
  const dust = plume(clock);
  const clouds = batch('馬場揚沙', raceCount, dust.geo, dust.mat, 'drift', 5);
  const race = herd(true);
  const models = [];
  [...freightStyles, 3].forEach((variant) => {
    const pair = variant === 3;
    models[variant] = [false, true].map((far) => batch(pair ? '競車隊' : '運貨車隊',
      pair ? raceCount : roadCount, profile(variant, far), pair ? race : carriage, 'gait'));
  });
  let dustEnabled = true;
  function clear(time, projectShadow = true, showDust = true) {
    dustEnabled = showDust;
    clock.value = time;
    cast.value = projectShadow;
    groups.forEach(({ mesh }) => { mesh.count = 0; });
  }
  function place(route, x, z, yaw, distance, turn, { medium, far, shade }) {
    const { trot, seed } = route;
    const model = models[trot ? 3 : cargoVariant(seed)];
    if (!route.paint) route.paint = riderColors(seed, trot);
    matrix.makeRotationY(yaw).setPosition(x, trot ? 12.055 : 12.003, z);
    // 彎道額外的步相與車輪里程分開，切換遠近模型時不改步。
    const steps = turnSteps(distance, route) % 1;
    const steer = steering(distance, route);
    if (medium > 0 && far < 1) {
      model[0](seed, distance, turn, far ? -far : medium, route.paint, steps, steer);
    }
    if (far > 0) model[1](seed, distance, turn, far, route.paint, steps, steer);
    if (shade > 0) shadows(Number(trot), shade, seed, distance, null, steps, steer);
    if (trot && dustEnabled) clouds(seed, distance);
  }
  function flush() {
    groups.forEach(({ mesh, channels }) => {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) return;
      const n = mesh.count;
      for (const values of channels) {
        values.clearUpdateRanges();
        values.addUpdateRange(0, n * values.itemSize);
        values.needsUpdate = true;
      }
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, n * 16);
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
  return { clear, place, flush };
}
