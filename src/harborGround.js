import { releaseStaticPixels } from './textureBudget.js';
import * as THREE from 'three';
import landUse from './landUse.js';
import { harborGrid, tradeRoads } from './texturePixels.js';
import { takeTexture } from './textureBake.js';

const { start, width, height, pitch } = harborGrid;
const tau = 2 * Math.PI;
const { smoothstep } = THREE.MathUtils;

export function harborGround(material, sample) {
  const harbor = sample === landUse ? takeTexture('harbor') : undefined;
  const roads = sample === landUse ? takeTexture('roads') : undefined;
  const data = harbor ?? roads ?? tradeRoads(sample);
  const plan = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  plan.name = 'Outer harbor lots';
  plan.wrapS = THREE.RepeatWrapping;
  plan.minFilter = THREE.LinearMipmapLinearFilter;
  plan.magFilter = THREE.LinearFilter;
  plan.generateMipmaps = true;
  releaseStaticPixels(plan);
  plan.needsUpdate = true;
  material.userData.harbor = plan;
  if (harbor) return () => {};

  return (angle, radius, yaw, w, d, planted = false) => {
    const spacing = radius * tau / width;
    const extent = Math.hypot(w, d) * .5 + (planted ? 15 : 7);
    const u = angle * width / tau - .5;
    const v = (radius - start) / pitch - .5;
    const s = Math.sin(yaw - angle);
    const c = Math.cos(yaw - angle);
    const last = Math.min(height - 1, Math.floor(v + extent / pitch));
    for (let j = Math.max(0, Math.ceil(v - extent / pitch)); j <= last; j += 1) {
      const z = pitch * (j - v);
      for (let i = Math.ceil(u - extent / spacing); i <= u + extent / spacing; i += 1) {
        const x = spacing * (i - u);
        const a = Math.abs(c * x - s * z) - w / 2;
        const b = Math.abs(s * x + c * z) - d / 2;
        const gap = Math.hypot(Math.max(0, a), Math.max(0, b));
        const k = 4 * (j * width + (i + width) % width);
        if (planted) {
          const distance = Math.hypot(x / (.52 * w + 3), z / (.52 * d + 3));
          const roots = 1 - smoothstep(distance, .08, 1.68);
          data[k] = Math.max(data[k], 114 * roots);
          data[k + 1] = Math.max(data[k + 1], 255 * roots);
        } else {
          const occlusion = .57 * (1 - smoothstep(gap, -1.8, 2)) + .43 * (1 - smoothstep(gap, -.2, 7));
          data[k] = Math.max(data[k], 255 * occlusion);
        }
      }
    }
  };
}

