import * as THREE from 'three';
import { seeded } from './builder.js';
import { foliage } from './botany.js';
import { bedClearance } from './streetBeds.js';

// 只延伸植穴原有的草皮材質，沿用石面著色器的世界座標、岩屑和入射光。
// 葉叢與色斑使用相同的兩個波長，疏草處露出風乾的土色，邊緣帶有細碎砂礫。
function drySoil(grass) {
  const previous = grass.onBeforeCompile;
  const key = grass.customProgramCacheKey();
  grass.customProgramCacheKey = () => key + '/garden-soil';
  grass.onBeforeCompile = function compile(shader, renderer) {
    previous.call(this, shader, renderer);
    // 切角植穴的 uv.y 是至邊緣的比例。沿用草皮的乾土紋理，近樹處加深積葉。
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      if (uv.x>1.9) {
        vMargin = vec4(uv.y*.5*min(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz)));
        vStock.w = 1.;
      }
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 plot = vStone.xz;
      float water = sin(plot.x*1.78+plot.y*.85+sin(plot.y*.98+plot.x*1.37)*2.32
        +sin(plot.y*4.1+plot.x*2.19)*.41) + sin(plot.y*2.79-plot.x*.39+sin(plot.y*.79-plot.x*2.51)*1.41);
      vec3 shoots = texture2D(map,plot*.73+vSalt.xy).rgb;
      vec3 sand = texture2D(weather,plot*1.39+vSalt.yx).rgb;
      float fringe = 1.-smoothstep(.015,.46,edge+(speck-.18)*.88);
      float soilMix = .143*water + (speck-.135)*2.46 + (shoots.g-.136)*2.08 + .119;
      float clump = smoothstep(-.49,.55,soilMix-fringe*.52);
      vec3 clay = vec3(.121,.076,.041)*clamp(.22+4.33*sand.r,.31,1.52);
      vec3 stems = diffuseColor.rgb * vec3(.84,1.07,.76)*clamp(.39+2.72*shoots.g,.38,1.67);
      diffuseColor.rgb = mix(clay,stems,.14+.83*clump);
      diffuseColor.rgb *= .73+1.34*speck;
      // Resolve clustered rootlets and chips on exposed loam. Reuse the
      // existing scans at centimetre scale and filter with the camera footprint.
      float loamFine = 1.-smoothstep(.006,.029,length(fwidth(plot)));
      if (loamFine > .001) {
        vec3 chip = texture2D(weather, plot*7.3 + vSalt.xy).rgb;
        vec3 moss = texture2D(map, plot*3.81 - vSalt.yx).rgb;
        float gravel = smoothstep(.18,.30,chip.r + .46 * sand.r) * (1.-.72*clump);
        vec3 crumb = mix(vec3(.24,.138,.075),vec3(.54,.44,.32),smoothstep(.12,.35,chip.g));
        diffuseColor.rgb *= 1. + loamFine * clamp((moss.g-.13)*1.82 + (chip.b-.09)*1.39,-.32,.49);
        diffuseColor.rgb = mix(diffuseColor.rgb,crumb,.42*loamFine*gravel);
      }
      if (vStock.w > .99) {
        float wear = smoothstep(.09,1.12,edge+.92*(speck-.18));
        diffuseColor.rgb = mix(vec3(.32,.198,.095)*(.37+3.3*sand.r),diffuseColor.rgb,wear);
        diffuseColor.rgb *= mix(1.,.49+.84*speck,smoothstep(.37,3.88,edge));
      }
      if (f.y<.71) diffuseColor.rgb = vec3(.36,.256,.129)*(.5+2.84*sand.r);
    `);
  };
}

const { smoothstep } = THREE.MathUtils;

// 尖葉、低垂的枯葉與不規則的小石子共用頂點色和一次繪製。
function tuft(seed) {
  const rng = seeded(seed);
  const shape = new THREE.BufferGeometry();
  const points = [];
  const colors = [];
  const bladeUV = [];
  const faces = [];
  const tint = new THREE.Color();
  function vert(x, y, z, tone, s = 0, t = -1) {
    points.push(x, y, z);
    bladeUV.push(Math.round(s * 127), Math.round(t * 127));
    colors.push(tint.r * tone, tint.g * tone, tint.b * tone);
  }
  const blades = [0x9c9955, 0x838c39, 0xc3af64, 0x8a953e, 0x737637, 0x879252];
  for (let i = 0; i < 22; i += 1) {
    const fallen = i >= 19;
    const a = rng() * 6.283;
    const x = Math.sin(a);
    const z = Math.cos(a);
    const angle = i * 2.4;
    const r = rng() * (fallen ? .19 : .108);
    const cx = Math.sin(angle) * r;
    const cz = Math.cos(angle) * r;
    const height = fallen ? .009 : .052 + .125 * rng();
    const reach = fallen ? .061 + .06 * rng() : .046 + .089 * rng();
    const w = fallen ? .01 + .009 * rng() : .003 + .004 * rng();
    const base = points.length / 3;
    tint.setHex(fallen ? (i === 20 ? 0xc19b55 : 0x875c2f) : blades[Math.floor(blades.length * rng())]);
    const root = fallen ? .002 : -.009;
    const d = fallen ? .002 : w;
    const steps = fallen ? 4 : 3;
    const lean = rng() * .54 - .27;
    const curl = Math.sin(seed * 2.63 + i * 4.01);
    const roll = Math.cos(i * 5.61 + seed);
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      const span = fallen ? d + w * Math.sin(Math.PI * t) : d * (1 - t * t * .86);
      const rise = root + 1.46 * height * t - .43 * height * t * t
        + Math.sin(Math.PI * t) * (fallen ? .004 : .12 * height * curl);
      const run = fallen ? reach * t : reach * t * (.15 + .85 * t);
      const drift = lean * t * reach + .11 * reach * curl * Math.sin(Math.PI * t);
      const px = cx + run * x + drift * z;
      const pz = cz + run * z - drift * x;
      const twist = roll * t * 1.32;
      const sx = span * (z * Math.cos(twist) + x * Math.sin(twist));
      const sz = span * (x * Math.cos(twist) - z * Math.sin(twist));
      const fold = span * (fallen ? .25 : .53) * Math.sin(5.3 * t + i);
      vert(px - sx, rise - fold, pz + sz, .53 + 1.18 * t, -1, fallen ? -1 : t);
      vert(px + sx, rise + fold, pz - sz, .41 + 1.03 * t, 1, fallen ? -1 : t);
      const p = base + 2 * step;
      faces.push(p, p + 2, p + 1);
      if (step < steps - 1) faces.push(p + 2, p + 3, p + 1);
    }
    vert(cx + reach * (x + lean * z), fallen ? .005 : height, cz + reach * (z - lean * x),
      1.46, 0, fallen ? -1 : 1);
  }
  const cx = .116 * (rng() - .5);
  const cz = .173;
  const base = points.length / 3;
  tint.setHex(seed % 2 ? 0x918063 : 0xc6b99b);
  vert(cx, .014, cz, 1);
  for (let i = 0; i < 6; i += 1) {
    const a = i * Math.PI / 3;
    vert(cx + Math.sin(a) * (.018 + .017 * rng()), -.003, cz + Math.cos(a) * .022, .58);
    faces.push(base, base + 1 + i, base + 1 + (i + 1) % 6);
  }
  shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  shape.setAttribute('bladeUV', new THREE.Int8BufferAttribute(bladeUV, 2, true));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  // 葉叢內部的散射光抬高極窄葉片的受光法線，避免側看成排漆黑。
  const { normal } = shape.attributes;
  for (let i = 0; i < base; i += 1) normal.setY(i, Math.abs(normal.getY(i)) + .79);
  shape.normalizeNormals();
  return shape;
}

// Keep the planting data on the CPU. Invalidate both the instance buffers
// and the geometry's vertex bindings so Three uploads them together on return.
export function releasePlants(root) {
  root.visible = false;
  for (const mesh of root.children) {
    mesh.visible = false;
    mesh.count = 0;
    mesh.dispose();
    mesh.geometry.dispose();
  }
}

function scatter(m, k, geometry, eye, add, planes, pt, reach) {
  const { type, userData } = geometry;
  const cx = m[k + 12];
  const cz = m[k + 14];
  const circle = type === 'CircleGeometry';
  const pot = circle || type === 'CylinderGeometry';
  const y = m[k + 13] + (circle ? 0 : m[k + 5] / 2);
  const dx = Math.hypot(m[k], m[k + 2]);
  const dz = Math.hypot(m[k + 8], m[k + 10]);
  const w = pot ? dx * (circle ? .89 : 1) : dx / 2;
  const d = pot ? w : dz / 2;
  const radius = w + d;
  if ((cx - eye.x) ** 2 + (cz - eye.z) ** 2 + (y - eye.y) ** 2 > (33 * reach + radius) ** 2) return;
  if (planes) {
    pt.set(cx, y, cz);
    const guard = -(radius + 5);
    if (planes[0].distanceToPoint(pt) < guard || planes[1].distanceToPoint(pt) < guard
      || planes[4].distanceToPoint(pt) < guard) return;
  }
  const rng = seeded(Math.round(cx * 13077 + cz * 57491));
  const count = Math.ceil(4 * w * d * 5.3);
  for (let i = 0; i < count; i += 1) {
    const u = w * (2 * rng() - 1);
    const v = d * (2 * rng() - 1);
    let rim = pot ? w - Math.hypot(u, v) : Math.min(w - Math.abs(u), d - Math.abs(v));
    if (userData.cornerCut) rim = bedClearance(u, v, w, d, userData.cornerCut) - .37;
    if (rim < .07) continue;
    const x = cx + m[k] * u / dx + m[k + 8] * v / dz;
    const z = cz + m[k + 2] * u / dx + m[k + 10] * v / dz;
    const moisture = Math.sin(x * 1.78 + z * .85 + Math.sin(z * .98 + x * 1.37) * 2.32
      + Math.sin(z * 4.1 + x * 2.19) * .41)
      + Math.sin(z * 2.79 - x * .39 + Math.sin(z * .79 - x * 2.51) * 1.41);
    if (rng() > .68 + .22 * moisture) continue;
    const yaw = rng() * 6.283;
    const width = Math.min(rim * 3, .63 + .73 * rng());
    const high = (.44 + .82 * rng()) * (1 + .22 * moisture);
    const shade = .96 + .53 * rng();
    const range = (15 + 17 * rng()) * reach;
    const dist = (eye.x - x) ** 2 + (eye.y - y) ** 2 + (eye.z - z) ** 2;
    if (dist >= range * range) continue;
    if (planes && dist > 25) {
      pt.set(x, y, z);
      if (planes[0].distanceToPoint(pt) < -1.2 || planes[1].distanceToPoint(pt) < -1.2
        || planes[2].distanceToPoint(pt) < -1.2 || planes[3].distanceToPoint(pt) < -1.2
        || planes[4].distanceToPoint(pt) < -1.2) continue;
    }
    const fade = 1 - smoothstep(dist, range * range * .56, range * range);
    add(i % 2, x, y, z, yaw, width, high * fade, shade, moisture);
  }
}

// 僅讀取目前街區的草地批次，局部座標沿用原來的旋轉與範圍，沒有另外覆蓋石板道。
export default function groundCover(b) {
  drySoil(b.mats.grass);
  const material = foliage(new THREE.MeshLambertMaterial({
    vertexColors: true, side: THREE.DoubleSide, name: 'orchard floor',
  }), .26);
  const root = new THREE.Group();
  root.name = '樹下短草';
  root.userData.dynamic = true;
  b.scene.add(root);
  const draws = [4012, 4013].map((seed) => {
    const mesh = new THREE.InstancedMesh(tuft(seed), material, 1570);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(mesh);
    return mesh;
  });
  const matrix = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const tone = new THREE.Color();
  const add = (j, x, y, z, yaw, w, h, shade, moisture) => {
    const mesh = draws[j];
    if (mesh.count === mesh.instanceMatrix.count) return;
    matrix.makeRotationY(yaw).scale(scale.set(w, h, w)).setPosition(x, y, z);
    mesh.setMatrixAt(mesh.count, matrix);
    mesh.setColorAt(mesh.count, tone.setRGB(shade * (.91 - .145 * moisture), shade, shade * .86));
    mesh.count += 1;
  };
  const last = new THREE.Vector3(0, -500, 0);
  const facing = new THREE.Vector3();
  const prevFacing = new THREE.Vector3(0, 0, -1);
  const frustum = new THREE.Frustum();
  const projView = new THREE.Matrix4();
  const pt = new THREE.Vector3();
  let lastSealed = false;
  let lastFlora;
  let beds;
  return (camera) => {
    const flora = camera.userData?.quality?.flora;
    if (flora === 0) {
      if (lastFlora !== 0) releasePlants(root);
      lastFlora = flora;
      return;
    }
    const { position } = camera;
    const hasCamera = Boolean(camera.projectionMatrix && camera.matrixWorldInverse);
    const sealed = Boolean(camera.userData?.templeSealed);
    if (hasCamera) camera.getWorldDirection(facing);
    if (lastFlora === flora && last.distanceToSquared(position) < .27 && sealed === lastSealed
      && (!hasCamera || prevFacing.dot(facing) > .99)) return;
    last.copy(position);
    lastFlora = flora;
    lastSealed = sealed;
    if (hasCamera) prevFacing.copy(facing);
    root.visible = !sealed && position.y > 0 && position.y < 84;
    if (!root.visible) return;
    let planes = null;
    if (hasCamera) {
      camera.updateMatrixWorld();
      projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projView);
      planes = frustum.planes;
    }
    if (!beds) beds = b.batches.filter((mesh) => mesh.material === b.mats.grass);
    draws.forEach((mesh) => { mesh.count = 0; });
    for (const bed of beds) {
      if (!bed.visible) continue;
      for (let i = 0; i < bed.count; i += 1) {
        scatter(bed.instanceMatrix.array, i * 16, bed.geometry, position, add, planes, pt,
          flora === 50 ? .72 : 1);
      }
    }
    for (const mesh of draws) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      for (const attribute of [mesh.instanceMatrix, mesh.instanceColor]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, mesh.count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
  };
}
