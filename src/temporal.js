import * as THREE from 'three';

// 所有歷史取樣都用同一張前幀深度圖。clip.w 是前一視點的正軸向距離，
// 以公尺作相對誤差檢查，不可用接近 1 的非線性深度直接相減。
export const reprojection = `
uniform bool reuseFrame;
uniform mat4 previousClip;
uniform vec2 priorJitter;
uniform vec2 priorLens;
uniform highp sampler2D priorSurface;
bool oldSurface(vec3 point, vec2 uv, out vec2 at) {
  vec4 clip = previousClip * vec4(point,1.);
  if (clip.w <= .55 || clip.w > 170.) return false;
  at = clip.xy * (.5/clip.w) + .5 + priorJitter;
  vec2 margin = 2. / vec2(textureSize(priorSurface,0));
  if (any(lessThan(at,margin)) || any(greaterThan(at,1.-margin))) return false;
  if (any(greaterThan(abs(uv-at),vec2(.038)))) return false;
  float d = textureLod(priorSurface,at,0.).r;
  float priorZ = 1. / dot(priorLens,vec2(d*2.-1.,1.));
  return abs(priorZ-clip.w) < min(.13,.018*clip.w);
}
`;

// N8AO 在本幀的幾何遮蔽計算之後才覆寫累積貼圖。只讀上一幀的
// 低頻遮蔽，法線改向、遮擋邊緣或明暗突變都保留本幀的完整取樣。
function attachAO(ao, shared, rotation) {
  const mat = ao.effectShaderQuad?.material;
  const end = 'gl_FragColor = vec4(occ, 0.5 + 0.5 * normal);';
  // N8AO 切換取樣數會重建材質，卻沿用原始 uniforms。讓歷史資料只屬於本次材質。
  if (!mat || mat.fragmentShader.includes('uniform sampler2D priorAO;')
    || !mat.fragmentShader.includes(end)) return;
  mat.uniforms = {
    ...mat.uniforms,
    ...shared,
    priorAO: { value: ao.accumulationRenderTarget.texture },
    priorRotation: { value: rotation },
  };
  const filter = `
    vec2 prior;
    if (reuseFrame && oldSurface(worldPos,vUv,prior)) {
      vec4 aoHistory = textureLod(priorAO,prior,0.);
      // N8AO 的累積圖以 alpha 儲存混合權重，只有 G、B 保留法線。
      // 由朝鏡頭的半球還原 Z，接近掠射角時避免放大量化誤差。
      vec2 xy = aoHistory.gb*2.-1.;
      vec3 previousNormal = vec3(xy,sqrt(max(0.,1.-dot(xy,xy))));
      vec3 expectedNormal = priorRotation*normal;
      float aligned = min(previousNormal.z,expectedNormal.z) > .23
        ? dot(expectedNormal,previousNormal) : 0.;
      float weight = smoothstep(.93,.995,aligned)*(1.-smoothstep(.025,.095,abs(aoHistory.r-occ)));
      occ = mix(occ,aoHistory.r,.24*weight);
    }
  `;
  mat.fragmentShader = `${reprojection}
    uniform sampler2D priorAO;
    uniform mat3 priorRotation;
    ${mat.fragmentShader.replace(end,filter + end)}`;
  mat.needsUpdate = true;
}

