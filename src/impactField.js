import * as THREE from 'three';
import { breakwater } from './breakwater.js';
import { dropPhysics, sprayFlight, swellPhase, waveSurface } from './surf.js';
import waterDetail from './waterDetail.js';

// One vertex per physical particle, using exactly the launches that produce
// visible spray. The camera is also the camera used to displace the ocean.
const vertexShader = `
  uniform float time;
  uniform vec4 field;
  attribute vec3 origin;
  attribute vec4 launch;
  varying vec4 contact;
  varying vec2 current;
  ${swellPhase}
  ${waveSurface}
  ${sprayFlight}
  ${dropPhysics}
  void main() {
    gl_Position = vec4(2.,2.,2.,1.);
    gl_PointSize = 1.;
    vec2 eyeGap = abs(origin.xz-field.xy);
    if (origin.y<.5 && max(eyeGap.x,eyeGap.y)>7.5) return;
    float elapsed, energy;
    vec2 point, velocity;
    if (!dropContact(point,elapsed,energy,velocity)) return;
    if (elapsed<.0 || elapsed>=.5 || energy<=.0) return;
    // The decaying horizontal impulse shifts the disturbance until the
    // surrounding water has taken up the drop's horizontal momentum.
    vec2 drift = velocity*.046*(1.-exp(-elapsed*6.));
    vec2 uv = (point-field.xy+drift)*field.z+.5;
    float radius = .062+.36*elapsed;
    gl_PointSize = ceil(2.*radius*field.z*field.w)+2.;
    gl_Position = vec4(uv*2.-1.,.0,1.);
    contact = vec4(uv*field.w,elapsed,energy);
    current = velocity;
  }
`;

const fragmentShader = `
  uniform vec4 field;
  varying vec4 contact;
  varying vec2 current;

  // Linear deep-water capillary-gravity waves. In SI units the second
  // term of omega² is surface tension divided by density, times k³.
  float packetSlope(float r, float age, float k, float width) {
    float capillary = .000073*k*k;
    float omega = sqrt(k*(9.81+capillary));
    float groupSpeed = (9.81+3.*capillary)/(2.*omega);
    float offset = (r-groupSpeed*age-.008)/width;
    float envelope = exp(-offset*offset-2.*.000001*k*k*age);
    return envelope*sin(k*r-omega*age);
  }
  void main() {
    vec2 delta = (gl_FragCoord.xy-contact.xy)/(field.z*field.w);
    float t = contact.z;
    float r = length(delta);
    if (r>.059+.34*t) discard;
    vec2 axis = delta/max(.0001,r);
    float e = clamp(contact.w,.0,1.);
    float moving = dot(axis,current)/(1.+length(current));
    float wake = max(.0,1.+.82*moving);
    float fade = (1.-smoothstep(.34,.5,t))*(1.-smoothstep(.045+.32*t,.059+.34*t,r));
    float scale = e*fade*wake;
    float width = .011+.051*t;
    float waves = packetSlope(r,t,132.,width)+.55*packetSlope(r,t,244.,width*.88);
    // Separate the initial cavity from its rebound. A tiny quantity of
    // entrained air survives longer than the frothy rim of the impact.
    float pit = r/(.009+.012*e);
    float cavity = exp(-pit*pit);
    float dent = -pit*cavity*cos(55.*t)*exp(-16.*t);
    float ripple = waves*exp(-3.8*t)*smoothstep(.0,.022,t);
    vec2 slope = axis*scale*(.39*dent+.138*ripple);
    float bubbles = scale*cavity*exp(-7.*t);
    float rim = scale*exp(-abs(pit-1.)*3.8-28.*t);
    gl_FragColor = vec4(slope,rim,bubbles);
  }
`;

// Keep a texel-locked, eight metre square around the observer. No feedback
// from a previous frame is needed when seeking, pausing or taking a still.
export default function impactField(spray, uniforms) {
  const field = new THREE.Vector4();
  const active = { value: false };
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false,
  });
  target.texture.name = 'Spray contacts';
  Object.assign(uniforms, {
    dropField: { value: target.texture }, field: { value: field }, fieldActive: active,
  });
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader,
    defines: { AIRBORNE_CONTACTS: 1, IMPACT_POINTS: 1 },
    uniforms: { time: uniforms.time, field: uniforms.field, ...spray?.userData.encounters.uniforms },
    depthTest: false, depthWrite: false, transparent: true,
    // Accumulate signed gradients. Opposing wave fronts can cancel even
    // though air entrainment from both impacts continues to accumulate.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });
  const banks = spray?.children.map((bank) => {
    const { origin, launch } = bank.children[1].geometry.attributes;
    const geometry = new THREE.BufferGeometry();
    const anchors = new THREE.BufferAttribute(origin.array, 3);
    geometry.setAttribute('position', anchors);
    geometry.setAttribute('origin', anchors);
    geometry.setAttribute('launch', new THREE.BufferAttribute(launch.array, 4));
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return { bank, points };
  });
  let previous = '';
  const clear = new THREE.Color();
  return (renderer, camera, quality = waterDetail(camera) ?? 0) => {
    active.value = false;
    const { x, y, z } = camera.position;
    if (quality < 50) {
      // Release the half-float attachment when the user reduces GPU load.
      if (target.width > 1) {
        target.setSize(1, 1);
        banks?.forEach(({ points }) => points.geometry.dispose());
      }
      previous = '';
      return;
    }
    if (!spray?.visible || y <= .31 || y >= 9
      || Math.abs(Math.abs(x) - breakwater.centerX) > breakwater.radius + 7
      || z < breakwater.fromZ - 4 || z > breakwater.headZ + breakwater.radius + 7) return;
    const near = banks.find(({ bank }) => bank.visible);
    if (!near) return;
    const size = Math.round(quality * 1024 / 100);
    const key = [x, y, z, size, uniforms.time.value].join('/');
    active.value = true;
    if (key === previous) return;
    const saved = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    const pending = renderer.shadowMap.needsUpdate;
    renderer.getClearColor(clear);
    try {
      previous = '';
      target.setSize(size, size);
      field.set(Math.round(x * 8) / 8, Math.round(z * 8) / 8, 1 / 8, size);
      renderer.shadowMap.needsUpdate = false;
      renderer.setRenderTarget(target);
      renderer.setClearColor(0, 0);
      if (!renderer.autoClear || !renderer.autoClearColor) renderer.clear(true, false, false);
      near.points.geometry.setDrawRange(0, near.bank.children[1].geometry.instanceCount);
      renderer.render(near.points, camera);
      previous = key;
    } catch (error) {
      active.value = false;
      throw error;
    } finally {
      renderer.setRenderTarget(saved);
      renderer.setClearColor(clear, alpha);
      renderer.shadowMap.needsUpdate = pending;
    }
  };
}
