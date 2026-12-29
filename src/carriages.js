import * as THREE from 'three';
import { driver as charioteer } from './passenger.js';
import { active, activityDensity, releaseBatch, releasePose } from './activity.js';
import { CrowdGroup } from './citizens.js';
import { deliveryRoutes } from './freight.js';
import { coach, axle, hitch, cargoVariant } from './coachwork.js';
import { finish, sides } from './saddlery.js';
import steed from './steed.js';
import { reinLeather } from './carriageFinish.js';
import distantTeams, { coverage } from './distantTeams.js';
import { transition } from './teamProfile.js';

const { PI, sin, cos } = Math;
const { lerp, smoothstep } = THREE.MathUtils;
const tau = PI * 2;
const halfTrack = 0.787;
const contactPlane = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
const reins = reinLeather();
let contactMaterial;

function contactMarks(group) {
  if (!contactMaterial) {
    const n = 64;
    const data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y += 1) {
      for (let i = 0; i < n; i += 1) {
        const d = ((i + 0.5) / n - 0.5) ** 2 + ((y + 0.5) / n - 0.5) ** 2;
        data.set([8, 5, 3, 219 * Math.max(0, 1 - d * 4) ** 2.45], (y * n + i) * 4);
      }
    }
    const map = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    contactMaterial = new THREE.MeshBasicMaterial({
      map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    });
  }
  // 雙馬競車最多有八個蹄印、兩個輪印和三片軀幹下的軟影。
  const marks = [];
  const batch = new THREE.InstancedMesh(contactPlane, contactMaterial.clone(), 13);
  batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  batch.frustumCulled = false;
  // 舊斜影有深度寫入；即使它在日影圖涵蓋範圍內淡出也不能擋掉蹄下的軟影。
  batch.renderOrder = 2;
  batch.material.onBeforeCompile = (shader) => {
    const varying = 'varying float vContact;\n';
    shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vContact = mix(1.,.33,smoothstep(.46,1.5,length(instanceMatrix[0].xyz)));
    `);
    shader.fragmentShader = varying + shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      diffuseColor.a *= vContact;
    `);
  };
  group.add(batch);
  const matrix = new THREE.Matrix4();
  function contact(parent, x, z, width, length) {
    const mark = { parent, x, z, width, length, scale: 1 };
    marks.push(mark);
    return mark;
  }
  function draw(opacity) {
    batch.material.opacity = opacity;
    batch.visible = opacity > 0;
    if (!batch.visible) return;
    let count = 0;
    marks.forEach(({ parent, x, z, width, length, scale }) => {
      if (!scale) return;
      matrix.makeScale(width * scale, 1, length * scale).setPosition(x, 0.006, z);
      if (parent !== group) matrix.elements[12] += parent.position.x;
      if (parent !== group) matrix.elements[14] += parent.position.z;
      batch.setMatrixAt(count, matrix);
      count += 1;
    });
    batch.count = count;
    batch.instanceMatrix.needsUpdate = true;
  }
  return { contact, draw };
}

