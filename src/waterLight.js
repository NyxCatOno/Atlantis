import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { shafts } from './caustics.js';

// 由水下的一點沿折射後的日光追到海面，先查橋、柱與堤岸，再查航船。
// 共用本幀陰影，船開走後海中的遮光位置會跟著移動。
export const waterLight = `
#include <packing>
uniform sampler2D stoneDepth;
uniform highp sampler2DShadow solarAtlas;
uniform mat4 movingSun, sunSpace;
uniform vec3 sunBlend;
uniform vec4 sunPitch;
uniform float shadowReady;
float oceanAccess(vec2 point) {
  vec4 at = vec4(point.x,.028,point.y,1.);
  vec3 pos = (sunSpace*at).xyz;
  vec2 edge = abs(pos.xy-.5);
  float gate = shadowReady*(1.-smoothstep(.46,.50,max(edge.x,edge.y)));
  float d = unpackRGBAToDepth(texture2D(stoneDepth,pos.xy));
  float light = mix(1.,step(pos.z-.000007,d),gate);
  vec3 moving = (movingSun*at).xyz;
  float limit = max(abs(moving.z),max(abs(moving.x),abs(moving.y)));
  float blend = sunBlend.x*(1.-smoothstep(.65,.974,limit));
  if (blend>.001 && light>.001) {
    vec3 tile = moving*vec3(.1875,.5,.5) + vec3(.1875,.5,.5-sunPitch.z);
    light *= mix(1.,texture(solarAtlas,tile),blend);
  }
  return light;
}
`;

export const waterPath = `
  vec3 eye = observer[3].xyz;
  vec4 point = projector * vec4(vUv*2.-1.,texture2D(depths,vUv).r*2.-1.,1.);
  vec3 ray = mat3(observer)*point.xyz/point.w;
  float dist = length(ray);
  vec3 D = ray / max(.0001, dist);
  float depth = max(.025,-eye.y);
  float air = depth/max(.00001,D.y);
  float path = min(68.,min(dist,air));
`;

// 以半寬高積分散射，保持光束連續。保留光程給合成時判斷前後景，避開魚鰭、槳與桅索。
const volume = `
uniform sampler2D depths, currents;
uniform mat4 observer, projector;
uniform float seconds;
varying vec2 vUv;
${waterLight}
${shafts}
void main(){
  ${waterPath}
  vec3 skyRay = refractedSun();
  float light = 0.;
  float clear = 0.;
  float span = min(26.,path);
  vec2 source = eye.xz - eye.y * skyRay.xz / skyRay.y;
  vec2 sweep = (D.xz - D.y * skyRay.xz / skyRay.y) * span;
  vec3 rnd = fract(vec3(gl_FragCoord.xyx)*vec3(.1031,.1030,.0973));
  rnd += dot(rnd,rnd.yzx+33.33);
  float jitter = fract((rnd.x+rnd.y)*rnd.z);
  for(int i=0;i<RAYS;i++){
    float t = (float(i)+jitter)/float(RAYS);
    vec2 pos = source + sweep*t;
    float direct = oceanAccess(pos);
    float spread = textureLod(lightSheet,pos/16.+.5,2.25+t*1.31).r;
    float fine = textureLod(currents,pos*vec2(.041,.023) + .002*seconds,1.57).g;
    // Narrow caustic ridges focus the shafts. Sampling in the refracted
    // light plane keeps their axes fixed as the diver turns.
    float density = (.49 + 1.01*fine)*(.11 + 5.9*spread);
    density *= .69 + .85 * smoothstep(.083,.222,spread);
    float drop = exp(-max(.0,depth-span*t*D.y)*.046-span*t*.062);
    clear += direct;
    light += density*density*drop*direct;
  }
  gl_FragColor = vec4(vec2(light,clear)/float(RAYS),path,1.);
}
`;

export const integrate = `
  float light = 0.;
  float clear = 1.;
  float span = min(26.,path);
  vec2 pool = q.xz + below * skyRay.xz / skyRay.y;
  float penetration = 1.;
  if (lightPower>.001) {
    penetration = oceanAccess(pool);
    ivec2 size = textureSize(shaftField,0);
    vec2 pixel = vUv*vec2(size);
    vec3 sum = vec3(0.);
    for(int y=-1;y<=1;y++){
      for(int x=-1;x<=1;x++){
        ivec2 at = clamp(ivec2(pixel)+ivec2(x,y),ivec2(0),size-1);
        vec2 offset = pixel-(vec2(at)+.5);
        vec3 local = texelFetch(shaftField,at,0).xyz;
        float edge = (local.z-path)*2./(1.+.11*path);
        float weight = max(.0,1.-.34*dot(offset,offset))/(1.+edge*edge);
        sum += vec3(local.xy,1.)*weight;
      }
    }
    vec2 beam = sum.xy/max(.0001,sum.z);
    light = beam.x;
    clear = beam.y;
  }
  float forward = .16+.43*pow(facing,3.)+.82*pow(facing,18.);
  vec3 shafts = vec3(.133,.368,.467)*light*(1.-exp(-span*.091))*forward*lightPower;
  water *= 1.-.49*lightPower*(1.-clear);
  float focus = mix(1.,focusedLight(q),.19+.81*penetration);
  float caustics = mix(.86,1.97,exp(-below*.065))*scatter*focus;
  caustics *= 1.-.24*lightPower*(1.-penetration);
`;

export class WaterPass extends ShaderPass {
  constructor(fragmentShader, mobile) {
    const vertexShader = 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
    super({
      vertexShader, fragmentShader,
      uniforms: { tDiffuse: { value: null }, depths: { value: null } },
    });
    this.field = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, depthBuffer: false,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    });
    this.field.texture.name = 'Ἀκτῖνες';
    this.uniforms.shaftField = { value: this.field.texture };
    this.scatter = new FullScreenQuad(new THREE.ShaderMaterial({
      vertexShader, fragmentShader: volume, uniforms: this.uniforms,
      defines: { RAYS: mobile ? 10 : 18 }, depthWrite: false, depthTest: false,
    }));
  }

  render(renderer, output, input) {
    if (this.uniforms.lightPower.value > .001) {
      this.field.setSize(Math.ceil(input.width / 2), Math.ceil(input.height / 2));
      renderer.setRenderTarget(this.field);
      this.scatter.render(renderer);
    }
    super.render(renderer, output, input);
  }

  dispose() {
    this.field.dispose();
    this.scatter.material.dispose();
    this.scatter.dispose();
    super.dispose();
  }
}
