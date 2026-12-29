import * as THREE from 'three';

// 同一個可循環的三維場供火流與炭塊取樣。三軸內插由 GPU 完成。
export function fireField() {
  const size = 32;
  const data = new Uint8Array(size ** 3 * 4);
  let state = 39379;
  for (let i = 0; i < data.length; i += 1) {
    state = Math.imul(state, 1664525) + 1013904223;
    data[i] = state >>> 24;
  }
  const field = new THREE.Data3DTexture(data, size, size, size);
  field.format = THREE.RGBAFormat;
  field.wrapS = THREE.RepeatWrapping;
  field.wrapT = THREE.RepeatWrapping;
  field.wrapR = THREE.RepeatWrapping;
  field.minFilter = THREE.LinearFilter;
  field.magFilter = THREE.LinearFilter;
  field.needsUpdate = true;
  return field;
}

// 近處的炭床另有薄灰底，蓋住鼎口原本的實色圓面。碳化的木片沿纖維開裂，
// 邊角保留粉白灰燼，入夜只有裂紋和受風的斷面逐步轉紅。
function charcoal() {
  const points = [];
  const fibers = [];
  const v = new THREE.Vector3();
  const transform = new THREE.Matrix4();
  const spin = new THREE.Euler();
  const faces = new THREE.DodecahedronGeometry(1);
  const p = faces.getAttribute('position');
  for (let i = 0; i < 55; i += 1) {
    const a = i * 2.39996;
    const r = .355 * Math.sqrt(i / 54);
    const x = r * Math.cos(a);
    const z = r * Math.sin(a);
    const small = 1 - .29 * THREE.MathUtils.smoothstep(r, .26, .35);
    transform.makeRotationFromEuler(spin.set(.45 * Math.sin(31 * i), a + .84 * Math.cos(i),
      .48 * Math.cos(9 * i)));
    transform.scale(v.set(.111 + .037 * Math.cos(i), .054, .059 + .015 * Math.sin(13 * i))
      .multiplyScalar(small));
    transform.setPosition(x, .083 - r * .166 + .018 * Math.cos(i * 31), z);
    for (let j = 0; j < p.count; j += 1) {
      v.fromBufferAttribute(p, j);
      fibers.push(v.x, v.y, v.z, .5 + .46 * Math.sin(i * 3.71));
      // 斷面崩角；共用同一位置的頂點需保持密合。
      v.multiplyScalar(1 + .157 * Math.cos(7.1 * v.x + 9.42 * v.y - 3.5 * v.z + i));
      v.applyMatrix4(transform);
      points.push(v.x, v.y, v.z);
    }
  }
  faces.dispose();
  const ash = new THREE.CircleGeometry(.434, 36).rotateX(-Math.PI / 2).toNonIndexed();
  const disc = ash.getAttribute('position');
  for (let i = 0; i < disc.count; i += 1) {
    v.fromBufferAttribute(disc, i);
    points.push(v.x, .004, v.z);
    fibers.push(v.x, 0, v.z, -1);
  }
  ash.dispose();
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  result.setAttribute('fiber', new THREE.Float32BufferAttribute(fibers, 4));
  result.computeVertexNormals();
  return result;
}

function charredWood(uniforms) {
  const material = new THREE.MeshStandardMaterial({ roughness: .98 });
  material.onBeforeCompile = (shader) => {
    const vary = 'varying vec3 ember; varying vec4 grain; varying float phase, lit, ashUp;\n';
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = vary + 'attribute vec4 fiber; uniform float afterDark;\n'
      + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec3 base=instanceMatrix[3].xyz;
        phase=dot(base.xz,vec2(73.14,19.77));
        float seed=fract(phase*.19317);
        lit=smoothstep(.0,.38,afterDark-seed*.29);
        ember=position+seed;
        grain=fiber;
        ashUp=normal.y;
      `);
    shader.fragmentShader = vary + 'uniform float flameTime; uniform highp sampler3D flowField;\n'
      + shader.fragmentShader.replace('#include <color_fragment>', `
        vec4 surface=texture(flowField,ember*.68);
        vec4 chips=texture(flowField,ember*4.2);
        vec3 grainUV=grain.xyz*vec3(.062,.24,.21)+grain.w+chips.xxx*.013;
        vec3 streak=texture(flowField,grainUV).rgb;
        float wood=step(0.,grain.w);
        float grainLine=abs(streak.g-.51+.042*(surface.x-.5));
        float crack=1.-smoothstep(.01,.064,grainLine);
        float crevice=1.-smoothstep(.02,.086,abs(surface.r-.51+.18*(chips.r-.5)));
        float powder=smoothstep(.46,.95,surface.y+.25*streak.r+.34*chips.g-.12)
          *(.31+.69*max(ashUp,0.));
        float charTone=.014+.025*streak.r+.018*chips.b;
        vec3 charAsh=mix(charTone*vec3(.83,.74,.69),vec3(.27,.255,.223),powder*powder);
        diffuseColor.rgb=charAsh*(1.-.56*crack-.29*crevice)*mix(.25,.91,wood);
        float heat=surface.b+.23*chips.x+.12*sin(flameTime*3.+phase+surface.g*7.);
        float burn=smoothstep(.37,.95,heat);
        float coal=pow(burn,2.)*(1.-.84*powder);
        float hot=(.19+.81*burn)*max(crack*.89,crevice)*(.33+.67*streak.b);
        totalEmissiveRadiance=lit*(coal*vec3(1.37,.099,.014)
          + hot*vec3(2.82,.49,.041)+vec3(.094,.017,.002))*mix(.31,1.,wood);
        #include <color_fragment>
      `);
  };
  return material;
}

// 日光下也保留熄滅的炭塊。移動超過半公尺再壓縮實例，靜止時僅火色隨時間變化。
export function nearFixtures(root, geometry, material, objects, name, reach) {
  const batch = new THREE.InstancedMesh(geometry, material, objects.length);
  batch.name = name;
  batch.count = 0;
  batch.receiveShadow = true;
  batch.frustumCulled = false;
  batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(batch);
  const last = new THREE.Vector3(Infinity, 0, 0);
  return (eye) => {
    if (eye.distanceToSquared(last) < .25) return;
    last.copy(eye);
    batch.count = 0;
    for (const { lamp, matrix } of objects) {
      if (eye.distanceToSquared(lamp) >= reach ** 2) continue;
      batch.setMatrixAt(batch.count, matrix);
      batch.count += 1;
    }
    batch.visible = batch.count > 0;
    if (batch.visible) {
      batch.instanceMatrix.clearUpdateRanges();
      batch.instanceMatrix.addUpdateRange(0, batch.count * 16);
      batch.instanceMatrix.needsUpdate = true;
    }
  };
}

export function coalBed(root, lamps, uniforms) {
  const beds = [];
  for (const lamp of lamps) {
    const { x, y, z, holder, size } = lamp;
    if (!holder && (lamp.row || size <= .7)) continue;
    // 小銅盞開口半徑只有盞高的六成。殿堂吊燈和市集的細油芯不使用炭塊。
    const scale = holder ? .655 * holder : size;
    const state = Math.sin(x * 23.4 + z * 7.7);
    const matrix = new THREE.Matrix4().makeRotationY(3.14 * state)
      .scale(new THREE.Vector3(scale, scale, scale)).setPosition(x, y, z);
    beds.push({ lamp, matrix });
  }
  return nearFixtures(root, charcoal(), charredWood(uniforms), beds, '火盆餘燼', 31);
}
