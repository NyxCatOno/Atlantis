import * as THREE from 'three';
import { characterProfile, lashBend, silhouette } from './identity.js';
import { billow } from './shipyard.js';
import { rigVertex } from './sailTrim.js';
import { dissolve } from './activity.js';
import crowdPose from './crowdPose.js';

// 同一組骨架、衣物和受風帆面寫入光源深度。影子隨著人物到場一起淡入。
export default function movingDepth() {
  const uniforms = {
    features: { value: new THREE.Vector4() },
    habitus: { value: new THREE.Vector4() },
    dress: { value: new THREE.Vector4() },
    drape: { value: new THREE.Vector2() },
    expression: { value: new THREE.Vector3() },
    articulation: { value: new THREE.Vector4() },
    diction: { value: new THREE.Vector4() },
    living: { value: new THREE.Vector4() },
    attendance: { value: 1 },
    applause: { value: 0 },
    hasCrowd: { value: false },
    crowdWeight: { value: 1 },
    clock: { value: 0 },
    hasBody: { value: false },
    hasSail: { value: false },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide, colorWrite: false,
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      uniform bool hasBody, hasSail;
      uniform vec3 expression;
      uniform vec4 features, habitus, dress, living, articulation, diction;
      uniform vec2 drape;
      uniform float clock;
      attribute float surface;
      attribute float owner;
      ${rigVertex}
      varying float arrival;
      #ifdef USE_INSTANCING
        uniform bool hasCrowd;
        uniform float applause, crowdWeight;
        attribute float turnout;
        attribute vec2 footstep;
      #endif
      void main() {
        #include <skinbase_vertex>
        #include <begin_vertex>
        arrival = 1.;
        #ifdef USE_INSTANCING
          if (hasCrowd) {
            arrival = turnout * crowdWeight;
            ${crowdPose}
          }
        #endif
        if (hasBody) {
          float tag = surface;
          ${silhouette}
          ${lashBend}
        }
        vec3 spareNormal = vec3(0.,0.,1.);
        float canvasDepth = setRig(transformed,spareNormal,owner);
        if (hasSail) {
          ${billow}
        }
        #include <skinning_vertex>
        #include <project_vertex>
      }
    `,
    fragmentShader: `
      varying float arrival;
      uniform float attendance;
      void main() {
        float coverage = arrival * attendance;
        ${dissolve.replaceAll('attendance', 'coverage')}
        gl_FragColor = vec4(1.);
      }
    `,
  });
  material.defaultAttributeValues.surface = [0];
  material.defaultAttributeValues.owner = [0];
  material.defaultAttributeValues.rigTie = [0, 0, 0, 0];
  material.defaultAttributeValues.footstep = [0, -1];
  material.defaultAttributeValues.turnout = [1];
  material.onBeforeRender = (renderer, scene, camera, geometry, mesh) => {
    const source = mesh.material;
    const body = characterProfile(source);
    const sail = source.userData.sailClock;
    const crowd = source.userData.crowdClock;
    uniforms.hasCrowd.value = Boolean(crowd);
    if (crowd) uniforms.applause.value = crowd.value;
    uniforms.hasBody.value = Boolean(body);
    uniforms.hasSail.value = Boolean(sail);
    // 車輪舊投影是實體輪軸的子物件。深度場沿用物件階層時也會遇到它。
    uniforms.attendance.value = source.isShadowMaterial ? 0 : source.opacity;
    if (sail) uniforms.clock.value = sail.value;
    if (body) {
      uniforms.features.value = body.profile;
      uniforms.habitus.value = body.body;
      uniforms.dress.value = body.shape;
      uniforms.drape.value = body.fold;
      uniforms.expression.value = body.expression;
      uniforms.articulation.value = body.articulation;
      uniforms.diction.value = body.diction;
      uniforms.living.value = body.traits;
    }
    material.uniformsNeedUpdate = true;
  };
  return material;
}
