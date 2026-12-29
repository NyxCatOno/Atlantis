import { ShaderMaterial } from 'three';
import { meniscus } from './meniscus.js';
import { skyCoordinates } from './skyField.js';
import waterOptics from './waterOptics.js';

// 與完整水面共用波形、航向、時鐘及天空圖。以天空和岸距估算倒影，
// 最近四艘船沿用現有水紋擾動船首浪，無需第二次繪製船隊。
export default function performanceWater({ uniforms, vertexShader }) {
  return new ShaderMaterial({
    name: 'Open water',
    uniforms,
    vertexShader,
    fog: true,
    fragmentShader: `
      uniform sampler2D normalSampler, distantSky, below;
      uniform float time, nightLight, keyPower, belowFrame, clarity;
      uniform float wakeLimit;
      uniform vec4 vessels[4], vesselForms[4];
      uniform vec3 sunColor, sunDirection;
      varying vec4 worldPosition, seaScreen;
      varying vec3 waveFront;
      #include <common>
      #include <fog_pars_fragment>
      ${skyCoordinates}
      ${waterOptics}
      ${meniscus}
      void main() {
        vec2 p = worldPosition.xz;
        vec3 view = normalize(cameraPosition-worldPosition.xyz);
        float r = length(p);
        float bank = min(abs(abs(r-300.)-50.),min(abs(abs(r-650.)-100.),abs(abs(r-1200.)-150.)));
        if (p.y>1240. && abs(p.x)<25.) {
          bank = length(vec2(25.-abs(p.x),max(0.,max(1350.-p.y,p.y-6363.7))));
        }
        // 圓環空拍時打散固定風紋的方向與相位，水底深淺不隨鏡頭改變。
        vec2 bend = sin(mat2(.0042,.0015,-.0031,.0061)*p);
        vec2 flow = mat2(.83,-.56,.56,.83)*p+57.*bend;
        vec2 drift = texture2D(normalSampler,flow*.00131+time*.00028).rg-.5;
        drift += .63*(texture2D(normalSampler,(p.yx-68.*drift)*.00068).gr-.5);
        vec2 line = p+.33*drift;
        vec2 ripple = texture2D(normalSampler,line*.163+vec2(-.021,.014)*time).rg-.5;
        vec2 wind = texture2D(normalSampler,line.yx*.026+vec2(.013,-.007)*time).gr-.5;
        vec2 slope = waveFront.xy+.105*ripple+.128*wind+.041*drift;
        vec3 n = normalize(vec3(slope.x,1.,slope.y));
        vec3 ray = reflect(-view,n);
        float facing = clamp(dot(view,n),0.,1.);
        float fresnel = .025+.89*pow(1.-facing,5.);
        fresnel *= waveVisibility(view.y,.065+.058*smoothstep(6360.,6510.,p.y));
        float shade = 1.-smoothstep(.15,10.,bank);
        vec3 sky = textureLod(distantSky,skyUV(ray),1.38).rgb;
        if (cameraPosition.y < 140. && (r<1350. || (abs(p.x)<25. && p.y>1350. && p.y<6364.))) {
          sky = shelter(sky,p,r,ray,sunDirection,nightLight);
        }
        sky *= 1.-.78*shade;
        float direct = clamp(dot(n,sunDirection),0.,1.)*keyPower;
        float sand = smoothstep(-.46,.56,drift.g+.28*wind.x+.13*drift.x);
        vec3 color = mix(vec3(.003,.042,.097),vec3(.004,.21,.225),sand);
        color *= (1.-.48*shade)*(.42+direct)*(.99+.38*wind.y);
        color *= mix(vec3(1.),vec3(.12,.23,.37),nightLight);
        // 斜視時看見月光沿浪脊延伸，俯視仍能辨識海床明暗。
        float sheen = smoothstep(-.11,.15,slope.x*.74-slope.y+.11*wind.x);
        color += vec3(.0017,.009,.022)*nightLight*(.26+sheen)*(1.-.6*shade);
        if (clarity > .001 && facing > .08) {
          vec2 image = seaScreen.xy/seaScreen.w * (.5*belowFrame) + .5;
          image -= (viewMatrix*vec4(slope.x,0.,slope.y,0.)).xy*.05;
          vec4 bed = texture2D(below,image);
          float weight = clarity*smoothstep(.08,.40,facing)*smoothstep(.0,.02,bed.a);
          vec3 filterLight = exp(-vec3(7.,3.1,2.7)*bed.a);
          color = mix(color,bed.rgb,weight*filterLight);
        }
        float sun = pow(max(0.,dot(ray,sunDirection)),91.);
        float foam = 1.-smoothstep(.04,.41+.3*ripple.x,bank);
        color += vec3(.71,.83,.87)*foam*(.32+wind.g*.37)*(.1+direct);
        color = mix(color,sky,fresnel)+sunColor*sun*(.23+2.*fresnel)*keyPower;
        if (vessels[0].x < 9e4 && cameraPosition.y < 220.) {
          float noise = .58*ripple.g+.52*wind.x+.47*waveFront.z;
          vec3 froth = vec3(.64,.81,.84)*(.14+direct)*(.9-.67*nightLight);
          for (int i=0; i<4; ++i) {
            vec4 vessel = vessels[i];
            if (vessel.x>=9e4) break;
            vec2 q = p-vessel.xy;
            if (dot(q,q)>900.) continue;
            vec4 hull = vesselForms[i];
            float stern = -dot(q,vessel.zw);
            float run = stern+.93*hull.y;
            if (run<-.6) continue;
            float trail = max(0.,stern-.93*hull.y);
            float crossFlow = dot(q,vec2(vessel.w,-vessel.z))-.5*hull.w*trail*(trail+1.86*hull.y);
            float span = abs(crossFlow+.31*noise);
            float beam = .73*hull.x*max(0.,1.-pow(abs(stern)/(.94*hull.y),2.));
            float contact = 1.-smoothstep(.0,.79,max(trail,max(-run,span-beam)));
            float age = trail/max(.5,hull.z);
            float fade = smoothstep(.05,.85,hull.z)*(1.-smoothstep(2.,10.,age))
              *(1.-smoothstep(19.,28.,stern));
            float distanceToShip = length(vec3(cameraPosition.xz-vessel.xy,cameraPosition.y));
            fade *= 1.-smoothstep(.68*wakeLimit,wakeLimit,distanceToShip);
            float crest = abs(span-.21*run-.23*hull.x-.05);
            float bow = (1.-smoothstep(.02,.42+.027*run,crest))
              *smoothstep(-.22,.6,run)*(1.-smoothstep(3.,22.,run));
            float churn = smoothstep(.57,.95,stern/hull.y)
              *(1.-smoothstep(.01,.75+.19*age,abs(span-.28*hull.x-.095*trail)));
            color *= 1.-.49*fade*contact;
            float bubbles = fade*max(.77*bow,.62*churn)*smoothstep(-.25,.26,noise);
            color = mix(color,froth,bubbles);
          }
        }
        gl_FragColor = vec4(color,smoothstep(-.011,.011,lensHeight(cameraPosition,-view,time)));
        #include <fog_fragment>
      }
    `,
  });
}