// N8AO 的半解析度合成把遠平面初始化為全遮蔽。天空沒有接觸陰影，
// 透射率應為 1，只有實體表面的加權累積從 0 開始。
function preserveSky(material) {
  const source = material.fragmentShader;
  const sky = /vec4 texel;\s*if \(depth == 1\.0\) \{\s*texel = vec4\(0\.0, 0\.0, 0\.0, 1\.0\);/;
  if (!sky.test(source)) return;
  material.fragmentShader = source.replace(sky, `vec4 texel = vec4(0.0);
        if (depth == 1.0) {
            texel = vec4(1.0);`);
  material.needsUpdate = true;
}

export function frameHistory() {
  const viewProjection = new THREE.Matrix4();
  const lastView = new THREE.Matrix4();
  const previousEye = new THREE.Vector3();
  const previousAngle = new THREE.Quaternion();
  const previousLight = new THREE.Vector3();
  const rotation = new THREE.Matrix3();
  const local = new THREE.Matrix4();
  const uniforms = {
    reuseFrame: { value: false },
    previousClip: { value: new THREE.Matrix4() },
    priorLens: { value: new THREE.Vector2() },
    priorJitter: { value: new THREE.Vector2() },
    priorSurface: { value: null },
  };
  let valid = false;
  let fov;
  let aspect;
  let zoom;
  let population;
  let composite;
  let spare;

  function reset() {
    valid = false;
    uniforms.reuseFrame.value = false;
    uniforms.priorSurface.value = null;
    spare?.dispose();
    spare = undefined;
  }

  function begin(camera, ao, sun, moving, allowed) {
    const target = ao.beautyRenderTarget;
    camera.updateMatrixWorld();
    const use = valid && moving && allowed
      && fov === camera.fov && aspect === camera.aspect && zoom === camera.zoom
      && population === camera.userData.population
      && previousEye.distanceToSquared(camera.position) < 1.44
      && Math.abs(previousAngle.dot(camera.quaternion)) > .99965
      && previousLight.distanceToSquared(sun) < .0004;
    uniforms.reuseFrame.value = use;
    uniforms.priorSurface.value = null;
    if (use) {
      // Three 會在下次綁定目標時換上深度附件，不複製全螢幕，也不讀回 CPU。
      const prior = target.depthTexture;
      target.depthTexture = spare ?? new THREE.DepthTexture(target.width, target.height, prior.type);
      spare = prior;
      uniforms.priorSurface.value = prior;
      uniforms.previousClip.value.multiplyMatrices(viewProjection, camera.matrixWorld);
      rotation.setFromMatrix4(local.multiplyMatrices(lastView, camera.matrixWorld));
    }
    const material = ao.effectCompositerQuad?.material;
    if (material && composite !== material) {
      preserveSky(material);
      composite = material;
    }
    attachAO(ao, uniforms, rotation);
    valid = allowed;
    fov = camera.fov;
    aspect = camera.aspect;
    zoom = camera.zoom;
    population = camera.userData.population;
    previousEye.copy(camera.position);
    previousAngle.copy(camera.quaternion);
    previousLight.copy(sun);
    lastView.copy(camera.matrixWorldInverse);
    // 呼叫時尚未插入 TAA 抖動。抖動在完成當幀後以 UV 偏移獨立保存。
    viewProjection.multiplyMatrices(camera.projectionMatrix, lastView);
  }

  function finish(camera) {
    const projection = camera.projectionMatrix.elements;
    const inv = camera.projectionMatrixInverse.elements;
    uniforms.priorJitter.value.set(-.5 * projection[8], -.5 * projection[9]);
    uniforms.priorLens.value.set(inv[11], inv[15]);
  }
  return { uniforms, begin, finish, reset };
}

export const motionFilter = `
vec3 toOpponent(vec3 v) {
  return vec3(dot(v,vec3(.25,.5,.25)),(v.r-v.b)*.5,(v.g-.5*(v.r+v.b))*.5);
}
vec3 fromOpponent(vec3 v) {
  return vec3(v.x+v.y-v.z,v.x+v.z,v.x-v.y-v.z);
}
vec3 movingAverage(sampler2D frame, vec3 color, vec3 center, vec2 uv, vec2 at) {
  vec3 prev = textureLod(history,at,0.).rgb;
  float change = length(color-prev);
  if (change >= .13) return color;
  vec3 mean = vec3(0.);
  vec3 square = vec3(0.);
  ivec2 end = textureSize(frame,0)-1;
  for (int y=-1; y<=1; ++y) {
    for (int x=-1; x<=1; ++x) {
      ivec2 cell = clamp(ivec2(gl_FragCoord.xy)+ivec2(x,y),ivec2(0),end);
      vec3 v = toOpponent(texelFetch(frame,cell,0).rgb-center);
      mean += v;
      square += v*v;
    }
  }
  mean /= 9.;
  vec3 bound = sqrt(max(square/9.-mean*mean,vec3(0.)))*1.15 + .002;
  vec3 delta = toOpponent(prev-color);
  vec3 clipped = clamp(delta,min(mean-bound,vec3(0.)),max(mean+bound,vec3(0.)));
  float weight = .26*(1.-smoothstep(.025,.13,change))*(1.-smoothstep(.015,.038,length(uv-at)));
  return color + weight*fromOpponent(clipped);
}
`;
