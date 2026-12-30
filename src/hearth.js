import { paneOffset, windowFragment, windowVertex } from './windowAperture.js';
import { spill } from './windowLight.js';
import processionLight, { onAxis } from './processionLight.js';
import * as THREE from 'three';
import { seeded } from './builder.js';
import { fireVisibility, shadowStarts } from './fireShadows.js';

// 保留原有材質的水光、日照和室內漫射。只在鄰近石面上疊加距離及法線衰減的火光。
function extend(material, name, edit) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '/' + name;
  material.onBeforeCompile = function compile(shader, renderer) {
    before.call(this, shader, renderer);
    edit(shader);
  };
}

export function illumination(scene, b, uniforms, lamps, rooms) {
  const axis = processionLight(lamps);
  const sources = Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 0, 0));
  const nearby = { value: 0 };
  const stoneCount = { value: 0 };
  const stoneSources = sources.slice();
  const starts = new Int32Array(16);
  const stoneStarts = new Int32Array(16);
  scene.userData.indexFireShadows = (lights) => {
    shadowStarts(sources, nearby.value, lights, starts);
    shadowStarts(stoneSources, stoneCount.value, lights, stoneStarts);
  };
  scene.userData.harborFire = { harborSources: { value: sources }, harborCount: nearby };
  const basin = b.mats.pool?.userData.springFire;
  if (basin) Object.assign(basin, scene.userData.harborFire);
  const street = new Set();
  scene.children.forEach((mesh) => {
    if (mesh.name === '外城里坊' || mesh.name === '外城露臺') street.add(mesh.material);
  });
  for (const mat of street) {
    extend(mat, 'evening-street', (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = 'uniform float afterDark, asleep; uniform float flameTime;\n' + shader.fragmentShader
        .replace('vec2 seed = vBlock.xy;', 'vec3 fireWindows = vec3(0.); vec2 seed = vBlock.xy;')
        .replace('float grain = texture2D(chipped,metric', `
          if (afterDark>.01) {
            float house = fract(dot(seed,vec2(33.23,19.65))+dot(floor(plane),vec2(.374,.751)));
            float lamp = smoothstep(.51+.38*asleep,.74+.25*asleep,house) * (1.-door) * afterDark;
            float warm = .93+.07*sin(flameTime*4.3+house*45.);
            float distanceToLamp = length(vViewPosition);
            float mist = 1.-.74*smoothstep(505.,3270.,distanceToLamp);
            // 窗洞逐漸小於像素時，按單面牆的平均亮窗比例收斂。相鄰街廓
            // 保留各自的作息，不讓快速移動的取樣把遠宅窗火切成亮暗噪點。
            float farWindow = smoothstep(830.,2180.,distanceToLamp);
            float dwelling = fract(dot(seed,vec2(71.17,47.35)));
            float awake = smoothstep(.22+.54*asleep,.77+.22*asleep,dwelling);
            float average = afterDark*awake*mix(.105,.036,asleep)*step(.5,vBlock.w);
            float radiance = mix(lamp*warm*(pane*.74+.042*lintel),average,farWindow);
            fireWindows = vec3(1.,.39,.101)*radiance*mist;
          }
          float grain = texture2D(chipped,metric`)
        .replace('#include <opaque_fragment>', 'outgoingLight += fireWindows;\n#include <opaque_fragment>');
    });
  }
  const warm = (mat) => {
    extend(mat, 'near-hearth', (shader) => {
      Object.assign(shader.uniforms, axis.uniforms, rooms.uniforms, uniforms);
      const stone = shader.fragmentShader.includes('vStone');
      shader.uniforms.coals = { value: stone ? stoneSources : sources };
      shader.uniforms.coalCount = stone ? stoneCount : nearby;
      shader.uniforms.coalSlots = { value: stone ? stoneStarts : starts };
      shader.fragmentShader = fireVisibility + axis.shader + spill + 'uniform vec4 coals[16]; uniform ivec4 coalSlots[4]; uniform int coalCount; uniform float afterDark;\n'
        + shader.fragmentShader.replace('#include <opaque_fragment>', `
          if (afterDark>.001) {
            vec3 faceN = inverseTransformDirection(normal,viewMatrix);
            vec3 world = cameraPosition - vViewPosition * mat3(viewMatrix);
            vec3 reflected = reflect(normalize(world-cameraPosition),faceN);
            outgoingLight += avenueCast(world,faceN,reflected,roughnessFactor,metalnessFactor,diffuseColor.rgb);
            if (roomCount>0 && length(vViewPosition)<34.) {
              outgoingLight += throughWindows(world,faceN,diffuseColor.rgb);
            }
            if (coalCount>0 && length(vViewPosition)<116.) {
              for(int i=0;i<16;i++) {
                if(i>=coalCount) break;
                outgoingLight += fireCast(world,coals[i].xyz-world,faceN,reflected,roughnessFactor,
                  metalnessFactor,diffuseColor.rgb,abs(coals[i].w),coalSlots[i/4][i%4]);
              }
            }
          }
          #include <opaque_fragment>`);
    });
  };
  scene.userData.lightPedestrian = warm;
  scene.userData.lightVessel = warm;
  const surfaces = new Set(Object.values(b.mats));
  for (const batch of b.batches) {
    if (batch.material.userData.openings) surfaces.add(batch.material);
  }
  for (const mat of surfaces) {
    if (mat.isMeshStandardMaterial && mat.map) warm(mat);
  }
  return (localLamps, eye, time, level) => {
    nearby.value = 0;
    stoneCount.value = 0;
    if (level < .001) return;
    axis.update(time, level);
    rooms.update(eye, level, uniforms.asleep.value, time);
    const samples = [];
    for (const p of localLamps) {
      if (onAxis(p)) continue;
      const d = eye.distanceToSquared(p);
      if (d < 96 * 96) samples.push({ d, p });
    }
    samples.sort((a, c) => a.d - c.d);
    const horizon = samples.length > 16 ? samples[16].d : 96 ** 2;
    nearby.value = Math.min(16, samples.length);
    for (let i = 0; i < nearby.value; i += 1) {
      const { p, d } = samples[i];
      const phase = time * 9.42 + p.x * 73.14 + p.z * 19.77;
      const pulse = .91 + .077 * Math.sin(phase) + .057 * Math.sin(phase * 1.724);
      const fade = 1 - THREE.MathUtils.smoothstep(d, horizon * .61, horizon);
      // 殿燈在石材著色器獨立分列。以負號表示只需額外照亮在燈下移動的角色。
      const power = p.strength * pulse * fade * level;
      sources[i].set(p.x, p.y + .39 * p.size, p.z, p.row ? -power : power);
      // 石材不再逐像素略過殿燈。沿用原有十六盞名額與排序，不遞補較遠的火光。
      if (sources[i].w >= 0) {
        stoneSources[stoneCount.value] = sources[i];
        stoneCount.value += 1;
      }
    }
  };
}