// 城內建築的日影圖只在移動鏡頭時更新。將低面數的動態輪廓沿光向投到
// 石道或沙地，保留車輻空隙、移動的馬腿與握韁的雙臂，不寫入靜態日影圖。
function projection(direction, y) {
  const material = new THREE.ShadowMaterial({
    color: 0x211b18, transparent: true, opacity: 0.65, depthWrite: true,
    depthFunc: THREE.LessDepth, side: THREE.DoubleSide, forceSinglePass: true,
  });
  // 以同一平面方程計算逐像素深度。影子輪廓相疊處也只混色一次，
  // 避免不同三角形的內插深度誤差在蹄下產生閃爍。
  const clip = new THREE.Matrix4();
  const plane = new THREE.Vector4();
  const viewport = new THREE.Vector4();
  const depth = new THREE.Vector3();
  material.onBeforeRender = (renderer, scene, camera) => {
    renderer.getCurrentViewport(viewport);
    clip.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse).transpose();
    plane.set(0, 1, 0, -y - 0.019).applyMatrix4(clip);
    depth.set(-plane.x / (plane.z * viewport.z), -plane.y / (plane.z * viewport.w),
      0.5 + (plane.x + plane.y - plane.w) / (2 * plane.z));
    depth.z -= depth.x * viewport.x + depth.y * viewport.y;
  };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.slope = { value: direction };
    shader.uniforms.pavement = { value: y + 0.019 };
    shader.uniforms.planeDepth = { value: depth };
    shader.fragmentShader = `uniform vec3 planeDepth; varying float castWeight;
      ${shader.fragmentShader}`.replace('#include <logdepthbuf_fragment>', `
      gl_FragDepth = dot(planeDepth, vec3(gl_FragCoord.xy, 1.));
      `).replace('1.0 - getShadowMask()', 'getShadowMask() * castWeight')
      .replace('#include <tonemapping_fragment>', `
        if (gl_FragColor.a < .002) discard;
        #include <tonemapping_fragment>
      `);
    shader.vertexShader = `uniform vec2 slope; uniform float pavement; varying float castWeight;
    ${shader.vertexShader}`.replace('#include <project_vertex>', `
      vec4 ground = modelMatrix * vec4(transformed, 1.);
      castWeight = 1. - smoothstep(35., 51., length(cameraPosition - ground.xyz));
      ground.xz -= slope * (ground.y - pavement);
      ground.y = pavement;
      vec4 mvPosition = viewMatrix * ground;
      gl_Position = projectionMatrix * mvPosition;
    `).replace('#include <worldpos_vertex>', 'vec4 worldPosition = ground;');
  };
  function project(source, geometry = source.geometry) {
    let mesh;
    if (source.isSkinnedMesh) {
      mesh = new THREE.SkinnedMesh(geometry, material);
      mesh.bind(source.skeleton, source.bindMatrix);
      mesh.boundingSphere = geometry.boundingSphere.clone();
    } else mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = 3;
    return mesh;
  }
  return { project, material };
}

// 同一條皮韁由手掌繞過馬肩，固定在各自轉動的銜鐵環上。
// 收放量取自掌心到銜鐵的縱向距離，沿用原有的皮帶頂點。
function traces(team, trot, hands) {
  const points = [];
  const segments = 26;
  const width = 9;
  const center = new THREE.Vector3();
  const p = new THREE.Vector3();
  team.forEach(({ group, rings }) => {
    const offset = group.position.x;
    sides.forEach((s, side) => {
      const hand = (trot ? Math.sign(offset) : s) * 0.19;
      const h = trot ? 1.972 : 1.665;
      const a = (trot ? 0.325 : 0.577);
      const end = hitch(trot);
      const path = new THREE.CatmullRomCurve3([
        [hand, h, a], [lerp(hand, offset + s * 0.329, 0.69), 1.567, 1.41],
        [offset + 0.347 * s, 1.489, end - 0.262], [offset + 0.323 * s, 1.551, end + 0.41],
        [offset + 0.216 * s, 1.546, end + 0.953], [offset + 0.095 * s, 1.615, end + 1.225],
      ].map((v) => new THREE.Vector3(...v)));
      const cord = new THREE.TubeGeometry(path, segments, .01, width - 1);
      // 壓扁皮韁的截面，沿曲線標架連續翻轉，讓兩側滾邊固定在帶緣。
      for (let i = 0; i <= segments; i += 1) {
        path.getPointAt(i / segments, center);
        for (let j = 0; j < width; j += 1) {
          const theta = tau * j / (width - 1);
          const x = -Math.sign(cos(theta)) * Math.abs(cos(theta)) ** .64;
          const y = Math.sign(sin(theta)) * Math.abs(sin(theta)) ** .64;
          p.copy(center).addScaledVector(cord.normals[i], x * .005).addScaledVector(cord.binormals[i], y * .01);
          cord.attributes.position.setXYZ(i * width + j, p.x, p.y, p.z);
        }
      }
      points.push({
        cord, bit: rings[side], side: .095 * s,
        grip: hands?.[hand > 0 ? 1 : 0], origin: path.points[0],
        rest: cord.attributes.position.array.slice(),
      });
    });
  });
  const group = new THREE.Group();
  points.forEach(({ cord }) => {
    const mesh = new THREE.Mesh(cord, reins);
    mesh.receiveShadow = true;
    group.add(mesh);
  });
  function pull(range, detail) {
    const follow = 1 - smoothstep(range, 17.5, 24);
    points.forEach(({ cord, bit, side, grip, origin, rest }) => {
      const { position } = cord.attributes;
      const dx = grip ? (grip.x - origin.x) * follow : 0;
      const dy = grip ? (grip.y - origin.y) * follow : 0;
      const dz = grip ? (grip.z - origin.z) * follow : 0;
      const stretch = (bit.z - 1.225 - dz) * detail;
      for (let i = 0; i <= segments; i += 1) {
        const start = 1 - smoothstep(i, 0, 8);
        const end = smoothstep(i, 14, segments);
        const sag = stretch * .47 * sin(PI * i / segments);
        const x = start * dx + (bit.x - side) * end;
        const y = start * dy + (bit.y - 1.615) * end + sag;
        const z = start * dz + (bit.z - 1.225) * end;
        for (let j = 0; j < width; j += 1) {
          const k = i * width + j;
          position.setXYZ(k, rest[k * 3] + x, rest[k * 3 + 1] + y, rest[k * 3 + 2] + z);
        }
      }
      position.needsUpdate = true;
    });
  }
  return { group, pull };
}

