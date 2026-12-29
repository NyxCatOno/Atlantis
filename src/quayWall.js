import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 包板與繫船環屬於創作復原。每隔四開間的扶壁共用一副鑄銅環，
// 吊環扣在牆面的固定環上。整組僅一個實例，不參與步行和海岸碰撞。
function mooringEye() {
  const parts = [];
  const disc = (front, back, length, z, x = 0, y = 0, sides = 32) => {
    const piece = new THREE.CylinderGeometry(front, back, length, sides);
    parts.push(piece.rotateX(Math.PI / 2).translate(x, y, z));
  };
  disc(.233, .267, .045, .014);
  disc(.121, .165, .069, .067);
  parts.push(new THREE.TorusGeometry(.226, .008, 5, 32).translate(0, 0, .035));
  for (let i = 0; i < 4; i += 1) {
    const t = Math.PI * (.25 + i * .5);
    disc(.021, .031, .028, .046, Math.sin(t) * .184, Math.cos(t) * .184, 7);
  }
  parts.push(new THREE.TorusGeometry(.098, .034, 8, 22).rotateY(Math.PI / 2)
    .translate(0, 0, .161));
  parts.push(new THREE.TorusGeometry(.218, .032, 10, 36).rotateX(.142)
    .translate(0, -.248, .14));
  const geometry = mergeGeometries(parts);
  // 直徑約半公尺。把同時繪製的近岸銅環限制在一段卸貨臺的可見範圍。
  geometry.userData.detailDistance = 59;
  geometry.computeBoundingSphere();
  return geometry;
}

export const mooring = mooringEye();

