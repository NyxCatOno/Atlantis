import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { seeded } from './builder.js';
import { sandLevel, seabedTile } from './navigation.js';
import { runners, shootsPerTile } from './seagrass.js';
import quayStone from './quayStone.js';
import { sceneTexture } from './sceneTextures.js';
import { sediment, shingle, waterworn } from './seabedFinish.js';

function coastline(root, stone) {
  function solid(x, y, z, w, h, d) {
    const geometry = new THREE.BoxGeometry(w, h, d);
    // 運河長達五千公尺，石紋要按世界長度鋪排。
    const { normal, position, uv } = geometry.attributes;
    for (let i = 0; i < uv.count; i += 1) {
      const along = normal.getX(i) ? z + position.getZ(i) : x + position.getX(i);
      const across = normal.getY(i) ? z + position.getZ(i) : y + position.getY(i);
      uv.setXY(i, along * .23, across * .23);
    }
    const mesh = new THREE.Mesh(geometry, stone);
    mesh.position.set(x, y, z);
    root.add(mesh);
  }
  for (const r of [250, 350, 550, 750, 1050, 1350]) {
    const angle = Math.asin((r === 1350 ? 24 : 5.8) / r);
    const skirt = new THREE.CylinderGeometry(r - .1, r + .1, 15, 720, 1, true, angle, Math.PI * 2 - 2 * angle);
    const uv = skirt.attributes.uv;
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * r, uv.getY(i) * 2);
    const mesh = new THREE.Mesh(skirt, stone);
    mesh.position.y = -9.74;
    root.add(mesh);
  }
  for (const s of [-1, 1]) {
    solid(26.5 * s, -8.5, 3850, 3, 16, 5000);
    // 端塔底面在海平面下 10.1 公尺，補足石臺與起伏海床之間的缺口。
    solid(38.6 * s, -13.32, 6349.7, 27.14, 7.12, 28.14);
    for (const [a, b] of [[231, 250], [350, 550], [750, 1050]]) {
      solid(8 * s, -9, (a + b) * .5, 4, 14, b - a);
    }
  }
}