function vehicle(route, project) {
  const { seed, trot } = route;
  const group = new THREE.Group();
  const { contact, draw } = contactMarks(group);
  group.name = trot ? '雙馬競車' : '運貨馬車';
  const variant = trot ? 3 : cargoVariant(seed);
  const radius = axle(trot);
  const floor = trot ? 0.702 : 0.795;
  const { group: driver, drive, hands } = charioteer(seed, trot);
  driver.position.set(0, floor, trot ? 0 : 0.252);
  const shadows = [];
  const gear = [];
  const attach = (mesh, shape) => {
    const ghost = project(mesh, shape);
    mesh.add(ghost);
    shadows.push(ghost);
  };
  const chassis = (wheel) => {
    const shape = coach(variant, wheel, true);
    const part = new THREE.Mesh(shape, finish());
    part.receiveShadow = true;
    attach(part, shape);
    gear.push({ part, wheel });
    group.add(part);
    return part;
  };
  const passengerShadow = project(driver.children.at(-1));
  driver.add(passengerShadow);
  shadows.push(passengerShadow);
  group.add(driver);
  chassis(false);
  contact(group, 0, 0.071, 2.78, trot ? 2.1 : 3.5);
  const wheels = sides.map((s) => {
    const wheel = chassis(true);
    wheel.position.set(s * halfTrack, radius, 0);
    contact(group, s * halfTrack, 0, 0.48, 0.82);
    return wheel;
  });
  const team = (trot ? sides : [0]).map((s, i) => {
    const horse = steed(seed + i * 7, trot, contact, project, route);
    horse.group.position.set(s * 0.489, 0, hitch(trot));
    group.add(horse.group);
    return horse;
  });
  const ties = traces(team, trot, hands);
  group.add(ties.group);
  const blend = transition(group);

  function ride(x, z, yaw, distance, turn, range, { medium, shade }, fast) {
    const high = !fast && range < 26;
    const cast = !fast && range < 55;
    group.position.set(x, trot ? 12.055 : 12.003, z);
    group.rotation.y = yaw;
    blend.value = medium;
    shadows.forEach((o) => { o.visible = cast; });
    // 輪圈沿用精細版整圓，十邊形的簡輪會令輪緣每次貼地上下起伏。
    gear.forEach(({ part, wheel }) => { part.geometry = coach(variant, wheel, !wheel && !high); });
    // 輪子按各自走過的弧長滾動。彎道內側輪的路程少一段半輪距乘上轉角。
    wheels.forEach((wheel, i) => {
      wheel.rotation.x = (distance - sides[i] * halfTrack * turn) / radius;
    });
    const detail = fast ? 0 : 1 - smoothstep(range, 18, 35);
    let steer = 0;
    for (const horse of team) steer = horse.animate(distance, high, cast, detail, x, z, yaw);
    if (drive) drive(distance, range, team, detail, steer);
    else driver.rotation.set(.021 * sin(distance * 8.39 - .6), .13 * steer,
      .018 * sin(distance * 4.4 + seed) - .06 * steer);
    draw(1 - shade);
    ties.group.visible = range < 52;
    if (ties.group.visible) ties.pull(range, detail);
  }
  return { group, ride };
}

