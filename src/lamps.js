import * as THREE from 'three';
import { seeded } from './builder.js';
import { cupDepths } from './votiveLights.js';

// 殿內雙列銅盞。燈芯與燈焰是獨立曲面，以每盞的實際位置給出不一致的顫動。
export default function lamps(b) {
  const rnd = seeded(343875);
  const wick = new THREE.MeshBasicMaterial({ color: new THREE.Color(17, 8.4, 1.5) });
  const mantle = new THREE.MeshBasicMaterial({ color: new THREE.Color(9.4, 2.5, .28) });
  const time = { value: 0 };
  for (const mat of [wick, mantle]) {
    mat.transparent = true;
    mat.depthWrite = false;
    mat.blending = THREE.AdditiveBlending;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.burn = time;
      shader.vertexShader = 'varying float tip; uniform float burn;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', `#include <begin_vertex>
          float u = burn*10.8 + dot(instanceMatrix[3].xz, vec2(16.71,21.55));
          tip = transformed.y;
          float h = tip * tip;
          float flame = .77*sin(u)+.38*sin(1.73*u)+.34*sin(.48*u);
          transformed.x += h * .87 * flame;
          transformed.z += h * .72*sin(.73*u);
          transformed.y += h*.22*flame;`,
      );
      shader.fragmentShader = 'varying float tip;\n' + shader.fragmentShader.replace(
        '#include <opaque_fragment>', `
        float t = smoothstep(.0,.27,tip)*(1.-smoothstep(.26,.93,tip));
        float heat = .08 + .92*t;
        diffuseColor.a *= (.26+t*.68)*(1.-smoothstep(.48,.98,tip));
        outgoingLight *= mix(vec3(.53,.11,.027),vec3(1.,.91,.66),heat);
        #include <opaque_fragment>`,
      );
    };
  }
  b.scene.userData.lampTime = time;
  const oil = new THREE.MeshStandardMaterial({ color: 0x492000, roughness: .13, metalness: .27 });
  const profile = [[0, 0], [.58, .035], [.8, .15], [.75, .29], [.45, .47], [.18, .67], [0, .98]];
  const fire = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 12);
  const pos = fire.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const t = pos.getY(i);
    pos.setX(i, pos.getX(i) + t * t * .74 - Math.sin(t * Math.PI * 2) * .09);
  }
  [-5.53, 5.53].forEach((x) => {
    cupDepths.forEach((z) => {
      b.cyl(oil, x, 52.909, z, .647, .626, .12, 32);
      for (let i = 0; i < 7; i += 1) {
        const arc = (i * 2 * Math.PI) / 7;
        const px = x + .466 * Math.sin(arc);
        const pz = z + .466 * Math.cos(arc);
        const scale = .8 + rnd() * .45;
        b.cyl('bronze', px, 52.98, pz, .066, .088, .04, 12);
        b.cyl('shadow', px, 53.016, pz, .015, .023, .066, 7);
        b.add(mantle, fire, px, 53.028, pz, arc, 0, 0, .046, .248 * scale, .046);
        b.add(wick, fire, px, 53.034, pz, arc, 0, 0, .048, .109 * scale, .048);
      }
    });
  });
}

export const lamplight = `
if (inHall>.001) {
  vec3 localPoint = vec3(abs(vStone.x),vStone.y,vStone.z);
  vec3 lightTint = vec3(1.,.396,.097);
  vec3 mirrorDir = reflect(-normalize(toEye),inverseTransformDirection(normal,viewMatrix));
  mirrorDir.x *= sign(vStone.x);
  float nearest = vStone.z>-6.5 ? -1. : vStone.z>-18.075 ? -12. : vStone.z>-36.775 ? -24.15 : -49.4;
  vec3 ray = vec3(5.53,53.18,nearest)-localPoint;
  float fall = 1. / (1.+dot(ray,ray));
  vec3 localNormal = f*vec3(sign(vStone.x),1.,1.);
  float nl = max(0.,dot(normalize(ray),localNormal));
  float cycle = tidalClock*6. + nearest*5.55 + sign(vStone.x);
  float flux = 1. + sin(cycle)*.058 + .037*sin(cycle*1.66);
  vec2 oilVisibility = vStone.x>0. ? cupReach.zw : cupReach.xy;
  float access = (nearest == -49.4 || nearest == -12.) ? oilVisibility.x : oilVisibility.y;
  int cup = nearest == -1. ? 0 : nearest == -12. ? 1 : nearest == -24.15 ? 2 : 3;
  int firstCup = vStone.x==0. ? 0 : templeStart(int(vStone.x>0.),cup);
  access = flameReachFrom(vec3(5.53*sign(vStone.x),53.286,nearest),vStone,f,access,firstCup);
  vec3 radiance = lightTint*inHall*fall*flux*(.17+.83*access);
  reflectedLight.indirectDiffuse += radiance*diffuseColor.rgb*(.18+2.3*nl);
  float gloss = max(0.,dot(mirrorDir,normalize(ray)));
  reflectedLight.indirectSpecular += radiance*pow(gloss,25.)*4.5;
}
`;