// 圓牆從航道一側開始攤平，兩端各留半個開間，避免在背面出現接縫。
// 同一套著色器也用於扶壁，以其局部公尺座標裁切，石牆保留原來的砌縫。
const quaySurface = `
  {
    bool pier = flatCut;
    float bay = vStock.w;
    float y = vStone.y;
    float s = pier ? vStock.x : bay*6.;
    vec2 meters = vec2(s,y);
    vec2 pixel = fwidth(meters);
    float scaleFade = 1.-smoothstep(85.,240.,range);
    vec2 sampleUV = meters + (pier ? vSalt.xy*37. : vec2(0.));
    vec3 oxide = texture2D(displacement,sampleUV*vec2(.076,.119)).rgb;
    float rain = texture2D(weather,sampleUV*vec2(.324,.027)+oxide.rg*.021).r;
    float trail = smoothstep(.137,.352,rain + .19*(oxide.b-.5) + .33*(speck-.175));
    float head = y < 9.1 ? 9.09 : 10.5;
    float cap = pier ? 11.33 : head;
    float distanceToPier = abs(fract(bay*.25+.5)-.5)*24.;
    float corner = pier ? 0. : 1.-smoothstep(.81,1.78,distanceToPier);
    float drip = exp(-abs(cap-y)*.47) * (.46+.54*trail);
    float foot = 1.-smoothstep(2.,4.7,y + .61*(oxide.b-.5));
    vec3 slope = vec3(0.);
    float grime = .15*trail + .18*drip + .32*corner;
    float shade = 1. - .36*exp(-abs(cap-y)*6.2);
    if (craft==5. || craft==6.) {
      // 六列搭接金屬片。每排兩端錯縫，扣釘的輪廓依實際像素覆蓋率淡出。
      float row = (y-2.05)/1.1733;
      float course = floor(row);
      float span = pier ? vMargin.x+vMargin.z : 3.;
      vec2 cell = vec2(pier ? .5+s/max(.001,span) : bay*2.+.5*mod(course,2.),row);
      vec2 key = floor(cell);
      float tint = fract(52.982*fract(dot(key,vec2(.06711,.1558)) + (pier ? vSalt.y : 0.)));
      vec2 rim = (.5-abs(fract(cell)-.5))*vec2(span,1.1733);
      vec2 join = rim + vec2(.011,.009)*(oxide.rg-.5);
      vec2 width = .02+.73*pixel;
      vec2 bevel = clamp((join-.002)/(width-.002),0.,1.);
      vec2 line = (1.-bevel*bevel*(3.-2.*bevel)) * (.02/width);
      float joint = max(line.x,line.y);
      float reveal = 1.-smoothstep(.012,.104,min(join.x,join.y));
      vec2 center = rim-vec2(.098,.089);
      float pin = length(center);
      float aa = .58*max(pixel.x,pixel.y);
      float stud = (1.-smoothstep(.026-min(.026,aa),.038+aa,pin)) /
        (1.+2000.*aa*aa);
      float domed = max(0.,1.-pin*pin*780.)*stud;
      float collar = (1.-smoothstep(.031,.055+aa,pin))/(1.+750.*aa*aa);
      float lead = 1.-smoothstep(.012,.072,abs(center.x)+.064*(oxide.r-.5));
      float seepage = lead * (1.-smoothstep(.01,.94,1.-fract(row))) * (.2+.8*trail);
      float ridge = (1.-smoothstep(.021,.079,abs(fract(bay+.5)-.5)*6.)) * float(!pier);
      float rust = .32*trail+.15*oxide.r+.205*foot+.077*drip+.135*corner+
        .22*reveal+.31*seepage+.081*tint+.117*salt-.26*stud;
      float stain = smoothstep(.49,.81,rust) * (craft==5. ? .69 : .33);
      vec3 crust = craft==5. ? vec3(.037,.121,.096) : vec3(.19,.223,.232);
      diffuseColor.rgb = mix(diffuseColor.rgb,crust*(.39+1.04*oxide.b),stain);
      float contrast = .42*(tint-.54) - .22*reveal - .13*ridge - .16*seepage
        - .46*joint - .48*collar + .92*stud + .32*domed;
      diffuseColor.rgb *= max(.13,1.+contrast*scaleFade);
      roughnessFactor += (.11*(tint-.5)+.092*reveal-.14*stud)*scaleFade+.16*stain;
      metalnessFactor *= 1.-.8*stain;
      // 用板緣與釘頭的解析斜率，避免在斜視角用兩個相鄰像素估計而出現鋸齒。
      vec2 inward = sign(.5-fract(cell));
      vec2 fold = .042*bevel*(1.-bevel)/width;
      fold.y *= .73+.48*step(.5,fract(row));
      vec2 reliefXY = inward*(23.*center*stud-fold);
      slope = sawnNormal(vStone,meters,f,reliefXY);
    } else {
      // 毛細上升的潮線隨石孔起伏，鹽析和水藻隨浸泡深度分層。
      float level = y + .48*(oxide.r-.5) + .29*(oxide.b-.5) + .32*(rain-.16);
      float damp = 1.-smoothstep(.46,1.23,level);
      float algae = (1.-smoothstep(.18,.78,level)) * smoothstep(-1.2,.02,level);
      float brine = (1.-smoothstep(.022,.186,abs(level-.81))) * smoothstep(.3,.75,oxide.b);
      diffuseColor.rgb *= mix(vec3(1.),vec3(.57,.71,.62),damp);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.053,.079,.027)*(.52+oxide.r),
        algae*(.25+.57*trail));
      diffuseColor.rgb += vec3(.119,.098,.073)*brine;
      normal = addRelief(normal,-vViewPosition,.002*brine+.003*algae*oxide.b,closeUp);
      roughnessFactor += .09*brine-.17*damp;
      grime += .23*trail*foot;
    }
    if (pier && vMargin.x+vMargin.z>1.5) {
      float ring = length(vec2(s,y-2.9));
      float hoop = abs(length(vec2(s,y-2.63))-.218);
      float streak = (1.-smoothstep(.09,.29,abs(s))) * (1.-smoothstep(2.45,2.87,y));
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.027,.091,.067),.49*streak*trail);
      shade *= .99-.51*(1.-smoothstep(.19,.36,ring))-.28*(1.-smoothstep(.008,.093,hoop));
    }
    diffuseColor.rgb *= shade*(1.-grime);
    roughnessFactor = clamp(roughnessFactor,.13,1.);
    normal = normalize(normal + mat3(viewMatrix)*slope*(1.-smoothstep(23.,72.,range)));
  }
`;

export function quayFinish(base, bays = 0) {
  const material = base.clone();
  material.customProgramCacheKey = () => `${base.customProgramCacheKey()}/quay`;
  material.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    shader.uniforms.quayBays = { value: bays };
    shader.vertexShader = `uniform float quayBays;\n${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      'vStock.w = uv.x*quayBays-.5;\n#include <project_vertex>',
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_physical_fragment>', `${quaySurface}\n#include <lights_physical_fragment>`,
    );
  };
  return material;
}
