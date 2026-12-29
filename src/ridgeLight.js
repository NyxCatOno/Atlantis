import * as THREE from 'three';

// 沿原始地形的角度與半徑存高度，每個網格只記一個半精度數字。
// 省去重畫整片遠山的陰影貼圖，三角形的網格間距也不會被放大。
export function elevation(geometry) {
  const { thetaSegments: width, phiSegments, innerRadius, outerRadius } = geometry.parameters;
  const height = phiSegments + 1;
  const values = new Uint16Array(width * height);
  const position = geometry.attributes.position;
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      values[j * width + i] = THREE.DataUtils.toHalfFloat(position.getY(j * (width + 1) + i));
    }
  }
  const map = new THREE.DataTexture(values, width, height, THREE.RedFormat, THREE.HalfFloatType);
  map.wrapS = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const limits = new THREE.Vector4(innerRadius, outerRadius, .5 / width, .5 / height);
  return { ridgeMap: { value: map }, ridgeLimits: { value: limits } };
}

export const ridgeLight = `
  uniform sampler2D ridgeMap;
  uniform vec4 ridgeLimits;
  float elevationAt(vec2 p) {
    float r = length(p);
    vec2 uv = vec2(atan(-p.y,p.x)*.15915494 + ridgeLimits.z,
      (r-ridgeLimits.x)/(ridgeLimits.y-ridgeLimits.x)*(1.-2.*ridgeLimits.w)+ridgeLimits.w);
    return textureLod(ridgeMap,uv,0.).r*(1.-smoothstep(ridgeLimits.y-25.,ridgeLimits.y,r));
  }
  // 近處採樣密、遠處採樣疏。背向光源的山坳只接受天光。
  float ridgeShade(vec3 site, vec3 sun) {
    float gain = 1.-smoothstep(.77,.93,sun.y);
    if (gain <= .001) return 0.;
    vec3 ray = sun/max(.12,length(sun.xz));
    float ridge = 0.;
    float stepLength = 94.;
    for (int k=0;k<8;k++) {
      vec3 q = site + ray*stepLength;
      float above = elevationAt(q.xz)-q.y;
      ridge = max(ridge,smoothstep(6.-stepLength*.021,33.+stepLength*.058,above));
      stepLength *= 1.62;
    }
    return gain*ridge;
  }
`;