// 每個透光窗格都跟隨實際屋面矩陣和窗框大小，開著半扇木窗的屋子只從縫間透光。
export function windows(root, b, uniforms, rooms) {
  const rng = seeded(332661);
  const shapes = [];
  const casements = [];
  const matrix = new THREE.Matrix4();
  const local = new THREE.Matrix4();
  const pane = new THREE.Matrix4();
  for (const mesh of b.batches) {
    const { openings } = mesh.material.userData;
    if (!openings || mesh.geometry.type !== 'BoxGeometry') continue;
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, matrix);
      const occupied = rng() < .67;
      if (!occupied) continue;
      for (let face = 0; face < 4; face += 1) {
        local.makeRotationY(face * Math.PI * .5);
        for (const bay of openings) {
          if (bay.door || rng() > .68) continue;
          const x = bay.x + bay.w * .062;
          const y = bay.y + bay.h * .516 - .5;
          const shift = face % 2 ? matrix.elements[0] ** 2 + matrix.elements[2] ** 2
            : matrix.elements[8] ** 2 + matrix.elements[10] ** 2;
          pane.makeScale(bay.w * .73, bay.h * .82, 1);
          pane.setPosition(x, y, .5 + paneOffset / Math.sqrt(shift));
          pane.premultiply(local).premultiply(matrix);
          rooms.add(pane);
          shapes.push(...pane.elements);
          const pixel = 1 / (bay.w * 768);
          casements.push(pixel, 1 / (bay.h * 384), bay.shutter || 0, bay.mullion ? pixel * 4 : 0);
        }
      }
    }
  }
  // 王島的宅邸有立體門楣、窗櫺與凹龕，直接採用建造窗洞時的世界矩陣。
  for (const aperture of b.palacePanes ?? []) {
    if (rng() > .49) continue;
    rooms.add(aperture);
    shapes.push(...aperture.elements);
    casements.push(0, 0, 0, 0);
  }
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: windowVertex,
    fragmentShader: windowFragment,
  });
  const plane = new THREE.PlaneGeometry();
  plane.setAttribute('casement', new THREE.InstancedBufferAttribute(new Float32Array(casements), 4));
  const lit = new THREE.InstancedMesh(plane, mat, shapes.length / 16);
  lit.name = '窗後油燈';
  lit.instanceMatrix.array.set(shapes);
  root.add(lit);
  return lit;
}
