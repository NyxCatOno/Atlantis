import * as THREE from 'three';
import { seeded } from './builder.js';
import { bark, leafIrradiance } from './botany.js';
import { airPerspective } from './countryside.js';
import { streetOlives } from './trees.js';
import outerSprays from './outerSprays.js';

const tau = Math.PI * 2;
const { Vector3 } = THREE;

// A cypress shoot carries ascending pairs of scale-covered branchlets.
// Bake them into one of the four existing tiles, including their folds.
function cypressScales(leaf, rnd) {
  for (let i = 0; i < 33; i += 1) {
    const t = i / 32;
    const side = i % 2 ? -1 : 1;
    const start = 12 + t * 146;
    const x = 95 + 4 * Math.sin(t * 6.1);
    const length = (51 + 27 * Math.sin(3.54 * t)) * (.68 + .36 * rnd());
    const lift = .31 + .75 * t + .51 * rnd();
    const bearing = side > 0 ? lift : Math.PI - lift;
    const tone = 99 + 64 * rnd() + 39 * t;
    for (let j = 0; j < 44; j += 1) {
      const u = j / 43;
      const px = x + length * Math.cos(bearing) * u * (1.32 - .28 * u);
      const py = start + length * Math.sin(bearing) * u * (.68 + .32 * u);
      const branch = bearing + (j % 2 ? -1 : 1) * (.19 + .81 * rnd());
      const reach = (1 - u * u) * (9 + 13 * rnd());
      for (let k = 0; k < 4; k += 1) {
        const distance = k * reach / 4;
        leaf(px + distance * Math.cos(branch), py + distance * Math.sin(branch),
          branch + (k % 2 ? .29 : -.19), 3 + 1.4 * rnd(), 1.42 + .49 * rnd(),
          tone * (.54 + .52 * u + .096 * k));
      }
    }
  }
}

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
    if (kind === 3) {
      cypressScales(leaf, rnd);
      continue;
    }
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
      indices.push(index, next, index + 1);
      // Terminal twigs taper to one point. Use the saved side faces
      // for foliage on the reverse of the exposed branch tips.
      if (tip > 0) indices.push(next, next + 1, index + 1);
    }
  };
  // Four faces share an exposed growing tip. The outer twigs curl back
  // towards the branch instead of intersecting through the same point.
  const plume = (centre, angle, radius, rise, layered) => {
    const out = new Vector3(Math.cos(angle) * Math.cos(rise), Math.sin(rise),
      Math.sin(angle) * Math.cos(rise));
    const roll = rnd() * 1.63;
    const horizontal = up.clone().cross(out).normalize().applyAxisAngle(out, upright ? (roll - .81) * 1.44 : roll);
    const vertical = out.clone().cross(horizontal);
    const start = points.length / 3;
    const pick = rnd();
    const tile = upright ? 3 : Math.floor(pick * 3);
    const shade = (.78 + rnd() * .26) * (.64 + .52 * centre.y);
    const curl = .53 + rnd() * .33;
    sprays.push({ centre, radius, start });
    for (let i = 0; i < 5; i += 1) {
      const dx = i === 4 ? .5 : i % 2;
      const dy = i === 4 ? .5 : Math.floor(i / 2);
      const ray = horizontal.clone().multiplyScalar((dx - .5) * (upright ? 2.94 : 2.23))
        .addScaledVector(vertical, (dy - .5) * 2.16);
      const shoulder = (dx - .5) * (dy - .5) * 4;
      const skew = Math.sin(5.4*angle + 2.7*rise + 3.1*pick);
      // Twist the two shoulders in opposite directions. The skin behind
      // them keeps a different world-space depth once seen from the side.
      ray.multiplyScalar(1 + .18 * skew * shoulder);
      const n = new Vector3(centre.x, (centre.y - .48) * 2.2, centre.z)
        .addScaledVector(ray, .58).addScaledVector(out, .39).normalize();
      ray.addScaledVector(out, i === 4 ? curl * .53
        : -.44 * curl + .32 * (rnd() - .5) + .22 * shoulder * skew);
      if (i === 4) ray.addScaledVector(horizontal, .21 * skew).addScaledVector(vertical, .25 * (pick - .5));
      ray.y *= upright ? .188 : .391;
      const p = centre.clone().addScaledVector(ray, radius);
      const skylight = shade * ((i === 4 ? 1.12 : .83) + .56 * ray.y + .12 * n.y);
      const u = upright && pick < .5 ? 1 - dx : dx;
      add(p, n, (tile % 2 + u) / 2, (Math.floor(tile / 2) + dy) / 2, skylight);
    }
    const tip = start + 4;
    indices.push(start, start + 1, tip, start + 1, start + 3, tip,
      start + 3, start + 2, tip, start + 2, start, tip);
    if (layered) {
      // Span the lower diagonal so the reverse layer lies in the crown.
      if (pick > .5) indices.push(start, start + 2, start + 1, start + 1, start + 2, start + 3);
      else indices.push(start, start + 3, start + 1, start, start + 2, start + 3);
    }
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
  // One tree forks into two or three dominant leaders. Leave a channel
  // of skylight above the crotch instead of filling a spherical envelope.
  const axis = kind * 2.31 + .28;
  const leaders = kind % 2 === 0 ? 2 : 3;
  for (let i = 0; i < n; i += 1) {
    const t = i / (n - 1);
    const angle = i * 2.4 + rnd() * .53;
    const footpoint = trunk.clone().lerp(tip, t * (upright ? .94 : .46));
    // Each scaffold favours a different opening in the surrounding
    // canopy. Project this same uneven arrangement into the skyline atlas.
    const gap = Math.sin(2 * angle + 1.37 * kind + .73 * t);
    const lobe = Math.cos(3 * angle - 2.17 * kind + t * 1.51);
    const spread = (upright ? .51 * (1 - .79 * t) : .64 * Math.sqrt(1 - t * t))
      * (1. + .155 * gap + .129 * lobe);
    const radius = spread * (.68 + rnd() * .46);
    const y = upright ? .273 + .675 * t : (umbrella ? .613 : .414) + t * (umbrella ? .221 : .447)
      + .047 * Math.sin(angle + kind);
    const rise = (upright ? .029 : .067) * (.51 * gap - lobe) * (1 - t);
    const leader = Math.round((angle - axis) * leaders / tau) * tau / leaders + axis;
    const cleft = .5 - .5 * Math.cos(leaders * (angle - axis));
    const extension = upright ? 0 : (.07 + .175 * t * t) * (.67 + .33 * gap);
    const drop = upright ? 0 : (.13 + .038 * t) * cleft;
    const end = new Vector3(Math.cos(angle) * radius + Math.cos(leader) * extension,
      y + rise - drop, Math.sin(angle) * radius + Math.sin(leader) * extension);
    const mid = footpoint.clone().lerp(end, .55);
    const crook = (rnd() - .5) * (upright ? .087 : .209);
    mid.x -= Math.sin(angle) * crook;
    mid.z += Math.cos(angle) * crook;
    mid.y -= (upright ? .025 : .049) + .18 * crook;
    limb(footpoint, mid, girth * .6, girth * .35, upright ? 3 : 4);
    limb(mid, end, girth * .35, upright ? 0 : girth * .14, 3);
    const size = upright ? .54 - .37 * t : .302 + .144 * rnd();
    for (let j = 0; j < 7; j += 1) {
      const bearing = j * 2.4 + angle;
      const fork = end.clone().lerp(mid, j % 2 ? .48 : .06);
      const reach = size * (j % 2 ? .27 : .59) * (upright ? .82 : 1);
      fork.x += Math.cos(bearing) * reach;
      fork.y += (rnd() - .31) * size * (upright ? .22 : .39);
      fork.z += Math.sin(bearing) * reach;
      if (!upright && j % 2 === 0) limb(mid, fork, girth * .27, 0, 3);
      const width = upright ? 1 : 1.03 - .27 * cleft;
      const w = size * (.54 + rnd() * .44) * (.99 + .12 * reach - .053 * gap) * width;
      const tilt = j % 2 ? -.76 + 1.27 * rnd() : .15 + 1.38 * rnd();
      const layered = upright ? j === 0 || j === 4 || (j === 2 && i % 2 === 0) : j !== 5;
      plume(fork, bearing + .41 * Math.sin(i * 2.34 + j), w, upright ? .78 * tilt : tilt, layered);
    }
  }
  // Bake the open sky above both the tips and the tucked-in corners.
  // Resolve five samples per spray while building the shared prototypes.
  const aspect = upright ? .236 : .391;
  sprays.forEach((spray) => {
    const { centre, radius, start } = spray;
    let total = 0;
    for (let k = start; k < start + 5; k += 1) {
      const sx = .37 * centre.x + .63 * points[k * 3];
      const sy = .37 * centre.y + .63 * points[k * 3 + 1];
      const sz = .37 * centre.z + .63 * points[k * 3 + 2];
      let cover = 0;
      for (const other of sprays) {
        if (other === spray) continue;
        const h = (other.centre.y - sy) / aspect;
        if (h <= 0 || h > 1.26) continue;
        const x = sx - other.centre.x;
        const z = sz - other.centre.z;
        const aperture = other.radius + h * .26 + radius * .24;
        const overlap = 1 - (x * x + z * z) / (aperture * aperture);
        if (overlap > 0) cover += overlap * overlap * (1 - h / 1.26);
      }
      const transmission = .49 + .68 / (1 + cover * .32);
      total += transmission;
      shading[k] *= transmission;
    }
    spray.exposure = shading[start + 4] * (.74 + .26 * total / 5) / 1.12;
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

// A pair of smaller growing tips breaks up the angular outline of the
// closest sprays. They shrink into their own parent node before the
// standard prototype takes over. Neither the atlas nor the common trunk
// geometry needs the extra vertices.
function forkedTips(kind) {
  const source = trunks[kind];
  const { position, light, uv, normal } = source.attributes;
  const points = [...position.array];
  const shades = [...light.array];
  const texels = [...uv.array];
  const normals = [...normal.array];
  const offsets = new Array(points.length).fill(0);
  const indices = [...source.index.array];
  const rnd = seeded(819 + 107 * kind);
  const point = (i) => new Vector3().fromBufferAttribute(position, i);
  for (let i = 0; i < position.count; i += 1) {
    if (light.getX(i) < 0) continue;
    const anchor = point(i + 4);
    const n = new Vector3().fromBufferAttribute(normal, i + 4);
    const x = point(i + 1).sub(point(i)).add(point(i + 3)).sub(point(i + 2)).multiplyScalar(.25);
    const y = point(i + 2).sub(point(i)).add(point(i + 3)).sub(point(i + 1)).multiplyScalar(.25);
    const z = anchor.clone();
    for (let j = i; j < i + 4; j += 1) z.addScaledVector(point(j), -.25);
    const angle = rnd() * tau;
    const base = z.clone().multiplyScalar(-.36);
    base.toArray(offsets, (i + 4) * 3);
    for (let k = 0; k < 2; k += 1) {
      const a = angle + k * (2.14 + 1.41 * rnd());
      const across = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a));
      const along = y.clone().multiplyScalar(Math.cos(a)).addScaledVector(x, -Math.sin(a));
      const extent = .27 + rnd() * .19;
      const lift = .14 + .20 * rnd();
      const tint = .74 + .31 * rnd();
      const tile = kind >= 5 ? 3 : Math.floor(3 * rnd());
      const start = shades.length;
      for (let j = 0; j < 5; j += 1) {
        const u = j === 4 ? .5 : j % 2;
        const v = j === 4 ? .5 : Math.floor(j / 2);
        const delta = across.clone().multiplyScalar(extent * (u - .22) * 2)
          .addScaledVector(along, (v - .5) * extent * 1.82)
          .addScaledVector(z, j === 4 ? lift : (.45 - u) * .47 - .08);
        const face = n.clone().addScaledVector(delta, 2.9).normalize();
        points.push(anchor.x, anchor.y, anchor.z);
        delta.add(base);
        offsets.push(delta.x, delta.y, delta.z);
        normals.push(face.x, face.y, face.z);
        shades.push(light.getX(i + 4) * tint * (j === 4 ? 1.04 : .77));
        texels.push((tile % 2 + u) * .5, (Math.floor(tile / 2) + v) * .5);
      }
      const tip = start + 4;
      indices.push(start, start + 1, tip, start + 1, start + 3, tip,
        start + 3, start + 2, tip, start + 2, start, tip);
    }
    i += 4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(texels, 2));
  geo.setAttribute('light', new THREE.Float32BufferAttribute(shades, 1));
  geo.setAttribute('bud', new THREE.Float32BufferAttribute(offsets, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  geo.boundingSphere.radius *= 1.27;
  return geo;
}

export const treeBlend = `
  uniform float groveRange;
  // A dry slope and its sheltered pockets share their hue across all
  // three distances. Keep the fine variation in the planted tree axes.
  vec3 groveTint(vec2 site, vec2 drift, float green) {
    vec2 band = sin(vec2(dot(site,vec2(.0183,.0267)),dot(site,vec2(.051,-.037))));
    float dry = .53 * band.x + .28 * band.y + .39 * drift.x;
    // Compress the extremes of the planted palette before applying
    // local skylight. Sunward tips can stay distinct from shadowed wood.
    float scale = 1.28-.62*smoothstep(.07,.31,green);
    return scale*(vec3(1.) + vec3(.21,.064,-.131)*dry + .13*drift.y);
  }
  // Preserve the root and deform the entire crown in the planted axes.
  // The same anisotropic spread and lean apply to the close geometry,
  // the middle-distance sprays and both passes of the distant shell.
  vec3 crownHabit(vec3 p, vec2 site) {
    vec2 habit = fract(site * vec2(.372,.109) - site.yx * vec2(.243,.619)) - .5;
    float wood = smoothstep(.09,.57,p.y);
    vec2 span = p.xz * vec2(habit.x,-habit.x)*.38;
    span += p.zx * (.29*habit.y);
    p.y += wood * (.067*dot(p.zx,habit) + .099*habit.y*p.y);
    p.xz += wood * span;
    return p;
  }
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

function material(range, middle = false, close = false) {
  const mat = new THREE.MeshLambertMaterial({
    side: THREE.DoubleSide, alphaTest: middle ? .31 : .41, map: leafMap,
  });
  mat.customProgramCacheKey = () => close ? 'outer-tips' : middle ? 'outer-sprays' : 'outer-branches';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.groveRange = range;
    shader.uniforms.barkScan = { value: bark.map };
    const vary = 'varying vec3 vHill; varying vec4 vBranch;\n';
    shader.vertexShader = vary + (close ? 'attribute vec3 bud;\n' : '') + 'attribute float light;\n' + treeBlend
      + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float h = length(instanceMatrix[1].xyz);
        vec3 centre = instanceMatrix[3].xyz + vec3(0.,.61*h,0.);
        // Only the front faces share a raised central tip. Its barycentric
        // weight is exactly zero throughout a reverse leaf layer.
        float ridge = ${middle ? '1.' : '1.-step(.18,length(fract(uv*2.)-.5))'};
        vBranch = vec4(light,nearTree(centre,h),${middle ? 'groveTree(centre,h)' : '0.'},ridge);
        ${middle ? 'vBranch.y = max(vBranch.y,cityFade(centre));' : ''}
        // A single growth field bends both wood and leaves. Taper it out
        // before the transition to the projected views of the same tree.
        vec2 drift = fract(centre.xz * vec2(.231,.1387) + centre.zx * .0657) - .5;
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb *= groveTint(centre.xz,drift,vColor.g);
        #endif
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
        ${close ? `
          float unfold = 1.-smoothstep(2.,5.,distance(cameraPosition,centre)/clamp(h,5.,19.));
          transformed += bud*unfold;
          vBranch.z = unfold;
        ` : ''}
        transformed = crownHabit(transformed,centre.xz);
        vBranch.x *= 1.+.23*tip*crown;
        vHill = (instanceMatrix * vec4(transformed,1.)).xyz;
        if (light < 0.) vMapUv.y += dot(drift,vec2(.36,.63));
      `);
    shader.fragmentShader = vary + 'uniform sampler2D barkScan;\n'
      + shader.fragmentShader.replace('#include <map_fragment>', `
      ${middle ? '' : `
        vec3 panel = cross(dFdx(vViewPosition),dFdy(vViewPosition));
        panel *= inversesqrt(max(1.e-27,dot(panel,panel)));
        vec2 dx = dFdx(vMapUv);
        vec2 dy = dFdy(vMapUv);
        float facingPanel = abs(dot(panel,normalize(vViewPosition)));
        ${close ? `
          // Project a second set of fine, broken leaf margins through
          // the crown, so a long edge cannot stretch every leaf on it.
          vec2 brush = vHill.xz*vec2(.41,.48)
            + vec2(.19,-.32)*vHill.y + vec2(.23,-.13)*vHill.zx;
          vec2 brushX = dFdx(brush);
          vec2 brushY = dFdy(brush);
        ` : ''}
      `}
      ${stipple}
      ${middle ? 'if (fleck < vBranch.y || fleck >= vBranch.z) discard;' : 'if (fleck >= vBranch.y) discard;'}
      bool wood = vBranch.x < 0.;
      vec3 relief = vec3(0.);
      if (wood) {
        vec3 grain = texture2D(barkScan,vMapUv).rgb;
        diffuseColor.rgb = grain * vec3(.52,.42,.33) + vec3(.029,.02,.012);
      } else {
        bool cypress = min(vMapUv.x,vMapUv.y)>.5;
        vec2 fan = fract(vMapUv*2.)-.5;
        ${middle ? 'vec4 sprig = texture2D(map,vMapUv,-.26);' : `
          // Sample a different angle of the darker inner spray. This is
          // real geometry behind the outer leaves, not a view-space offset.
          float backLayer = 1.-step(.0001,vBranch.w);
          mat2 turn = cypress ? mat2(-1.04,.19,.19,1.04) : mat2(.31,1.07,-1.07,.31);
          vec2 local = mix(fan,turn*fan,backLayer);
          float localRadius = dot(local,local);
          if (localRadius >= .229) discard;
          vec2 sampleUV = vMapUv + .5*(clamp(local,vec2(-.488),vec2(.488))-fan);
          vec2 gx = mix(dx,turn*dx,backLayer);
          vec2 gy = mix(dy,turn*dy,backLayer);
          float bias = cypress ? .75 : .83;
          vec4 sprig = textureGrad(map,sampleUV,bias*gx,bias*gy);
          ${close ? `
            // Mirror in the central, porous part of the first broadleaf
            // tile. Stems and the sheltered reverse layer stay intact.
            vec2 pattern = .087 + abs(fract(brush)-.5)*.326;
            vec4 fine = textureGrad(map,pattern,brushX*.28,brushY*.28);
            float cut = vBranch.z*(1.-backLayer);
            diffuseColor.a *= mix(1.,.14+.86*fine.a,cut);
            diffuseColor.rgb *= 1.+cut*(.69*fine.b-.44*fine.a);
          ` : ''}
          // Thin grazing faces reveal deeper forks. Suppress the last
          // pixels of each edge before they turn into a bright shelf.
          float fade = smoothstep(.028,.29,facingPanel);
          diffuseColor.a *= (.16+.84*fade) * (1.-smoothstep(.138,.229,localRadius));
          diffuseColor.rgb *= 1.-.26*backLayer;
          fan = local;
        `}
        relief = sprig.rgb / max(.1,sprig.a);
        // A lobe spans a handful of pixels in flight. Carry the bend of
        // the entire sprig beneath the fine leaf normals lost in its mips.
        vec2 spread = vec2(1.18*fan.x+.53*fan.y,1.27*fan.y-.42*fan.x);
        relief.xy += spread*(1.-sprig.a*.55);
        float young = smoothstep(.24,.88,relief.b);
        diffuseColor.a *= sprig.a * (.89+.15*young);
        vec3 tint = mix(vec3(.74,.86,1.06),vec3(1.17,1.07,.81),young);
        // Darker undersides and half-sheltered sprays interrupt the
        // uniform bright patches of the compact street orchards.
        float opening = smoothstep(.43,1.23,vBranch.x);
        diffuseColor.rgb *= tint*(.181+relief.b*1.12)*(.21+.73*vBranch.x)*(.82+.23*opening);
        if (cypress) {
          // Darker old scales at the attachment, pale ascending tips.
          // Tie light to the texture so even reduced fans retain relief.
          float flush = smoothstep(-.29,.41,fan.y+.39*(relief.b-.5));
          float seam = abs(fan.x)-.18*fan.y;
          relief.x += fan.x*(.23+.39*flush);
          relief.y += .23*(relief.b-.53)-.16*fan.y;
          diffuseColor.rgb *= mix(vec3(.8,.94,1.02),vec3(1.63,1.41,.98),flush);
          diffuseColor.a *= .89+.15*young-.12*seam;
        }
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
          vec3 observer = normalize(vViewPosition);
          float halo = max(0.,-dot(observer,sun));
          float facing = dot(normal,observer);
          float back = max(0.,-dot(normal,sun)*sign(facing));
          float film = (.31 + .69 * relief.b) * smoothstep(.15,.95,vBranch.x);
          float glow = back * (.25 + (.61 + .81*(1.-abs(facing))) * halo * halo);
          outgoingLight += diffuseColor.rgb * directLight.color * RECIPROCAL_PI
            * vec3(1.24,1.09,.55) * glow * film;
        }
      #endif
      ${leafIrradiance}
      outgoingLight += diffuseColor.rgb * (wood ? .184 : .166) * leafLight;
      if (!wood) {
        float window = smoothstep(.19,.97,vBranch.x+.32*(relief.b-.5));
        // Transmitted skylight comes from the broad crown, including the
        // surrounding shoots. Do not apply the tiny spray's occlusion to
        // this component again after the solar shadow and baked shelter.
        vec3 crown = mix(diffuseColor.rgb,vec3(.102,.135,.056),.47);
        outgoingLight += crown*leafSky*(.18+.34*window);
      }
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
  const tips = [];
  let buds;
  const previous = new Vector3(Infinity, 0, 0);
  const transform = new THREE.Matrix4();
  const color = new THREE.Color();
  let leaves;
  function append(fans, type, batch, i) {
    const middle = fans === grove;
    const close = fans === tips;
    if (!fans[type]) {
      if (middle) sprays ??= material(range, true);
      else if (close) buds ??= material(range, false, true);
      else leaves ??= material(range);
      const model = close ? new THREE.InstancedMesh(forkedTips(type), buds, 48)
        : new THREE.InstancedMesh(middle ? boughs[type] : trunks[type], middle ? sprays : leaves, 1536);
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
      for (const layer of [batches, grove, tips]) {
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
    tips.forEach((batch) => { batch.count = 0; });
    range.value = 0;
    // Tall trees can enter their middle layer while the eye is still
    // inside the inner rings. The grid below already bounds the search.
    if (eye.y > 2240) return;
    const cx = Math.floor(eye.x / cells);
    const cz = Math.floor(eye.z / cells);
    const candidates = [];
    const closest = [];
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
          if (quality >= 50 && reach < 5) closest.push({ type, batch, i, reach });
          else if (distance <= near + 26) append(batches, type, batch, i);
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
    const budget = medium ? 24 : 48;
    if (closest.length > budget) closest.sort((a, b) => a.reach - b.reach);
    closest.forEach(({ type, batch, i }, j) => append(j < budget ? tips : batches, type, batch, i));
    tips.forEach(upload);
    batches.forEach(upload);
    grove.forEach(upload);
  };
  return { add, update };
}
