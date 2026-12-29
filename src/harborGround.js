import * as THREE from 'three';

// 只展開外港寬 410 公尺的街區。記下各宅院與樹園的實際朝向，遠景依螢幕尺寸
// 過濾。圖層分別表示屋腳遮蔽、樹下覆土、道路及街區密度，不佔用額外的材質取樣器。
const start = 1350;
const end = 1760;
const tau = 2 * Math.PI;
const width = 4096;
const height = 256;
const pitch = (end - start) / height;
const { smoothstep } = THREE.MathUtils;

// 由既有商路的距離與聚落密度決定碎石路面和荒地的範圍。寬闊地物每四格求值，
// 插值時首尾共享一個節點，避免沿南側運河出現筆直的斷口。
function tradeRoads(data, landUse) {
  const stride = 4;
  const cols = width / stride + 1;
  let before;
  for (let j = 0; j <= height; j += stride) {
    const r = start + (j + .5) * pitch;
    const row = new Float32Array(2 * cols);
    for (let i = 0; i < cols - 1; i += 1) {
      const a = (i * stride + .5) * tau / width;
      const { street, density } = landUse(r * Math.sin(a), r * Math.cos(a));
      row[2 * i] = Math.min(1, street / 38);
      row[2 * i + 1] = density;
    }
    row.set(row.subarray(0, 2), row.length - 2);
    if (before) {
      for (let y = 0; y < stride; y += 1) {
        const v = y / stride;
        for (let i = 0; i < width; i += 1) {
          const left = 2 * Math.floor(i / stride);
          const u = (i % stride) / stride;
          const k = 4 * ((j + y - stride) * width + i);
          for (let channel = 0; channel < 2; channel += 1) {
            const p = left + channel;
            const a = before[p] + u * (before[p + 2] - before[p]);
            const b = row[p] + u * (row[p + 2] - row[p]);
            data[k + 2 + channel] = 255 * (a + (b - a) * v);
          }
        }
      }
    }
    before = row;
  }
}

export function harborGround(material, landUse) {
  const data = new Uint8Array(4 * width * height);
  tradeRoads(data, landUse);
  const plan = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  plan.name = 'Outer harbor lots';
  plan.wrapS = THREE.RepeatWrapping;
  plan.minFilter = THREE.LinearMipmapLinearFilter;
  plan.magFilter = THREE.LinearFilter;
  plan.generateMipmaps = true;
  plan.needsUpdate = true;
  material.userData.harbor = plan;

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
  #endif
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
    float scatter = smoothstep(.22,.75,roots*.94+wear*.35 + .17*shoal);
    vec3 earth = mix(vec3(.53,.36,.235),vec3(.88,.77,.59),loam);
    vec3 grass = mix(vec3(.41,.37,.25),vec3(.35,.47,.202),loam)*(.74+.44*wear);
    float unpaved = max(yard,grassland*.98) * (.64+.36*apron) * (1.-trade);
    vec3 groundTint = mix(earth,grass,clamp(unpaved+scatter*.29,0.,1.));
    groundTint = mix(groundTint,vec3(.99,.92,.81),trade*.78);
    groundTint *= 1.-lane*.12;
    groundTint *= 1.-cracks*(.084+yard*.31);
    groundTint *= .896+.23*smoothstep(.12,.5,wear);
    diffuseColor.rgb *= mix(vec3(1.),groundTint,traffic*(.62+.38*max(yard,apron)));
    diffuseColor.rgb *= 1.-lot.r*(.35+.18*traffic);
    #ifdef STREET_PAVING
      // Preserve the route, disturbed verge and planted parcels for foot-level wear.
      harborBed = traffic * vec4(trade, lane, yard, lot.r);
    #endif
  }
`;
