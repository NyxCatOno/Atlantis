import * as THREE from 'three';
import { seeded } from './builder.js';
import { bark, leafIrradiance } from './botany.js';
import { airPerspective } from './countryside.js';
import { streetOlives } from './trees.js';
import outerSprays from './outerSprays.js';

const tau = Math.PI * 2;
const { Vector3 } = THREE;

// 中距離的樹冠由實際的枝幹和分離的葉簇構成。圖集只覆蓋一小截梢頭，
// RG 保留葉面朝向，B 為受光量。透明處保留色彩預乘，縮小後不浮出黑邊。
function branchlets() {
  const size = 192;
  const edge = 2 * size;
  const data = new Uint8Array(edge * edge * 4);
  const rnd = seeded(3487);
  for (let kind = 0; kind < 4; kind += 1) {
    const start = ((kind % 2) + Math.floor(kind / 2) * edge) * size;
    const leaf = (x, y, turn, length, width, tone) => {
      const c = Math.cos(turn);
      const s = Math.sin(turn);
      const mx = Math.max(2, length);
      for (let j = Math.max(1, Math.ceil(y - mx)); j <= Math.min(size - 2, y + mx); j += 1) {
        for (let i = Math.max(1, Math.ceil(x - mx)); i <= Math.min(size - 2, x + mx); i += 1) {
          const along = ((i - x) * c + (j - y) * s) / length;
          const across = ((j - y) * c - (i - x) * s) / width;
          if (along * along + across * across > 1) continue;
          const k = (start + j * edge + i) * 4;
          // Roll each half of the blade away from the midrib. Keep the
          // bevel in leaf coordinates so turning the leaf also turns its light.
          const fold = Math.tanh(across * 4.7) * 47;
          const lean = 59 + 17 * along;
          data[k] = 128 + c * lean - s * fold;
          data[k + 1] = 128 + s * lean + c * fold;
          const midrib = Math.max(0, 1 - Math.abs(across) * 4);
          data[k + 2] = THREE.MathUtils.clamp(tone + midrib * 26 + along * 24 + across * 17, 1, 255);
          data[k + 3] = 255;
        }
      }
    };
    // Leave gaps between groups of leaves. Overlapping branch tips fill the
    // interior, while the outer groups break up the edge of each spray.
    const groups = 42;
    for (let i = 0; i < groups; i += 1) {
      const angle = i * 2.4 + rnd() * .51;
      const sway = Math.sin(3 * angle + kind) + .6 * Math.sin(5 * angle - kind);
      const r = (1 - i / groups) ** .57 * (64 + 16 * rnd() + 10 * sway);
      const x = size / 2 + r * Math.cos(angle);
      const y = size / 2 + r * Math.sin(angle);
      const tint = 133 + 72 * rnd() + 32 * Math.sin(3.4 * angle + kind);
      const spread = 9 + 13 * rnd();
      for (let j = 0; j < 66; j += 1) {
        const a = rnd() * tau;
        const d = Math.sqrt(rnd()) * spread * (1 + .22 * Math.cos(a * 3 - angle));
        const lum = tint * (.61 + .73 * rnd()) - .52 * d + d * Math.sin(a);
        leaf(x + Math.cos(a) * d, y + Math.sin(a) * d, a + rnd() * 1.34,
          1.52 + 3.38 * rnd(), .66 + 1.27 * rnd(), lum);
      }
    }
  }
  const map = new THREE.DataTexture(data, edge, edge);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function branches(kind) {
  const rnd = seeded(33113 + kind * 2317);
  const upright = kind >= 5;
  const umbrella = kind === 3 || kind === 4;
  const points = [];
  const normals = [];
  const uv = [];
  const shading = [];
  const indices = [];
  const sprays = [];
  const up = new Vector3(0, 1, 0);
  const add = (p, n, u, v, light) => {
    // 逐漸收束外枝，樹梢和側邊免被圖集方框裁成直線。
    const distance = Math.hypot(p.x, p.z);
    const scale = distance > .67 ? (.67 + .307 * Math.tanh((distance - .67) / .36)) / distance : 1;
    let top = p.y < .828 ? p.y : .828 + .163 * Math.tanh((p.y - .828) / .19);
    if (light > 0 && top < .238) top = .238 + .116 * Math.tanh((top - .238) / .116);
    points.push(p.x * scale, top, p.z * scale);
    normals.push(n.x, n.y, n.z);
    uv.push(u, v);
    shading.push(light);
  };
  const limb = (a, b, w, tip, count = 4) => {
    const along = b.clone().sub(a).normalize();
    const right = new Vector3(1, 0, 0).cross(along).normalize();
    const side = right.clone().cross(along).normalize();
    const start = points.length / 3;
    for (let i = 0; i <= count; i += 1) {
      const phase = tau * i / count;
      const n = right.clone().multiplyScalar(Math.sin(phase)).addScaledVector(side, Math.cos(phase));
      const t = n.clone();
      t.y *= upright ? .18 : .39;
      add(a.clone().addScaledVector(t, w), n, i / count, 0, -1);
      add(b.clone().addScaledVector(t, tip), n, i / count, 1, -1);
      if (i === count) break;
      const index = start + 2 * i;
      const next = index + 2;
      indices.push(index, next, index + 1, next, next + 1, index + 1);
    }
  };
  // Four faces share an exposed growing tip. The outer twigs curl back
  // towards the branch instead of intersecting through the same point.
  const plume = (centre, angle, radius, rise) => {
    const out = new Vector3(Math.cos(angle) * Math.cos(rise), Math.sin(rise),
      Math.sin(angle) * Math.cos(rise));
    const horizontal = up.clone().cross(out).normalize().applyAxisAngle(out, rnd() * 1.63);
    const vertical = out.clone().cross(horizontal);
    const start = points.length / 3;
    const tile = Math.floor(rnd() * 4);
    const shade = (.78 + rnd() * .26) * (.64 + .52 * centre.y);
    const curl = .34 + rnd() * .35;
    sprays.push({ centre, radius, start });
    for (let i = 0; i < 5; i += 1) {
      const dx = i === 4 ? .5 : i % 2;
      const dy = i === 4 ? .5 : Math.floor(i / 2);
      const ray = horizontal.clone().multiplyScalar((dx - .5) * 2.23)
        .addScaledVector(vertical, (dy - .5) * 2.16);
      const n = new Vector3(centre.x, (centre.y - .48) * 2.2, centre.z)
        .addScaledVector(ray, .58).addScaledVector(out, .39).normalize();
      ray.addScaledVector(out, i === 4 ? curl * .49 : -.55 * curl + .38 * (rnd() - .5));
      ray.y *= upright ? .236 : .391;
      const p = centre.clone().addScaledVector(ray, radius);
      const skylight = shade * ((i === 4 ? 1.12 : .83) + .56 * ray.y + .12 * n.y);
      add(p, n, (tile % 2 + dx) / 2, (Math.floor(tile / 2) + dy) / 2, skylight);
    }
    const tip = start + 4;
    indices.push(start, start + 1, tip, start + 1, start + 3, tip,
      start + 3, start + 2, tip, start + 2, start, tip);
  };

  const trunk = new Vector3((rnd() - .5) * .094, umbrella ? .33 : upright ? .14 : .22, .031);
  const foot = new Vector3(0, -.04, 0);
  const elbow = foot.clone().lerp(trunk, .47);
  elbow.x += .043;
  const girth = upright ? .117 : .058;
  limb(foot, elbow, girth * 1.19, girth * .94, 7);
  limb(elbow, trunk, girth * .94, girth * .8, 6);
  const tip = new Vector3(.065, upright ? .95 : .76, -.035);
  limb(trunk, tip, girth * .82, .018, 6);
  const n = upright ? 16 : 13;
  for (let i = 0; i < n; i += 1) {
    const t = i / (n - 1);
    const angle = i * 2.4 + rnd() * .53;
    const footpoint = trunk.clone().lerp(tip, t * (upright ? .94 : .46));
    const spread = upright ? .61 * (1 - .79 * t) : .64 * Math.sqrt(1 - t * t);
    const radius = spread * (.68 + rnd() * .46);
    const y = upright ? .273 + .675 * t : (umbrella ? .613 : .414) + t * (umbrella ? .221 : .447)
      + .047 * Math.sin(angle + kind);
    const end = new Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    const mid = footpoint.clone().lerp(end, .55);
    const crook = (rnd() - .5) * (upright ? .087 : .209);
    mid.x -= Math.sin(angle) * crook;
    mid.z += Math.cos(angle) * crook;
    mid.y -= (upright ? .025 : .049) + .18 * crook;
    limb(footpoint, mid, girth * .6, girth * .35);
    limb(mid, end, girth * .35, girth * .14, 3);
    const size = upright ? .54 - .37 * t : .302 + .144 * rnd();
    for (let j = 0; j < 7; j += 1) {
      const bearing = j * 2.4 + angle;
      const fork = end.clone().lerp(mid, j % 2 ? .48 : .06);
      const reach = size * (j % 2 ? .27 : .59);
      fork.x += Math.cos(bearing) * reach;
      fork.y += (rnd() - .31) * size * (upright ? .22 : .39);
      fork.z += Math.sin(bearing) * reach;
      if (!upright && j % 2 === 0) limb(mid, fork, girth * .27, .006, 3);
      const w = size * (.54 + rnd() * .44);
      const tilt = j % 2 ? -.76 + 1.27 * rnd() : .15 + 1.38 * rnd();
      plume(fork, bearing + .41 * Math.sin(i * 2.34 + j), w, tilt);
    }
  }
  // Bake the skylight blocked by higher sprays once per species. Both the
  // standing mesh and its distant atlas read these same five vertex values.
  const aspect = upright ? .236 : .391;
  sprays.forEach((spray) => {
    const { centre, radius, start } = spray;
    let cover = 0;
    for (const other of sprays) {
      const h = (other.centre.y - centre.y) / aspect;
      if (h <= 0 || h > 1.26) continue;
      const x = centre.x - other.centre.x;
      const z = centre.z - other.centre.z;
      const aperture = other.radius + h * .26 + radius * .24;
      const overlap = 1 - (x * x + z * z) / (aperture * aperture);
      if (overlap > 0) cover += overlap * overlap * (1 - h / 1.26);
    }
    const transmission = .57 + .58 / (1 + cover * .27);
    spray.exposure = transmission * shading[start + 4] / 1.12;
    for (let k = start; k < start + 5; k += 1) shading[k] *= transmission;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('light', new THREE.Float32BufferAttribute(shading, 1));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return { trunk: geo, bough: outerSprays(sprays, kind, trunk, girth) };
}

// 以樹高決定何時需要看見分枝。三個層次使用互補的像素遮罩，飛行中不會瞬間整排切換。
export const leafMap = branchlets();
const profiles = Array.from({ length: 8 }, (_, i) => branches(i));
export const trunks = profiles.map(({ trunk }) => trunk);
export const boughs = profiles.map(({ bough }) => bough);

export const treeBlend = `
  uniform float groveRange;
  float groveTree(vec3 centre, float h) {
    float limit = max(1.,clamp(h,5.,19.) * groveRange);
    return 1. - smoothstep(.76,1.,length(cameraPosition - centre)/limit);
  }
  float cityFade(vec3 centre) {
    float reach = 420.+max(0.,cameraPosition.y-23.)*54.;
    return length(centre.xz)<6350. ? smoothstep(reach,reach+404.,distance(cameraPosition,centre)) : 0.;
  }
  float nearTree(vec3 centre, float h) {
    float cutoff = clamp(h * 20., 86., 458.);
    return 1. - smoothstep(.68,1.,length(cameraPosition - centre)/cutoff);
  }
`;
export const stipple = `
  // Break up repeating diagonal stripes across long rows of trees.
  vec3 grainSeed = fract(gl_FragCoord.xyx * vec3(.1031,.1030,.0973));
  grainSeed += dot(grainSeed,grainSeed.yzx + 33.33);
  float fleck = fract((grainSeed.x + grainSeed.y) * grainSeed.z);
`;

function material(range, middle = false) {
  const mat = new THREE.MeshLambertMaterial({
    side: THREE.DoubleSide, alphaTest: middle ? .31 : .41, map: leafMap,
  });
  mat.customProgramCacheKey = () => middle ? 'outer-sprays' : 'outer-branches';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.groveRange = range;
    shader.uniforms.barkScan = { value: bark.map };
    const vary = 'varying vec3 vHill; varying vec3 vBranch;\n';
    shader.vertexShader = vary + 'attribute float light;\n' + treeBlend
      + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float h = length(instanceMatrix[1].xyz);
        vec3 centre = instanceMatrix[3].xyz + vec3(0.,.61*h,0.);
        vBranch = vec3(light,nearTree(centre,h),${middle ? 'groveTree(centre,h)' : '0.'});
        ${middle ? 'vBranch.y = max(vBranch.y,cityFade(centre));' : ''}
        // A single growth field bends both wood and leaves. Taper it out
        // before the transition to the projected views of the same tree.
        vec2 drift = fract(centre.xz * vec2(.231,.1387) + centre.zx * .0657) - .5;
        float growth = smoothstep(.12,.84,position.y)
          * ${middle ? '.44' : '(.44+.56*smoothstep(.79,1.,vBranch.y))'};
        float exposure = dot(position.xz,drift);
        transformed.xz += growth * (drift * .31 + position.xz * exposure * .28);
        // Inclination and individual forks vary independently within a stand.
        // The lowest trunk vertices stay planted and the bend decays before
        // the switch to the atlas baked from the undistorted branch tips.
        float crown = smoothstep(.23,.70,position.y);
        float bend = dot(drift,position.zx)*2.1;
        float tip = sin(6.7*position.x+4.3*position.z+9.2*position.y+5.6*bend);
        crown *= ${middle ? 'smoothstep(.12,.72,vBranch.z)' : '1.'};
        float fork = crown * (.117*tip+.12*bend);
        transformed.xz += position.xz * fork;
        transformed.y += growth * exposure * .181 + .41*fork;
        vBranch.x *= 1.+.23*tip*crown;
        vHill = (instanceMatrix * vec4(transformed,1.)).xyz;
        if (light < 0.) vMapUv.y += dot(drift,vec2(.36,.63));
      `);
    shader.fragmentShader = vary + 'uniform sampler2D barkScan;\n'
      + shader.fragmentShader.replace('#include <map_fragment>', `
      ${stipple}
      ${middle ? 'if (fleck < vBranch.y || fleck >= vBranch.z) discard;' : 'if (fleck >= vBranch.y) discard;'}
      bool wood = vBranch.x < 0.;
      vec3 relief = vec3(0.);
      if (wood) {
        vec3 grain = texture2D(barkScan,vMapUv).rgb;
        diffuseColor.rgb = grain * vec3(.52,.42,.33) + vec3(.029,.02,.012);
      } else {
        vec4 sprig = texture2D(map,vMapUv,-.74);
        relief = sprig.rgb / max(.1,sprig.a);
        // A lobe spans a handful of pixels in flight. Carry the bend of
        // the entire sprig beneath the fine leaf normals lost in its mips.
        vec2 fan = fract(vMapUv*2.)-.5;
        vec2 spread = vec2(1.18*fan.x+.53*fan.y,1.27*fan.y-.42*fan.x);
        relief.xy += spread*(1.-sprig.a*.55);
        float young = smoothstep(.24,.88,relief.b);
        diffuseColor.a *= sprig.a * (.89+.15*young);
        vec3 tint = mix(vec3(.74,.86,1.06),vec3(1.17,1.07,.81),young);
        diffuseColor.rgb *= tint*(.21+relief.b*1.43)*vBranch.x;
      }
    `).replace('#include <normal_fragment_begin>', `
      #include <normal_fragment_begin>
      if (!wood) {
        vec3 n = vec3((relief.r-.5)*1.45,.32+.29*(relief.b-.5),(relief.g-.5)*1.45);
        normal = normalize(faceDirection*normal + mat3(viewMatrix)*n);
      }
    `).replace('#include <opaque_fragment>', `
      #if NUM_DIR_LIGHTS > 0 && defined(RE_Direct)
        if (!wood) {
          vec3 sun = directLight.direction;
          float halo = max(0.,-dot(normalize(vViewPosition),sun));
          float back = max(0.,-dot(normal,sun));
          float film = (.24 + .71 * relief.b) * smoothstep(.15,1.04,vBranch.x);
          float glow = back * (.21 + .59 * halo * halo) + .28 * halo * halo * halo;
          outgoingLight += diffuseColor.rgb * directLight.color * RECIPROCAL_PI
            * vec3(1.24,1.09,.55) * glow * film;
        }
      #endif
      ${leafIrradiance}
      outgoingLight += diffuseColor.rgb * (wood ? .184 : .166) * leafLight;
      ${middle ? `
        // Each merged lobe represents inward- and outward-facing shoots.
        // Diffuse sky still reaches the upper scales of backlit trees.
        if (!wood) {
          float exposed = smoothstep(.28,1.22,vBranch.x);
          outgoingLight += reflectedLight.indirectDiffuse * (.25 + .37 * exposed);
          outgoingLight += diffuseColor.rgb * leafLight * (.12 + .18 * exposed);
        }
      ` : ''}
      #include <opaque_fragment>
    `).replace('#include <fog_fragment>', airPerspective);
  };
  return mat;
}

// 每次只收集附近格子的樹。高空不保留額外的分枝實例，也不改動外城的遠景批次。
export default function outerBranches(scene) {
  const source = [];
  const range = { value: 0 };
  const grove = [];
  let previousQuality;
  let sprays;
  const grid = new Map();
  const cells = 176;
  const key = (x, z) => x * 10000 + z;
  const markets = new Map();
  const add = (batch, isMarket = false) => {
    if (isMarket) {
      const showOlives = streetOlives(scene, batch);
      if (showOlives) markets.set(batch, showOlives);
    }
    const index = source.length;
    source.push(batch);
    if (batch.material.userData.groveRange) batch.material.userData.groveRange = range;
    const matrix = batch.instanceMatrix.array;
    for (let i = 0; i < batch.count; i += 1) {
      const j = 16 * i;
      const id = key(Math.floor(matrix[j + 12] / cells), Math.floor(matrix[j + 14] / cells));
      if (!grid.has(id)) grid.set(id, []);
      grid.get(id).push(i * 1024 + index);
    }
  };
  const batches = [];
  const previous = new Vector3(Infinity, 0, 0);
  const transform = new THREE.Matrix4();
  const color = new THREE.Color();
  let leaves;
  function append(fans, type, batch, i) {
    const middle = fans === grove;
    if (!fans[type]) {
      if (middle) sprays ??= material(range, true);
      else leaves ??= material(range);
      const model = new THREE.InstancedMesh(middle ? boughs[type] : trunks[type],
        middle ? sprays : leaves, 1536);
      model.name = middle ? '外林枝簇' : '近望外林';
      model.userData.suburb = true;
      model.matrixAutoUpdate = false;
      model.count = 0;
      model.receiveShadow = true;
      fans[type] = model;
      scene.add(model);
    }
    const model = fans[type];
    batch.getMatrixAt(i, transform);
    batch.getColorAt(i, color);
    model.setMatrixAt(model.count, transform);
    model.setColorAt(model.count, color);
    model.count += 1;
  }

  function upload(batch) {
    if (batch.count === 0) return;
    batch.computeBoundingSphere();
    batch.instanceMatrix.needsUpdate = true;
    batch.instanceColor.needsUpdate = true;
  }

  const update = (eye, quality = 100, simple = false) => {
    // Negative disables the far silhouette's normal crossfade to near
    // branches. The lowest legacy preset still uses close trunks.
    if (simple) {
      if (range.value < 0) return;
      range.value = -1;
      previousQuality = undefined;
      markets.forEach((showOlives) => showOlives(eye, false));
      for (const layer of [batches, grove]) {
        layer.forEach((mesh) => {
          scene.remove(mesh);
          mesh.dispose();
          mesh.geometry.dispose();
        });
        layer.length = 0;
      }
      return;
    }
    if (quality === previousQuality && eye.distanceToSquared(previous) < 24 * 24) return;
    previous.copy(eye);
    previousQuality = quality;
    markets.forEach((showOlives) => showOlives(eye));
    batches.forEach((batch) => { batch.count = 0; });
    grove.forEach((batch) => { batch.count = 0; });
    range.value = 0;
    // Tall trees can enter their middle layer while the eye is still
    // inside the inner rings. The grid below already bounds the search.
    if (eye.y > 2240) return;
    const cx = Math.floor(eye.x / cells);
    const cz = Math.floor(eye.z / cells);
    const candidates = [];
    const sizes = new Uint16Array(8);
    const medium = quality === 50;
    const limit = medium ? 48 : 60;
    const extent = quality < 50 ? 3 : Math.ceil((19 * limit + 26) / cells);
    for (let x = cx - extent; x <= cx + extent; x += 1) {
      for (let z = cz - extent; z <= cz + extent; z += 1) {
        const section = grid.get(key(x, z));
        if (!section) continue;
        for (let j = 0; j < section.length; j += 1) {
          const id = section[j];
          const batch = source[id % 1024];
          if (batch.count === 0 && markets.has(batch)) continue;
          const i = Math.floor(id / 1024);
          const matrix = batch.instanceMatrix.array;
          const k = 16 * i;
          const px = matrix[k + 12];
          const pz = matrix[k + 14];
          const h = matrix[k + 5];
          const y = matrix[k + 13] + .61 * h;
          const near = THREE.MathUtils.clamp(h * 20, 86, 458);
          const distance = Math.sqrt((px - eye.x) ** 2 + (pz - eye.z) ** 2 + (y - eye.y) ** 2);
          const reach = (distance - 26) / THREE.MathUtils.clamp(h, 5, 19);
          if (distance > near + 26 && (quality < 50 || reach >= limit)) continue;
          const seed = px * .0139 + pz * .1361;
          const narrow = Math.hypot(matrix[k], matrix[k + 2]) < h * .265;
          const type = Math.floor((seed - Math.floor(seed)) * (narrow ? 3 : 5)) + (narrow ? 5 : 0);
          if (distance <= near + 26) append(batches, type, batch, i);
          if (quality >= 50 && reach < limit && distance >= near * .68 - 26) {
            candidates.push({ type, batch, i, reach });
            sizes[type] += 1;
          }
        }
      }
    }
    // Shrink the common fade distance instead of dropping random trees.
    // Both render passes then agree on which layer owns every pixel.
    const cap = medium ? 2700 : 4200;
    if (candidates.length) range.value = limit;
    if (candidates.length > cap || sizes.some((count) => count > 1536)) {
      candidates.sort((a, b) => a.reach - b.reach);
    }
    sizes.fill(0);
    for (const [j, tree] of candidates.entries()) {
      if (j >= cap || sizes[tree.type] >= 1536) {
        range.value = tree.reach;
        break;
      }
      sizes[tree.type] += 1;
      append(grove, tree.type, tree.batch, tree.i);
    }
    batches.forEach(upload);
    grove.forEach(upload);
  };
  return { add, update };
}
