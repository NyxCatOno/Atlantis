import * as THREE from 'three';
import { seeded } from './builder.js';
import { apron, footings, sandLevel } from './navigation.js';

const halfPi = Math.PI / 2;
const stoneBottom = -15;

// 正面中心微凸，沿邊切出不等寬的崩角。四圈頂點由砂漿縫向外帶出海蝕凹槽。
function pittedStone(variant) {
  const random = seeded(33179 * (variant + 1));
  const rim = [];
  for (let side = 0; side < 4; side += 1) {
    const sin = Math.sin(halfPi * side);
    const cos = Math.cos(halfPi * side);
    for (const t of [-.47, -.38, -.17, .16, .39]) {
      const u = t + (random() - .5) * .036;
      const v = t === -.47 ? -.45 - random() * .034 : -.5;
      const cut = .022 + random() ** 3 * .09 + (t === -.47 ? .053 : 0);
      rim.push({ x: u * cos - v * sin, y: u * sin + v * cos, cut });
    }
  }
  const vertices = [];
  const uv = [];
  const color = [];
  const indices = [];
  const n = rim.length;
  function point(x, y, z, shade) {
    vertices.push(x, y, z);
    uv.push(x, y);
    color.push(shade, shade, shade);
  }
  const profile = [[0, 0, .23], [.11, .66, .48], [.5, .93, .88], [1.6, 1, 1]];
  profile.forEach(([inset, height, light], j) => {
    rim.forEach(({ x, y, cut }, i) => {
      const a = vertices.length / 3;
      const b = j * n + (i + 1) % n;
      point(x * (1 - inset * cut), y * (1 - inset * cut * 1.57),
        height + (random() - .5) * .085, light * (.91 + .15 * random()));
      if (j) indices.push(a - n, b - n, a, a, b - n, b);
      if (j === profile.length - 1) indices.push(a, b, profile.length * n);
    });
  });
  point(0, 0, 1.035, 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// 礁面上的石灰殼和褐藻從同一個附著點向外散開，平面朝本地 +Z。
function colony(seed) {
  const rand = seeded(seed);
  const vertices = [];
  const colors = [];
  const indices = [];
  const faces = [];
  const tint = new THREE.Color();
  function point(x, y, z, color, value, u = 0, t = -1) {
    vertices.push(x, y, z);
    faces.push(u, t);
    colors.push(...tint.set(color).multiplyScalar(value).toArray());
  }
  const sides = 8;
  for (let i = 0; i < 10; i += 1) {
    const a = rand() * Math.PI * 2;
    const r = .11 * Math.sqrt(rand());
    const x = r * Math.cos(a);
    const y = r * Math.sin(a) * .44;
    const size = .009 + .026 * rand();
    const off = vertices.length / 3;
    const color = rand() < .3 ? 0x9c784b : 0xceb998;
    for (let j = 0; j < sides; j += 1) {
      const b = j * Math.PI * 2 / sides + a;
      const u = Math.sin(b) * size * (.79 + .43 * rand());
      const v = Math.cos(b) * size * (.71 + .45 * rand());
      const h = size * (.74 + rand() * .32);
      const rib = j % 2;
      point(x + u, y + v, -.048, color, .19, rib, -2);
      point(x + u * .84, y + v * .84, .007, color, .6, rib, -1.8);
      point(x + u * .53, y + v * .53, h, color, 1, rib);
      point(x + u * .25, y + v * .16, h * .63, 0x2a2e24, .41, rib);
      const m = off + j * 4;
      const n = off + (j + 1) % sides * 4;
      for (let k = 0; k < 3; k += 1) {
        indices.push(m + k, m + k + 1, n + k, m + k + 1, n + k + 1, n + k);
      }
    }
  }
  for (let i = 0; i < 13; i += 1) {
    const start = vertices.length / 3;
    const x = (rand() - .5) * .2;
    const width = .008 + .018 * rand();
    const height = .045 + rand() ** 2 * .29;
    const drift = .15 - rand() * .18;
    const color = rand() < .3 ? 0x977633 : 0x69672b;
    for (let k = 0; k <= 5; k += 1) {
      const t = k / 5;
      const w = width * (.46 + .58 * Math.sin(2.9 * t)) * (1 - .9 * t ** 5);
      const tip = x + drift * t * t + Math.sin(5 * t + i * 7) * .011;
      const y = t * height - .014;
      const z = -.03 + (.086 + height * .36) * Math.sin(t * 1.91);
      point(tip - w, y, z + .006 * Math.sin(4 * t), color, .18 + t, -1, t);
      point(tip + w, y, z, color, .35 + t, 1, t);
      const a = start + k * 2;
      if (k) indices.push(a - 2, a - 1, a, a - 1, a + 1, a);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(faces, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// 以公尺計算石灰管的尺寸。視角太遠便淡出，避免出現白色閃點。
const shells = `
  float shellRims(vec2 point, float tarnish) {
    vec2 p = point * 46.;
    p += .38*sin(p.yx*.69) + .54*cos(p.yx*.31);
    float fade = 1. - smoothstep(.23,.92,max(fwidth(p.x),fwidth(p.y)));
    float id = fract(52.982*fract(dot(floor(p),vec2(.06711,.00584))));
    vec2 center = vec2(id,fract(17.3*id))*.46+.27;
    float r = length(fract(p)-center)*(.87+.92*fract(id*39.41));
    float lid = smoothstep(.038,.136,r) - smoothstep(.146,.258,r);
    return lid * fade * smoothstep(.72,1.18,tarnish + id*.29);
  }
`;

function timberGrain(maps) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xc39668, roughness: .84, normalScale: new THREE.Vector2(1.31, 1.31),
  });
  maps(mat, 'rough_wood', 1);
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vMapUv.y += fract(1.34*instanceMatrix[3].x);
      vNormalMapUv = vMapUv;
    `);
    shader.fragmentShader = shells + shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec2 p = vMapUv*vec2(1.58,3.4);
      float rot = texture2D(map,vec2(vMapUv.x*3.,p.y*1.02)).g;
      float fibers = texture2D(map,vec2(vMapUv.x*7.,p.y*.57)).r;
      float moss = smoothstep(.098,.213,.7*rot+.3*fibers);
      float chalk = shellRims(p,moss);
      diffuseColor.rgb *= .65 + fibers*2.8;
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.069,.105,.036)*(.49+rot*4.),moss*.74);
      diffuseColor.rgb += vec3(.49,.388,.236)*chalk;
    `);
  };
  return mat;
}

// 顏色依水深、裂隙和附著帶改變。石塊雖共用實例幾何，採樣位置按世界座標錯開。
function dressedStone(maps) {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .98, normalScale: new THREE.Vector2(.88, .88),
  });
  maps(mat, 'sandstone_cracks', .51);
  mat.onBeforeCompile = (shader) => {
    const vary = 'varying vec3 quayPos;\n';
    shader.vertexShader = vary + shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vec3 p = (instanceMatrix * vec4(position, 1.)).xyz;
      vec2 scale = vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
      vec2 offset = fract(instanceMatrix[3].xz*vec2(.187,.37));
      // 切角和側面的貼圖順著深度展開，防止整個側面拉成條紋。
      vec2 wrap = sign(uv) * smoothstep(vec2(.38),vec2(.49),abs(uv))
        * length(instanceMatrix[2].xyz) * max(0.,1.-position.z);
      vMapUv = .51 * (uv * scale + wrap) + offset;
      vNormalMapUv = vMapUv;
      quayPos = vec3(dot(p,instanceMatrix[0].xyz)/scale.x,p.y,dot(p,instanceMatrix[2].xyz)/length(instanceMatrix[2].xyz));
    `);
    shader.fragmentShader = vary + shells + shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec2 face = vec2(quayPos.x + .47*quayPos.z,quayPos.y);
      float tide = texture2D(map, face*vec2(.11,.23)).g;
      float spot = texture2D(map, face*vec2(.43,.71)).r;
      float mineral = texture2D(map,face*vec2(1.77,1.92)).b;
      float crust = smoothstep(.29,.46,tide*.72 + spot*.09 + mineral*.25);
      float weed = 1. - .55*smoothstep(1.,9.4,-face.y);
      float algae = smoothstep(.43,.57, .43*tide + .38*spot + .11*crust)*weed;
      float bloom = smoothstep(.212,.296,mineral) * (1.-crust);
      float chalk = shellRims(face,algae);
      diffuseColor.rgb *= mix(vec3(.81,.94,1.09),vec3(.138,.367,.145),algae);
      diffuseColor.rgb *= mix(vec3(1.),vec3(.82,.42,.31),bloom);
      diffuseColor.rgb *= .235 + .28*crust + .14*smoothstep(-8.,-3.,face.y);
      diffuseColor.rgb += vec3(.43,.363,.222)*chalk*vColor.rgb;
    `);
  };
  return mat;
}