export const harborFinish = `
  #ifdef STREET_PAVING
    vec4 harborBed = vec4(0.);
    if (substrate.z < -.5 && length(vStone.xz) > 1350.) {
      vec2 coast = vStone.xz;
      float r = length(coast);
      vec2 dir = coast/r;
      vec2 across = vec2(dir.y,-dir.x);
      // 以切線求導，跨越正南方的角度接縫時不會選到最低解析度。
      mat2 gradient = transpose(mat2(across/(6.2831853*r),dir/410.));
      vec2 atlas = vec2(atan(coast.x,coast.y)/6.2831853,(r-1350.)/410.);
      vec4 lot = textureGrad(stoneGrain,atlas,gradient*dFdx(coast),gradient*dFdy(coast));
      float block = texture2D(weather,coast*.0061).r;
      float shell = texture2D(weather,coast*.0683).g;
      float traffic = smoothstep(1361.,1440.,r) * smoothstep(60.,108.,abs(coast.x)+max(0.,-coast.y));
      vec2 drift = texture2D(weather,coast*.0143).rg-.14;
      vec2 wind = gradient*(drift*26.+vec2(shell-.13,dust-.13)*6.);
      float roots = textureGrad(stoneGrain,atlas+wind,gradient*dFdx(coast),gradient*dFdy(coast)).g;
      float wear = .08+.37*block+.65*shell+.45*dust;
      float yard = smoothstep(.025,.53,roots*(.43+wear));
      float cracks = (1.-smoothstep(.14,.93,value)) * (1.-smoothstep(25.,130.,range));
      float loam = smoothstep(.014,.56,.44*block+.4*dust+.26*shell);
      float apron = smoothstep(1384.,1600.,r);
      float path = lot.b*38. + (shell-.14)*5. + (dust-.14)*6.;
      float trade = 1.-smoothstep(4.,13.,path);
      float lane = 1.-smoothstep(1.5,4.6,abs(path-7.6));
      float empty = 1.-smoothstep(.1,.8,lot.a);
      float shoal = smoothstep(.06,.27,block*.55+dust*.33+shell*.12);
      float grassland = empty*(1.-smoothstep(9.,26.,30.-path))*(.38+.58*shoal);
      // In the unbuilt plots the two sets of desire lines connect the
      // radial lanes with the quay. Keep the commercial paving continuous.
      float commonPlot = empty * smoothstep(20.,36.,path) * (1.-smoothstep(.12,.57,lot.r));
      float sweep = 4.1*sin(.032*coast.x+.041*coast.y) + 2.1*cos(.071*coast.y);
      float meander = 16.*drift.x + 5.2*(dust-.15) + 3.1*(shell-.15);
      float radial = abs(sin(atlas.x*6.2831853*51.+.08*sweep+.04*meander))*r/51.;
      float crossPath = abs(mod(r+meander+sweep-1380.,57.)-28.5);
      float branch = mix(crossPath,radial,smoothstep(-2.,2.,crossPath-radial));
      float passage = 1.-smoothstep(1.1,5.8,branch);
      float meadow = commonPlot * smoothstep(3.,10.,branch) * (.46+.54*shoal);
      grassland = max(grassland*(1.-commonPlot*passage),meadow);
      float scatter = smoothstep(.22,.75,roots*.94+wear*.35 + .17*shoal);
      vec3 earth = mix(vec3(.53,.36,.235),vec3(.88,.77,.59),loam);
      vec3 grass = mix(vec3(.41,.37,.25),vec3(.35,.47,.202),loam)*(.74+.44*wear);
      float unpaved = max(yard,grassland*.98) * (.64+.36*apron) * (1.-trade);
      vec3 groundTint = mix(earth,grass,clamp(unpaved+scatter*.29,0.,1.));
      groundTint = mix(groundTint,grass*(.77+.26*shoal),meadow*.82);
      groundTint = mix(groundTint,vec3(.95,.82,.65),commonPlot*passage*.96);
      groundTint = mix(groundTint,vec3(.99,.92,.81),trade*.78);
      groundTint *= 1.-lane*.12;
      groundTint *= 1.-cracks*(.084+yard*.31);
      groundTint *= .896+.23*smoothstep(.12,.5,wear);
      // Litter extends past the crown. The irregular edge uses the same
      // stone and soil samples as the path, so it stays in place as we move.
      float canopy = smoothstep(.035,.78,.64*roots+.36*lot.g+drift.x*.51);
      float planting = canopy*(1.-trade)*(.56+.44*shoal);
      groundTint = mix(groundTint,grass*vec3(.73,.83,.65),planting*.85);
      float sheltered = smoothstep(.055,.63,lot.r+.31*drift.y+.12*(wear-.51));
      groundTint *= 1.-sheltered*vec3(.22,.19,.16)*(1.-trade*.79);
      groundTint *= 1.-commonPlot*(1.-passage)*(.07+.26*shoal);
      diffuseColor.rgb *= mix(vec3(1.),groundTint,traffic*(.62+.38*max(yard,apron)));
      diffuseColor.rgb *= 1.-lot.r*(.35+.18*traffic);
      #if NUM_DIR_LIGHTS > 0
        // 遠景陰影貼圖以外沿日照方向查詢建物和樹園的占地。
        // 兩層屋簷以街區平均高度近似，半影隨低角度的光線加寬。
        vec3 sun = inverseTransformDirection(directionalLights[0].direction,viewMatrix);
        vec2 reach = gradient*(sun.xz/max(.28,sun.y));
        vec2 dx = gradient*dFdx(coast);
        vec2 dy = gradient*dFdy(coast);
        float outside = smoothstep(182.,426.,range)*smoothstep(.06,.42,keyPower);
        if (outside>.001) {
          vec2 nearLot = textureGrad(stoneGrain,atlas+reach*4.3,dx,dy).rg;
          vec2 farLot = textureGrad(stoneGrain,atlas+reach*9.2,dx*1.62,dy*1.62).rg;
          float roof = max(smoothstep(.38,.89,nearLot.r),.88*smoothstep(.43,.9,farLot.r));
          float leaf = max(nearLot.g,farLot.g)*clamp(.22+.71*wear,.17,.61);
          float shade = outside*max(roof,leaf)*(1.-.69*lot.r);
          diffuseColor.rgb *= 1. - shade*vec3(.55,.49,.37);
        }
      #endif
      // Preserve the route, disturbed verge and planted parcels for foot-level wear.
      harborBed = traffic * vec4(trade, lane, yard, lot.r);
    }
  #endif
`;
