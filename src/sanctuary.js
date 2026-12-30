import * as THREE from 'three';
import { seeded } from './builder.js';

// 三個時段各拍一次內殿。反射光線與室內長方體相交後再投往探針，
// 在櫃前平移觀察時，亮門、樑柱和對面雕像會在金屬表面移動。
export const chamberLight = `
  #ifndef HIPPODROME_SAND
  if (inHall > .001 && vStone.y < 69. && vStone.z < 11.) {
    float inside = inHall * (1.-smoothstep(4.,11.,vStone.z));
    vec3 nRoom = inverseTransformDirection(normal,viewMatrix);
    vec3 viewRay = normalize(toEye);
    vec3 R = reflect(-viewRay,nRoom);
    float opening = smoothstep(.13,1.,dot(nRoom,normalize(vec3(.12,.33,1.))));
    vec3 shade = mix(vec3(.38,.49,.64),vec3(.87,.89,.95),opening);
    float lift = smoothstep(51.,66.,vStone.y)*.17;
    float corners = smoothstep(5.5,11.8,abs(vStone.x));
    float ground = 1.-smoothstep(51.,52.9,vStone.y);
    float shadeDepth = inside*(.13+.24*corners+.14*ground+.32*(1.-alcoveAccess));
    reflectedLight.indirectDiffuse *= 1.-shadeDepth;
    reflectedLight.indirectSpecular *= 1.-shadeDepth*.54;
    reflectedLight.indirectDiffuse *= mix(vec3(1.),shade+lift,inside*.65);
    #if !defined(STREET_PAVING)
    if (metalnessFactor > .32 && vaultActive > 0.) {
      vec3 bounds = mix(vec3(-11.,50.9,-53.),vec3(11.,68.3,12.),step(vec3(0.),R));
      vec3 travel = (bounds-vStone)/mix(R,vec3(.0001),lessThan(abs(R),vec3(.0001)));
      vec3 wall = vStone + R*clamp(min(min(travel.x,travel.y),travel.z),.2,67.);
      vec3 hit = wall - vec3(0.,56.4,-17.);
      float gloss = clamp(1.-roughnessFactor,0.,1.);
      vec3 room = textureLod(vault,hit,.74+4.2*roughnessFactor).rgb;
      vec3 tint = vec3(1.,.96,.92)*material.specularColor;
      float fresnel = pow(1.-max(.0,min(dot(nRoom,viewRay),1.)),4.);
      vec3 reflection = (tint+.23*fresnel)*min(room,vec3(4.8));
      float metal = inside * smoothstep(.32,.75,metalnessFactor);
      // 足下已有即時鏡射，避免把同一幅祭壇反光疊兩次。
      float floorPlate = smoothstep(.82,.97,nRoom.y)*(1.-smoothstep(.06,.11,abs(vStone.y-polishedY)));
      metal *= 1.-floorPlate*.96;
      reflectedLight.indirectSpecular *= 1.-metal*.38;
      reflectedLight.indirectSpecular += reflection*(.24+.61*gloss)*metal*(1.-shadeDepth*.53);
    }
    #endif
    // 門外天光偏冷，照亮兩側塑像的輪廓與柱槽。
    float direction = max(0.,dot(nRoom,normalize(vec3(-.3*sign(vStone.x),.48,1.))));
    float glancing = 1.-max(0.,dot(nRoom,viewRay));
    vec3 openLight = vec3(.33,.65,1.)*inside*(.53+.47*alcoveAccess)*(.42+.58*nightLight);
    reflectedLight.indirectDiffuse += diffuseColor.rgb*openLight*(.011+.042*direction);
    reflectedLight.indirectSpecular += openLight*glancing*glancing*direction*.093;
    // 斜射天光沿手臂、髮絲與馬鬃形成一條窄亮邊。
    vec3 rimLight = normalize(vec3(.79,.29,-.53));
    float edge = pow(1.-clamp(dot(nRoom,viewRay),0.,1.),2.);
    float lit = max(0., dot(nRoom,rimLight));
    reflectedLight.indirectSpecular += vec3(.82,.9,1.) * inside*(1.-.64*nightLight)
      * (.65*edge*lit+.13*pow(max(0., dot(R,rimLight)),31.)) * (.09+.91*metalnessFactor);
  }
  #endif
`;