function meadow(steps, material, count) {
  const rnd = seeded(1223);
  const vertices = [];
  const colors = [];
  const veins = [];
  const indices = [];
  // 同一叢的短嫩葉由內向上抽生，較老的外葉攤開，葉尖有不同的回捲。
  for (let shoot = 0; shoot < 10; shoot += 1) {
    const a = rnd() * 6.28;
    const radius = Math.sqrt(rnd()) * .47;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    const height = .72 + .45 * rnd();
    for (let i = 0; i < 5; i += 1) {
      const age = (i + rnd()) / 5;
      const angle = a + i * 2.4 + rnd() * .79;
      const h = height * (.49 + .51 * Math.sin(age * 2.29) + .24 * rnd());
      const lean = .59 + age * 1.38 + .56 * rnd();
      const breadth = .009 + rnd() * .012;
      const twist = (rnd() - .5) * 3.24;
      const tone = new THREE.Color(0x72994b).lerp(new THREE.Color(0xa49850), age ** 2);
      for (let j = 0; j <= steps; j += 1) {
        const s = j / steps;
        const u = s * (1.3 - .3 * s);
        const w = breadth * (1 - u ** 6 * (.59 + age * .26));
        const r = .019 + h * (.46 + age * .09) * (1 - Math.cos(lean * u)) / lean;
        const y = h * Math.sin(lean * u) / Math.max(1, lean * .75);
        const theta = angle + u * twist + .29 * Math.sin(5 * u + a);
        const bow = .14 * u * u + .057 * u * Math.sin(6 * u + angle);
        for (const sign of [-1, 1]) {
          vertices.push(x + bow + r * Math.sin(angle) + sign * w * Math.cos(theta),
            y - .146 + sign * w * .39 * Math.sin(theta), z + r * Math.cos(angle) - sign * w * Math.sin(theta));
          colors.push(...tone.clone().multiplyScalar(.18 + u * .89).toArray());
          veins.push(sign, u, age);
        }
        const n = vertices.length / 3 - 1;
        if (j > 0) indices.push(n, n - 1, n - 2, n - 2, n - 1, n - 3);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('blade', new THREE.Float32BufferAttribute(veins, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.setAttribute('bankSlope', new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2));
  const mesh = new THREE.InstancedMesh(geo, material, count);
  mesh.receiveShadow = true;
  return mesh;
}

// 砂礫堆內每顆石子沿原方向隨機散開。若碰到較早落下的石子，移到它外緣。
function settle(cluster, index, a, radius, size) {
  const x = Math.cos(a);
  const z = Math.sin(a);
  let r = radius;
  let i = 0;
  while (i < index) {
    const other = cluster[i];
    const gap = .89 * (size + other.size);
    const across = other.x * z - other.z * x;
    const along = other.x * x + other.z * z;
    if ((along - r) ** 2 + across ** 2 < gap ** 2) {
      r = along + Math.sqrt(gap ** 2 - across ** 2) + .001;
      i = 0;
    } else i += 1;
  }
  const pebble = cluster[index];
  pebble.x = r * x;
  pebble.size = size;
  pebble.z = r * z;
  return pebble;
}

export default function seabed(root, time) {
  const stone = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, color: 0x807862 });
  const sand = new THREE.MeshStandardMaterial({
    color: 0xd4c6b0, vertexColors: true, roughness: .96, normalScale: new THREE.Vector2(.25, .25),
  });
  const seagrass = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true });
  const deposits = sediment(sand);
  seagrass.onBeforeCompile = (shader) => {
    shader.uniforms.tides = time;
    shader.uniforms.epiphytes = { value: sand.map };
    const vary = 'varying vec3 vein;\n';
    shader.vertexShader = vary + 'uniform float tides; attribute vec3 blade; attribute vec2 bankSlope;\n'
      + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vein = blade;
      vein.z = clamp(blade.z + .17*fract(instanceMatrix[3].x*7.43) - .085,0.,1.);
      vec2 offset = (instanceMatrix * vec4(position.x,0.,position.z,0.)).xz;
      transformed.y += dot(offset,bankSlope)*(1.-smoothstep(.16,.77,blade.y));
      float tide = tides*1.31 + instanceMatrix[3].x*.76 + instanceMatrix[3].z*.41 + blade.y*2.7;
      vec2 current = vec2(.119*sin(tide) + .035*cos(tide*1.78 + blade.z*4.),
        .065*cos(tide*.71 + position.x));
      transformed.xz += blade.y*blade.y*current*mat2(normalize(instanceMatrix[0].xz),normalize(instanceMatrix[2].xz));
    `);
    shader.fragmentShader = vary + 'uniform sampler2D epiphytes;\n'
      + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float width = abs(vein.x);
      float rib = 1. - smoothstep(.017,.132,width);
      float age = smoothstep(.7,1.12,vein.y + vein.z*.24);
      float fine = 1.-smoothstep(.19,.83,fwidth(vein.x));
      float filaments = sin(vein.x*21. + vein.y*3.) + .5*cos(vein.x*46.);
      vec2 skin = vec2(.042*vein.x+1.78*vein.z,vein.y*1.82+vein.z);
      float scars = texture2D(epiphytes,skin).g;
      float wear = (1.-smoothstep(.18,.32,scars))*age;
      float edge = smoothstep(.88,.99,width);
      diffuseColor.rgb *= .79+.64*scars + fine*(.23*rib + .073*filaments + .31*edge - .31*width*width - .39*wear);
      diffuseColor.rgb *= mix(vec3(1.),vec3(1.67,.69,.42),age*.69 + .26*wear);
      diffuseColor.rgb *= mix(vec3(1.43,1.17,.93),vec3(1.),smoothstep(.18,.45,vein.y));
    `).replace('#include <opaque_fragment>', `
      outgoingLight = .75*outgoingLight + .25*diffuseColor.rgb*irradiance;
      #include <opaque_fragment>
    `);
  };
  const span = 136;
  // 每 16 公尺正好 34 格，橫越區塊邊界時舊三角面的砂面高度保持一致。
  const divisions = 289;
  const lattice = new THREE.PlaneGeometry(span, span, divisions, divisions).rotateX(-Math.PI * .5);
  const bottom = new THREE.Mesh(lattice, sand);
  bottom.receiveShadow = true;
  const noise = new ImprovedNoise();
  const { position, uv } = lattice.attributes;
  // 礫石高度沿實際三角面插值，避免解析砂紋起伏比幾何細時讓小石懸空。
  function bedHeight(x, z) {
    const u = (x - bottom.position.x + span * .5) * divisions / span;
    const v = (z - bottom.position.z + span * .5) * divisions / span;
    const dx = u - Math.floor(u);
    const dz = v - Math.floor(v);
    const a = Math.floor(v) * (divisions + 1) + Math.floor(u);
    const b = a + divisions + 1;
    if (dx + dz < 1) {
      return position.getY(a) * (1 - dx - dz) + position.getY(a + 1) * dx + position.getY(b) * dz;
    }
    return position.getY(b + 1) * (dx + dz - 1) + position.getY(a + 1) * (1 - dz) + position.getY(b) * (1 - dx);
  }
  const shade = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
  lattice.setAttribute('color', shade);
  // 船每跨一格，只需重算新露出的 34 列。依位移方向搬移舊值，不另配第二張海床。
  // 直接切到遠方視點時，兩個區域沒有交集，仍從同一套世界座標完整放樣。
  let oldX = Infinity;
  let oldZ = Infinity;
  function refreshSand(u, v) {
    const stride = divisions + 1;
    const steps = 16 * divisions / span;
    const dx = (u - oldX) * steps;
    const dz = (v - oldZ) * steps;
    const delta = dz * stride + dx;
    const start = delta < 0 ? position.count - 1 : 0;
    const step = delta < 0 ? -1 : 1;
    for (let i = start; i >= 0 && i < position.count; i += step) {
      const column = i % stride;
      const row = (i - column) / stride;
      if (column + dx >= 0 && column + dx < stride && row + dz >= 0 && row + dz < stride) {
        position.setY(i, position.getY(i + delta));
        shade.copyAt(i, shade, i + delta);
        uv.copyAt(i, uv, i + delta);
      } else {
        const x = (column + u * steps - divisions * .5) * span / divisions;
        const z = (row + v * steps - divisions * .5) * span / divisions;
        position.setY(i, sandLevel(x, z));
        uv.setXY(i, x, z);
        const f = .89 + .37 * noise.noise(x * .29, z * .29, 8);
        shade.setXYZ(i, f, f, f * .94);
      }
    }
    oldX = u;
    oldZ = v;
  }
  function maps(mat, name, scale) {
    for (const [channel, file] of [['map', 'diff'], ['normalMap', 'nor_gl']]) {
      const texture = sceneTexture(`./textures/${name}_${file}.jpg`);
      if (channel === 'map') texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 4;
      texture.repeat.setScalar(scale);
      mat[channel] = texture;
    }
  }
  maps(sand, 'sand_01', .254);
  maps(stone, 'rock_wall_03', 1.57);
  const looseStone = waterworn(stone);
  const blocks = new THREE.InstancedMesh(shingle(3, noise), looseStone, 700);
  // 兩組葉片共用同一種子。近處的葉尖圓滑彎曲，遠處只保留輪廓。
  // 遠處只保留四段葉曲線，抵銷石邊新增的草叢。近葉保留十七段。
  const plants = meadow(4, seagrass, 49 * 11 + 25 * shootsPerTile);
  const shoots = meadow(17, seagrass, 9 * 11);
  const pebbles = new THREE.InstancedMesh(shingle(1, noise), looseStone, 9 * 176);
  const cluster = Array.from({ length: 11 }, () => ({ x: 0, size: 0, z: 0 }));
  blocks.receiveShadow = true;
  pebbles.receiveShadow = true;
  root.add(bottom, blocks, plants, shoots, pebbles);
  coastline(root, stone);
  const foundations = quayStone(root, maps, time);
  let stamp = '';
  let atSurface;
  return ({ x, z }, compact = false, diving = false) => {
    const u = Math.round(x / 16);
    const v = Math.round(z / 16);
    const key = u + '/' + v + '/' + compact + '/' + diving;
    const above = Boolean(root.userData.throughSurface);
    if (stamp !== key || above !== atSurface) {
      foundations(16 * u, 16 * v, compact);
      atSurface = above;
    }
    if (stamp === key) return;
    stamp = key;
    deposits.begin(16 * u, 16 * v);
    if (oldX !== u || oldZ !== v) {
      refreshSand(u, v);
      bottom.position.set(16 * u, 0, 16 * v);
      position.needsUpdate = true;
      uv.needsUpdate = true;
      shade.needsUpdate = true;
      lattice.computeVertexNormals();
      lattice.computeBoundingSphere();
    }
    const obj = new THREE.Object3D();
    const tone = new THREE.Color();
    plants.count = 0;
    shoots.count = 0;
    blocks.count = 0;
    pebbles.count = 0;
    for (let i = u - 3; i <= u + 3; i += 1) {
      for (let j = v - 3; j <= v + 3; j += 1) {
        // 最低檔水面只折射 22 公尺內的光線。保留折射角、植株擺動和鏡頭跨格的餘量。
        // 入水立即恢復細葉、礫石和完整的海床範圍。
        const close = !compact && Math.abs(i - u) <= 1 && Math.abs(j - v) <= 1;
        const meadowBatch = close ? shoots : plants;
        const bed = seabedTile(i, j);
        // 較大的礫石周圍截留沉砂。每格最多兩小叢，用同一組葉片實例，
        // 由原石的寬度與方位決定株位，遠近切換時不會重新抽樣。
        const fringe = [];
        for (const rock of bed) {
          if (rock.grass || rock.w < .45 || rock.shade < .7 || rock.shade > 1.13) continue;
          const angle = rock.yaw + .72;
          const size = Math.min(.98, .44 + rock.w * .62);
          const reach = rock.w + .28 * size;
          fringe.push({
            x: rock.x + reach * Math.cos(angle),
            z: rock.z + reach * Math.sin(angle),
            w: size, h: size * (.69 + .48 * rock.shade), d: .82 * size,
            yaw: angle, grass: true, shade: 1.5 - .54 * rock.shade,
          });
          if (fringe.length === 2) break;
        }
        // Reuse the existing low-detail blade batch for trailing colonies.
        if (diving && Math.abs(i - u) <= 2 && Math.abs(j - v) <= 2) {
          fringe.push(...runners(i, j, bed));
        }
        for (const p of bed.concat(fringe)) {
          if (compact && (p.x - 16 * u) ** 2 + (p.z - 16 * v) ** 2 > 54 ** 2) continue;
          const batch = p.grass ? (p.hue == null ? meadowBatch : plants) : blocks;
          if (batch.count >= batch.instanceMatrix.count) continue;
          const floor = bedHeight(p.x, p.z);
          const y = p.grass ? floor : Math.min(p.y, floor - p.w * .18);
          obj.position.set(p.x, y, p.z);
          obj.scale.set(p.w, p.h, p.d);
          obj.rotation.y = p.yaw;
          obj.updateMatrix();
          if (p.grass) {
            const dx = sandLevel(p.x + .5, p.z) - sandLevel(p.x - .5, p.z);
            const dz = sandLevel(p.x, p.z + .5) - sandLevel(p.x, p.z - .5);
            batch.geometry.attributes.bankSlope.setXY(batch.count, dx / p.h, dz / p.h);
            deposits.imprint(p.x, p.z, p.w * .83, p.d * .83, p.yaw, 89);
          } else {
            deposits.imprint(p.x, p.z, p.w * 1.73, p.d * 1.73, p.yaw, 232);
          }
          tone.setScalar(p.shade);
          if (p.grass) {
            const gold = p.hue ?? (.5 + .5 * Math.sin(p.x * .67 + p.z * .41));
            const value = .41 + .84 * p.shade;
            tone.setRGB(value * (.62 + 1.17 * gold), value * (1.2 - .28 * gold), value * (1.43 - .9 * gold));
          }
          batch.setColorAt(batch.count, tone);
          batch.setMatrixAt(batch.count, obj.matrix);
          batch.count += 1;
        }
        // 碎石只在近處九格生成。散落半徑與色澤按砂礫堆固定，切換格子後仍在原處。
        if (!close) continue;
        const scatter = seeded(Math.imul(i + 8192, 5717) ^ Math.imul(j + 307, 731393));
        for (let k = 0; k < 16; k += 1) {
          const cx = 16 * i + 16 * scatter() - 8;
          const cz = 16 * j + 16 * scatter() - 8;
          const light = .76 + scatter() * 1.04;
          for (let n = 0; n < cluster.length; n += 1) {
            const a = scatter() * 6.28;
            const r = .07 + scatter() ** 2 * 1.84;
            const size = .035 + .119 * scatter() ** 2;
            const offset = settle(cluster, n, a, r, size);
            const px = cx + offset.x;
            const pz = cz + offset.z;
            obj.position.set(px, bedHeight(px, pz) - size * .1, pz);
            obj.scale.set(size, size * (.33 + .47 * scatter()), size * (.59 + .39 * scatter()));
            obj.rotation.y = a * 3;
            deposits.imprint(px, pz, size * 1.51 + .047, obj.scale.z * 1.51 + .047, obj.rotation.y, 188);
            obj.updateMatrix();
            const value = light * (.61 + scatter() * 1.24);
            const rust = Math.sin(a * 11);
            pebbles.setColorAt(pebbles.count, tone.setRGB(value * (1 + .34 * rust), value * .94,
              value * (.85 - .19 * rust)));
            pebbles.setMatrixAt(pebbles.count, obj.matrix);
            pebbles.count += 1;
          }
        }
      }
    }
    plants.geometry.attributes.bankSlope.needsUpdate = true;
    shoots.geometry.attributes.bankSlope.needsUpdate = true;
    for (const batch of [blocks, plants, shoots, pebbles]) {
      batch.instanceMatrix.needsUpdate = true;
      if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
      batch.computeBoundingSphere();
    }
  };
}