function arena() {
  const tracks = [858, 862, 867, 873, 881, 888, 895, 902, 909, 916, 923, 928];
  const racers = [];
  const groups = 28;
  for (let i = 0; i < groups; i += 1) {
    tracks.forEach((r, j) => {
      const seed = 51 + i * (tracks.length + 1) + j;
      const band = Math.floor(j / 4);
      const stagger = 19 * sin(7.47 * i + 13.78 * band) + 14 * sin(4.21 * seed);
      const lead = i === 0 && !band;
      const start = lead ? 28 + 15 * j + sin(seed * 50) * 9 : stagger;
      const offset = tau * (i + band / 3) / groups + start / r;
      const speed = [3.49 / 858, 4.03 / 891, 4.58 / 917][band];
      const phase = 1.8 * seed;
      racers.push({
        seed, trot: true,
        anchor(distance, target) {
          const angle = distance / r;
          target.x = r * sin(angle);
          target.z = r * cos(angle);
          target.yaw = angle + PI / 2;
        },
        at(seconds, show) {
          // 並列的車手各有一小段加速與收步，在相鄰跑道輪流領先。
          // 變速造成的位移有界，長時間播放仍維持同一跑道的車距。
          const surge = lead ? 0 : 8 * sin(phase + seconds * 0.068);
          const turn = offset + speed * seconds + surge / r;
          show(r * sin(turn), r * cos(turn), turn + PI / 2, r * turn, turn);
        },
      });
    });
  }
  return racers;
}

export function carriages(scene) {
  const root = new CrowdGroup();
  root.name = 'carriages';
  root.userData.dynamic = true;
  scene.add(root);
  const direction = new THREE.Vector2(1.66, 0.68);
  const sun = scene.children.find((item) => item.isDirectionalLight);
  const reach = new THREE.Vector3();
  const street = projection(direction, 12);
  const sand = projection(direction, 12.055);
  const freight = deliveryRoutes();
  const racing = arena();
  const routes = [...freight, ...racing];
  const traffic = distantTeams(root, freight.length, racing.length, direction);
  const facing = new THREE.Vector3();
  return (camera, seconds, cycle) => {
    if (activityDensity('freight', cycle) === 0) {
      if (root.visible) {
        root.visible = false;
        // 近車離開場景，遠景車隊、揚沙與投影一併停用。
        for (const child of root.children.slice()) {
          if (child.isInstancedMesh) releaseBatch(child);
          else root.remove(child);
        }
        for (const route of routes) route.model?.group.traverse(releasePose);
      }
      return;
    }
    root.visible = true;
    // 近馬的距離判斷也控制揚沙，僅停繪斜影材質，接觸影和沙塵維持原狀。
    const cast = camera.userData.quality?.shadow !== 0;
    street.material.visible = cast;
    sand.material.visible = cast;
    if (cast && sun) {
      reach.subVectors(sun.position, sun.target.position).normalize();
      if (reach.y > 0.02) direction.set(reach.x, reach.z).divideScalar(Math.max(0.32, reach.y));
    }
    const eye = camera.position;
    camera.getWorldDirection(facing);
    const half = camera.fov * PI / 360;
    const cosine = Math.cos(Math.atan(Math.tan(half) * Math.hypot(camera.aspect, 1)));
    const fast = camera.userData.quality?.performance;
    const detail = fast
      ? Math.max(14, Math.min(32, 9 / Math.tan(half)))
      : Math.max(55, Math.min(230, 35 / Math.tan(half)));
    traffic.clear(seconds, cast, !fast);
    routes.forEach((route) => {
      if (!active(route.trot ? 'racing' : 'freight', route.seed, cycle)) {
        if (route.model?.group.parent) root.remove(route.model.group);
        return;
      }
      route.at(seconds, (x, z, yaw, distance, turn) => {
        const dx = x - eye.x;
        const dz = z - eye.z;
        const dy = 13 - eye.y;
        const range = Math.hypot(dx, dy, dz);
        const depth = dx * facing.x + dy * facing.y + dz * facing.z;
        const padding = route.trot && !fast ? 30 : 10;
        const visible = range < 4300 && depth > range * cosine - padding;
        const levels = visible && coverage(range, detail);
        // 效能模式提早交給合批模型，馬蹄接觸影也要同期移交。
        if (fast && levels) levels.shade = levels.medium;
        const near = levels && levels.medium < 1 && depth > range * cosine - 10;
        if (visible) traffic.place(route, x, z, yaw, distance, turn, levels);
        if (!near) {
          if (route.model?.group.parent) root.remove(route.model.group);
          return;
        }
        if (!route.model) {
          route.model = vehicle(route, route.trot ? sand.project : street.project);
          if (!route.trot && scene.userData.lightPedestrian) {
            const lit = new Set();
            route.model.group.traverse(({ material }) => {
              if (material?.isMeshStandardMaterial && !material.transparent) lit.add(material);
            });
            lit.forEach(scene.userData.lightPedestrian);
          }
        }
        if (!route.model.group.parent) root.add(route.model.group);
        route.model.ride(x, z, yaw, distance, turn, range, levels, fast);
      });
    });
    traffic.flush();
  };
}
