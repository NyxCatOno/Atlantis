import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { onAxis } from './processionLight.js';
import { lampCenter } from './fireShadows.js';

// 位置、朝向和熄燈時間都取自實際窗格。火盆已有軸線或殿堂照明時只補遠處光暈。
export function emitters(windows, lamps) {
  const count = windows.count + lamps.length;
  const points = new Float32Array(3 * count);
  const apertures = new Float32Array(4 * count);
  const data = windows.instanceMatrix.array;
  for (let i = 0; i < windows.count; i += 1) {
    const m = 16 * i;
    const scale = Math.hypot(data[m + 8], data[m + 10]);
    points.set(data.subarray(m + 12, m + 15), 3 * i);
    apertures[4 * i] = data[m + 8] / scale;
    apertures[4 * i + 1] = data[m + 10] / scale;
  }
  lamps.forEach((lamp, i) => {
    const index = windows.count + i;
    lampCenter(lamp).toArray(points, 3 * index);
    apertures[4 * index + 2] = lamp.strength;
    apertures[4 * index + 3] = Number(!lamp.row && !onAxis(lamp));
  });
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0,
  ], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = count;
  geometry.setAttribute('emitter', new THREE.InstancedBufferAttribute(points, 3));
  geometry.setAttribute('source', new THREE.InstancedBufferAttribute(apertures, 4));
  // 光暈只讀這兩個專用副本。原有窗格矩陣與火盆資料仍留給夜景更新。
  function uploaded() {
    this.array = null;
  }
  geometry.attributes.emitter.onUpload(uploaded);
  geometry.attributes.source.onUpload(uploaded);
  return geometry;
}

const common = `
  uniform vec2 resolution;
  varying vec3 origin, outward;
  varying vec3 lamp;
  varying float reach;
  varying vec4 footprint;
`;

// 以不透明場景的深度重建真正受光的點。亮度加在 HDR 緩衝區內，與近景同時曝光。
const vertexShader = common + `
  uniform float afterDark, asleep, flameTime;
  attribute vec3 emitter;
  attribute vec4 source;
  void main() {
    vec4 center = viewMatrix*vec4(emitter,1.);
    float depth = -center.z;
    bool oil = source.z>0.;
    float start = oil ? mix(143.,52.,source.w) : 24.;
    float distanceEye = length(center.xyz);
    float fade = smoothstep(start,start*1.55,distanceEye)*(1.-smoothstep(1950.,5200.,distanceEye));
    float seed = fract(dot(emitter,vec3(.8723,.385,.129)));
    float level = oil ? afterDark : smoothstep(seed*.55,seed*.55+.45,afterDark)
      *(1.-smoothstep(seed*.92,seed*.92+.18,asleep))*(seed<.38 ? 1. : .67);
    gl_Position = vec4(2.,2.,2.,1.);
    float radius = oil ? clamp(3.4*sqrt(source.z),5.,13.) : 5.2;
    if (depth+radius<=0. || level*fade<.0005) return;
    origin = center.xyz;
    outward = mat3(viewMatrix)*vec3(source.x,0.,source.y);
    lamp = vec3(fade*level*(.94+.06*sin(flameTime*6.+seed*31.)),source.zw);
    reach = radius*radius;
    // 取包住光球的立方體在各軸投影的最外端。相機移近或變焦時仍能畫完整個衰減區。
    vec2 edge = center.xy+position.xy*radius;
    vec2 z = max(vec2(.001),depth-sign(position.xy*edge)*radius);
    vec2 scale = vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
    vec2 ndc = scale*edge/z-projectionMatrix[2].xy;
    gl_Position = vec4(clamp(ndc,-1.,1.),0.,1.);

    // 遠景的燈焰和窗洞比像素小。按投影面積分配亮度，窗背面不透光。
    float pixelScale = .5*resolution.y*scale.y/max(depth,1.);
    float facing = max(0.,-dot(outward,center.xyz)/max(distanceEye,1.));
    float flux = oil ? .43*source.z : .82*facing;
    float width2 = .42 + .27*pixelScale*pixelScale;
    float unresolved = 1.-smoothstep(.48,1.6,pixelScale);
    vec2 pixel = .5*resolution*(1.+scale*center.xy/max(depth,1.)-projectionMatrix[2].xy);
    footprint = vec4(pixel,.5/width2,flux*unresolved*pixelScale*pixelScale/width2);
  }
`;

const fragmentShader = common + `
  uniform sampler2D depthField;
  uniform mat4 projectionInv;
  void main() {
    vec2 uv = gl_FragCoord.xy/resolution;
    float depth = texture2D(depthField,uv).x;
    vec4 eye = projectionInv*vec4(uv*2.-1.,depth*2.-1.,1.);
    vec3 delta = eye.xyz/eye.w-origin;
    float d2 = dot(delta,delta);
    bool oil = lamp.y>0.;
    if (d2>=reach) discard;
    float amount;
    if (oil) {
      float d = lamp.y/(1.65+d2);
      amount = d*(.021+.214*lamp.z)+(.012+.036*lamp.z)*exp(-d2*.105);
    } else {
      float front = smoothstep(-.24,.36,dot(delta,outward));
      amount = (.14+.86*front)*(.32/(3.5+d2)+.21*exp(-d2*.94));
    }
    // 只在光源附近可見的表面合成，前景屋牆及屋頂會遮住更遠的燈。
    if (footprint.w > .0) {
      vec2 offset = gl_FragCoord.xy-footprint.xy;
      float visible = 1.-smoothstep(.38,oil ? 2.1 : 1.25,delta.z);
      amount += visible*footprint.w*exp(-dot(offset,offset)*footprint.z);
    }
    float fade = 1.-smoothstep(reach*.09,reach,d2);
    gl_FragColor = vec4(vec3(1.,.391,.102)*amount*lamp.x*fade,1.);
  }
`;

export default class Afterglow extends Pass {
  constructor(scene, camera, ao) {
    super();
    this.needsSwap = false;
    this.main = scene;
    this.camera = camera;
    this.ao = ao;
    this.field = new THREE.Scene();
  }

  render(renderer, writeBuffer, readBuffer) {
    const data = this.main.userData.cityGlow;
    if (!data || data.uniforms.afterDark.value < .001 || this.camera.position.y < 0) return;
    if (!this.material) {
      this.material = new THREE.ShaderMaterial({
        uniforms: {
          ...data.uniforms,
          resolution: { value: new THREE.Vector2() },
          projectionInv: { value: this.camera.projectionMatrixInverse },
          depthField: { value: null },
        },
        vertexShader, fragmentShader, depthWrite: false, depthTest: false,
        transparent: true, blending: THREE.AdditiveBlending,
      });
      const lights = new THREE.Mesh(emitters(data.windows, data.lamps), this.material);
      // 頂點是單位方形，世界座標由每盞燈的實例屬性給定。
      lights.frustumCulled = false;
      this.field.add(lights);
    }
    const { uniforms } = this.material;
    uniforms.depthField.value = this.ao.beautyRenderTarget.depthTexture;
    uniforms.resolution.value.set(readBuffer.width, readBuffer.height);
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    try {
      renderer.setRenderTarget(readBuffer);
      renderer.render(this.field, this.camera);
    } finally {
      renderer.autoClear = clear;
    }
  }
}