export default function quayStone(root, maps, time = { value: 0 }) {
  const mortar = new THREE.MeshStandardMaterial({ color: 0x4d4433, roughness: 1 });
  const timber = timberGrain(maps);
  const gravel = new THREE.MeshStandardMaterial({ color: 0xa89870, roughness: 1 });
  maps(gravel, 'rock_wall_03', 1.03);
  const cut = dressedStone(maps);
  const batches = [];
  function batch(name, geometry, material, capacity) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    root.add(mesh);
    batches.push(mesh);
    return mesh;
  }
  const backing = batch('沉箱石心', new THREE.BoxGeometry(), mortar, 100);
  const log = new THREE.CylinderGeometry(.239, .265, 1, 19, 7);
  const uv = log.attributes.uv;
  const timberPos = log.attributes.position;
  for (let i = 0; i < uv.count; i += 1) {
    const x = timberPos.getX(i);
    const y = timberPos.getY(i);
    const z = timberPos.getZ(i);
    const angle = Math.atan2(x, z);
    const radius = 1 + .021 * Math.cos(angle * 7 + y * 2) + .018 * Math.sin(angle * 4 - 7 * y);
    timberPos.setXYZ(i, x * radius, y, z * radius);
    uv.setY(i, uv.getY(i) * 4.5);
  }
  const piles = batch('棧橋木樁', log, timber, 192);
  const blocks = Array.from({ length: 4 }, (_, i) => batch('海蝕石砌面', pittedStone(i), cut, 2400));
  const stone = new THREE.IcosahedronGeometry(1, 1);
  const pos = stone.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const f = .96 + .16 * Math.sin(7 * x + 5 * z - 2 * y);
    pos.setXYZ(i, x * f, y * f, z * f);
  }
  stone.computeVertexNormals();
  const rubble = batch('基腳塊石', stone, gravel, 2000);
  const coating = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .76, side: THREE.DoubleSide,
  });
  coating.onBeforeCompile = (shader) => {
    shader.uniforms.quayTime = time;
    const vary = 'varying vec2 frond;\n';
    shader.vertexShader = vary + 'uniform float quayTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      frond = uv;
      float flow = sin(quayTime*1.37 + instanceMatrix[3].y*4. + 8.*position.x + 1.8*uv.y);
      transformed.x += .063 * pow(max(0.,uv.y),2.) * flow;
    `);
    shader.fragmentShader = vary + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float detail = 1. - smoothstep(.16,.49,fwidth(frond.x));
      if (frond.y >= 0.) {
        float rib = 1. - smoothstep(.02,.19,abs(frond.x));
        diffuseColor.rgb *= .9 + .51*rib + detail*.11*sin(frond.x*18. + frond.y*2.);
      } else {
        float ridges = .17*cos(frond.x*25.13) + .19*cos(frond.x*6.28) + .09*cos(frond.y*27.);
        diffuseColor.rgb *= .91 + detail*ridges;
      }
    `);
  };
  const growth = [1947, 8093].map((seed) => batch('殼簇及褐藻', colony(seed), coating, 512));
  const obj = new THREE.Object3D();
  const shade = new THREE.Color();

  function place(mesh, x, y, z, yaw, w, h, d, light, moss = 0) {
    if (mesh.count === mesh.instanceMatrix.count) return;
    obj.position.set(x, y, z);
    obj.rotation.y = yaw;
    obj.scale.set(w, h, d);
    obj.updateMatrix();
    shade.setRGB(light * (1 - moss * .35), light, light * (1 - moss * .27));
    mesh.setMatrixAt(mesh.count, obj.matrix);
    mesh.setColorAt(mesh.count, shade);
    mesh.count += 1;
  }

  function wall(p, side, u, v, compact) {
    const random = seeded(p.seed * 1723 + side * 97169);
    const yaw = p.yaw + side * halfPi;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const span = side % 2 ? p.halfD : p.halfW;
    const radius = side % 2 ? p.halfW : p.halfD;
    const x = p.x + sin * radius;
    const z = p.z + cos * radius;
    const along = Math.max(-span, Math.min(span, (u - x) * cos - (v - z) * sin));
    if (Math.hypot(x + along * cos - u, z - along * sin - v) > 55) return;
    const wet = .12 + .58 * random();
    const shore = sandLevel(x, z);
    let y = p.top;
    let row = 0;
    while (y > stoneBottom + .45) {
      const ledge = row === 0 || row === 5 || row === 10;
      const h = ledge ? .49 : .64 + random() * .33;
      let a = -span - .075;
      while (a < span) {
        let w = 1.04 + random() * 1.53;
        if (a < -span) w *= .46 + random() * .61;
        if (a + w > span - .55) w = span + .075 - a;
        const at = a + w / 2;
        const relief = (ledge ? .275 : .18) + .092 * random();
        const cx = x + at * cos - .026 * sin;
        const cz = z - at * sin - .026 * cos;
        const height = y - h / 2;
        const tone = (.81 + .45 * random()) * THREE.MathUtils.smoothstep(height, shore - 3, shore + 2.7);
        const tint = random() * wet;
        const mesh = blocks[Math.floor(random() * blocks.length)];
        if (height > shore - 2.6 && (cx - u) ** 2 + (cz - v) ** 2 < 55 * 55) {
          place(mesh, cx, height, cz, yaw, w - .017, h - .018, relief, .19 + tone, tint);
          if (!compact && tint > .29 && (cx - u) ** 2 + (cz - v) ** 2 < 25 * 25) {
            const size = .82 + .45 * Math.cos(at * 16 + height * 5.1);
            const drift = Math.sin(at * 43.29) * w * .27;
            const joint = height + .26 * h * Math.sin(34.18 * tint);
            place(growth[row % 2], cx + sin * relief + cos * drift, joint,
              cz + cos * relief - sin * drift, yaw, size, size, size, .8);
          }
        }
        a += w;
      }
      y -= h;
      row += 1;
    }
  }

  return (u, v, compact = false) => {
    batches.forEach((batch) => { batch.count = 0; });
    for (const p of footings) {
      if (p.kind === 'deck') continue;
      const r = 77 + p.halfW + p.halfD;
      if ((p.x - u) ** 2 + (p.z - v) ** 2 > r * r) continue;
      const h = p.top - stoneBottom;
      if (p.kind === 'pile') {
        // 水面折射另行繪製水下幾何；補齊原本由陸上模型包住的樁頭。
        const high = root.userData.throughSurface ? -.003 : p.top;
        place(piles, p.x, (high + stoneBottom) / 2, p.z, p.yaw,
          1, high - stoneBottom, 1, .73 + .24 * Math.sin(p.seed), .36);
        if (!compact && (p.x - u) ** 2 + (p.z - v) ** 2 < 25 * 25) {
          const random = seeded(p.seed * 32487);
          for (let i = 0; i < 16; i += 1) {
            const yaw = random() * Math.PI * 2;
            const y = -1.5 - 7.18 * random();
            const size = .64 + .56 * random();
            place(growth[i % 2], p.x + .246 * Math.sin(yaw), y, p.z + .246 * Math.cos(yaw),
              yaw, size, size * 1.42, size, .73 + .51 * random());
          }
        }
      } else {
        if ((p.x - u) ** 2 + (p.z - v) ** 2 < 63 * 63) {
          for (const a of apron(p)) place(rubble, a.x, a.y, a.z, a.yaw, a.w, a.h, a.d, a.shade, .44);
        }
        place(backing, p.x, p.top - h / 2, p.z, p.yaw, p.halfW * 2, h, p.halfD * 2, .7);
        for (let i = 0; i < 4; i += 1) wall(p, i, u, v, compact);
      }
    }
    for (const mesh of batches) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, attr.itemSize * mesh.count);
        attr.needsUpdate = true;
      }
      mesh.computeBoundingSphere();
    }
  };
}