export default function sanctuary(scene, renderer, cover, clock, mobile) {
  const maps = new Map();
  const uniforms = cover.uniforms;
  uniforms.vault = { value: null };
  uniforms.vaultActive = { value: 0 };
  const rnd = seeded(318);
  const dots = new THREE.BufferGeometry();
  const positions = [];
  for (let i = 0; i < 2100; i += 1) positions.push(rnd() * 16 - 8, 51 + rnd() * 15, rnd() * 55 - 42);
  dots.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const motes = new THREE.Points(dots, new THREE.ShaderMaterial({
    uniforms: { phase: clock }, transparent: true, depthWrite: false,
    vertexShader: `
      uniform float phase;
      varying float alpha;
      void main() {
        vec3 pt = position+.13*sin(position.yzx*2.3+vec3(.52,.34,.21)*phase);
        vec4 eye = modelViewMatrix * vec4(pt,1.);
        float amount = .16+.21*smoothstep(-12.,9.,pt.z);
        alpha = amount * (1.-smoothstep(3.,19.,length(eye.xyz))) * smoothstep(.2,1.,length(eye.xyz));
        gl_PointSize = clamp(7./-eye.z,1.2,5.);
        gl_Position = projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying float alpha;
      void main(){
        gl_FragColor=vec4(1.,.77,.46,alpha*(1.-smoothstep(.08,.49,length(gl_PointCoord-.5))));
      }`,
  }));
  motes.userData.dynamic = true;
  scene.add(motes);

  const lightKey = () => (uniforms.nightLight.value > .52 ? 2 : Math.round(uniforms.duskLayer.value));
  // 首次烘焙殿內環境圖需要完整地面，即使主鏡頭正對牆壁。
  scene.userData.hasHallMap = () => maps.has(lightKey());
  return (eye) => {
    const near = Math.abs(eye.x) < 28 && Math.abs(eye.z + 21) < 54 && Math.abs(eye.y - 56) < 20;
    motes.visible = near;
    if (!near) return false;
    const key = lightKey();
    if (maps.has(key)) {
      uniforms.vault.value = maps.get(key).texture;
      uniforms.vaultActive.value = 1;
      return false;
    }
    const target = new THREE.WebGLCubeRenderTarget(mobile ? 96 : 256, {
      type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipMapLinearFilter,
    });
    const probe = new THREE.CubeCamera(.12, 86, target);
    probe.position.set(0, 56.4, -17);
    const hidden = [];
    const old = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate = false;
    uniforms.vaultActive.value = 0;
    for (const mesh of scene.children) {
      if (!mesh.visible || mesh.isLight) continue;
      if (mesh.name === '主殿銅燈') continue;
      if (mesh.name === '夜間燈火') {
        for (const child of mesh.children) {
          if (child.visible && child.name === '窗後油燈') {
            hidden.push(child);
            child.visible = false;
          }
        }
        continue;
      }
      if (mesh.userData.dynamic || mesh.userData.suburb || !mesh.isInstancedMesh
        || mesh.boundingSphere.distanceToPoint(probe.position) > 81) {
        hidden.push(mesh);
        mesh.visible = false;
      }
    }
    try {
      probe.update(renderer, scene);
      maps.set(key, target);
      uniforms.vault.value = target.texture;
      uniforms.vaultActive.value = 1;
      return true;
    } finally {
      renderer.shadowMap.needsUpdate = old;
      hidden.forEach((mesh) => { mesh.visible = true; });
    }
  };
}
