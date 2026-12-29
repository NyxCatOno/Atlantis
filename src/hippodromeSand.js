import * as THREE from 'three';
import { seeded } from './builder.js';

const { smoothstep } = THREE.MathUtils;
const size = 512;
const wrap = size - 1;

// 四個通道分別是跨尺度的沙堆、石屑、蹄印和細砂。邊界環繞以免接縫切斷馬蹄或碎石。
export function trackGrain() {
  const random = seeded(4828);
  const pixels = new Uint8ClampedArray(size * size * 4);
  const wind = new Float32Array(size * size);
  for (let n = 4; n <= 128; n *= 2) {
    const field = Float32Array.from({ length: n * n }, () => random() - .5);
    const amplitude = 167 * (4 / n) ** .68;
    for (let j = 0; j < size; j += 1) {
      const y = n * j / size;
      const a = Math.floor(y) * n;
      const b = (a + n) % field.length;
      const v = smoothstep(y % 1, 0, 1);
      for (let i = 0; i < size; i += 1) {
        const x = n * i / size;
        const c = Math.floor(x);
        const d = (c + 1) % n;
        const u = smoothstep(x % 1, 0, 1);
        const top = field[a + c] + (field[a + d] - field[a + c]) * u;
        const lower = field[b + c] + (field[b + d] - field[b + c]) * u;
        wind[j * size + i] += (top + (lower - top) * v) * amplitude;
      }
    }
  }
  for (let i = 0; i < size * size; i += 1) {
    pixels[4 * i] = 128 + wind[i];
    pixels[4 * i + 1] = 106 + random() * 26;
    pixels[4 * i + 2] = 128;
    pixels[4 * i + 3] = 128 + 174 * (random() - .5) + 29 * (random() - .5);
  }

  function daub(channel, x, y, width, depth, angle, hoof) {
    const reach = Math.ceil(Math.max(width, depth) * 1.55);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const force = .44 + .56 * random();
    for (let i = -reach; i <= reach; i += 1) {
      for (let j = -reach; j <= reach; j += 1) {
        const px = (x + i) & wrap;
        const py = (y + j) & wrap;
        const idx = 4 * (px + size * py);
        const u = (i * dx + j * dy) / width;
        const v = (j * dx - i * dy) / depth;
        const radius = Math.sqrt(u * u + v * v) + .13 * (pixels[idx + 3] / 255 - .5);
        if (radius > 1.48) continue;
        let height;
        if (hoof) {
          const heel = smoothstep(u + .3 * Math.abs(v), -.81, -.5);
          const frog = 1 - smoothstep(Math.abs(v) - u * .31, .25, .5);
          const sole = (1 - smoothstep(radius, .54, 1.03)) * (1 - .46 * frog);
          const rim = 1 - smoothstep(Math.abs(radius - .84), .05, .28);
          const lip = 1 - smoothstep(Math.abs(radius - 1.162), .024, .32);
          height = heel * (62 * lip - 92 * rim - 63 * sole);
        } else {
          height = 156 * (1 - smoothstep(radius, .12, 1.02))
            - 57 * (1 - smoothstep(Math.abs(radius - 1.), .03, .39));
        }
        pixels[idx + channel] += height * force;
      }
    }
  }

  for (let i = 0; i < 1531; i += 1) {
    const r = .84 + 4.38 * random() ** 4;
    daub(1, Math.floor(size * random()), Math.floor(size * random()), r,
      r * (.46 + .62 * random()), random() * Math.PI, false);
  }
  // 4.4 公尺的地表裡容納兩匹馬的前後足，各步的落點和蹬地角度略有偏差。
  for (const horse of [-.489, .489]) {
    for (const side of [-1, 1]) {
      const stagger = random() * 1.17;
      for (let i = 0; i < 9; i += 1) {
        const along = stagger + .49 * i + .17 * random();
        const across = horse + .153 * side + .184 * (random() - .5);
        daub(2, Math.round(size * along / 4.4), Math.round(size * (.5 + across / 4.4)),
          9.46, 7.83, .34 * (random() - .5), true);
      }
    }
  }
  const tex = new THREE.DataTexture(new Uint8Array(pixels.buffer), size, size);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// 車輪的輪距與車架相同，近處才解析出壓痕。圓周座標依整數週期取樣，
// 在角度換向的接縫使用地面切向微分，避免紋理被強制切換至最低解析度。
const soil = `
  float radial = length(vStone.xz);
  vec2 azimuth = vStone.xz/radial;
  vec2 trackTangent = vec2(azimuth.y,-azimuth.x);
  float arc = atan(vStone.x,vStone.z)/6.28318530718;
  vec2 groundX = dFdx(vStone.xz);
  vec2 groundY = dFdy(vStone.xz);
  float scaleArc = 1./(6.28318530718*radial);
  vec2 lineX = vec2(dot(trackTangent,groundX)*scaleArc,dot(azimuth,groundX));
  vec2 lineY = vec2(dot(trackTangent,groundY)*scaleArc,dot(azimuth,groundY));
  float across = min(4.,abs(lineX.y)+abs(lineY.y));
  float fineSand = 1.-smoothstep(.018,.141,max(length(groundX),length(groundY)));
  vec2 uvBed = mat2(.819,.574,-.574,.819)*vStone.xz;
  float wide = texture2D(displacement,vStone.xz*.00273).r-.5;
  float pocket = texture2D(displacement,uvBed*.01272).r-.5;
  vec2 eddy = mat2(.925,-.38,.38,.925)*vStone.xz*.04155;
  float cloud = texture2D(displacement,eddy+vec2(.41*pocket,.73*wide)).r-.5;
  vec2 sweep = vec2(23.,.056);
  float streak = textureGrad(displacement,vec2(arc,radial+4.63*pocket+cloud)*sweep,
    lineX*sweep,lineY*sweep).r-.5;
  vec2 pull = vec2(81.,.156);
  float trace = textureGrad(displacement,vec2(arc,radial+1.58*cloud+.79*pocket)*pull,
    lineX*pull,lineY*pull).r-.5;
  float ridge = radial + 2.49*pocket+1.1*cloud;
  float verge = 1.-smoothstep(850.5,858.1,ridge) + smoothstep(931.,945.,ridge);
  float shoulder = smoothstep(25.,49.,abs(ridge-900.)+4.*streak);
  float through = step(0.,vStone.z)*(1.-smoothstep(4.,15.,abs(vStone.x)+6.*pocket+5.*cloud));
  // 十二組動線。車手在舊轍附近轉向，兩道鐵輪痕保持 1.574 公尺間距。
  float lane = radial < 860. ? 858. : radial < 864.5 ? 862. : radial < 870. ? 867. :
    radial < 877. ? 873. : radial > 925.5 ? 928. :
    881.+7.*clamp(floor((radial-877.5)/7.),0.,6.);
  float drift = 1.33*pocket + .62*cloud + .27*trace;
  float offset = radial-lane;
  float nearLane = 1.-smoothstep(1.46,1.994,abs(offset));
  float groove = abs(abs(offset+.114*trace+.062*cloud) - .787);
  float old = abs(abs(offset+drift+.56*streak)-.787);
  float scoured = smoothstep(-.34,.27,1.06*trace+.71*streak+.73*pocket+.63*cloud);
  float laneFocus = 1.-smoothstep(.23,1.09,across);
  float traffic = (1.-smoothstep(.32,2.18,abs(offset+drift))) * nearLane
    * (.14+.8*scoured) * (.32+.68*laneFocus);
  float ruts = nearLane*(1.-smoothstep(.03,.096+.47*across,groove))/(1.+4.*across);
  float second = nearLane*(1.-smoothstep(.057,.28+.45*across,old))/(1.+2.*across);
  float swept = (1.-.75*through)*(.24+.93*scoured);
  float ridgeLip = (1.-smoothstep(.024,.081+across,abs(groove-.107)))*fineSand;
  float scrape = max(ruts,second*.59)*swept;
  // 主路橫越處與看台前泥土較硬，風把鬆沙吹往不同深度的輪痕。
  float gritBand = smoothstep(-.36,.28,.72*pocket+.83*wide+.94*streak+cloud*.38);
  float ochre = clamp(.41 + 1.43*wide + .83*pocket + .29*trace,0.,1.);
  vec3 dustTone = mix(vec3(.343,.25,.163),vec3(.427,.259,.133),ochre);
  vec3 dirtTone = mix(vec3(.194,.132,.086),vec3(.24,.153,.088),ochre);
  float compression = clamp(.14+.27*gritBand+.32*traffic+.33*verge
    + .22*shoulder+.215*through-.35*cloud,0.,1.);
  vec3 materialTone = mix(dustTone,dirtTone,compression);
  float strata = clamp(1.044+.55*pocket+.51*streak+.46*trace+.26*cloud,.64,1.42);
  materialTone *= strata*(1.-.14*traffic-.36*scrape+.14*ridgeLip-.067*through);
  float grainHeight = -.016*ruts*swept - .0062*second + .0038*ridgeLip;
  float hoofPressure = 0.;
  if(fineSand>.001) {
    vec2 fresh = vec2(1284.,1./4.4);
    vec2 pathUV = vec2(arc,offset+.189*trace)*fresh+vec2(lane*.715,.5);
    float shoe = textureGrad(displacement,pathUV,lineX*fresh,lineY*fresh).b-.502;
    vec2 stale = vec2(1163.,1./4.85);
    vec2 past = vec2(-arc,-offset+drift*.89)*stale+vec2(lane*.327,.5);
    float prior = textureGrad(displacement,past,-lineX*stale,-lineY*stale).b-.502;
    float stir = texture2D(displacement,vStone.xz*.40).r-.5;
    hoofPressure = (shoe*(.69+stir)+.54*prior)*fineSand*(1.-smoothstep(.99,1.68,abs(offset)));
    vec4 grains = texture2D(displacement,uvBed*.463);
    vec4 crumbs = texture2D(displacement,vStone.zx*1.021);
    float rock = grains.g-.467 + .49*(crumbs.g-.467);
    float powder = grains.a-.5 + .74*(crumbs.a-.5);
    float dune = uvBed.y*39.45+stir*7.45+1.98*grains.r;
    float ripples = sin(dune)*(1.-smoothstep(.28,2.7,fwidth(dune)))*(.63-.46*traffic);
    float detailGain = .59+shoulder*.61+.46*gritBand+.31*stir;
    grainHeight += .041*hoofPressure+fineSand*(.0026*ripples+.0094*rock*detailGain+.00092*powder);
    materialTone *= 1.+fineSand*(.26*stir+.11*ripples+.54*rock+.43*powder)+.81*hoofPressure;
    materialTone += vec3(.046,.045,.04)*max(0.,rock-.131)*fineSand;
  }
  float textureValue = clamp(.64+value*.44,.64,1.48);
  diffuseColor.rgb = materialTone*mix(1.,textureValue,fineSand);
  #include <color_fragment>
`;

const raking = `
  vec3 groundNormal = addRelief(f,vStone,grainHeight,closeUp);
  normal = normalize(mix(mat3(viewMatrix)*f,normal,.14+.86*max(fineSand,closeUp))
    +mat3(viewMatrix)*(groundNormal-f)*.62);
  roughnessFactor = clamp(.924-.12*traffic-.086*scrape+.079*cloud,.67,.985);
  #include <lights_physical_fragment>
`;

// 只有競技場實例使用 sand；沿用原砂地的法線、光源及陰影，換掉原先未啟用的高度圖。
export default function hippodromeSand(sand) {
  const base = sand.onBeforeCompile;
  const grain = trackGrain();
  sand.onBeforeCompile = (shader, renderer) => {
    base.call(sand, shader, renderer);
    shader.uniforms.substrate.value.z = 0;
    shader.uniforms.displacement = { value: grain };
    shader.uniforms.finish.value.x = 1 / 2.92;
    shader.uniforms.finish.value.w = .53;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', soil)
      .replace('#include <lights_physical_fragment>', raking);
  };
}
