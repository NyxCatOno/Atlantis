import * as THREE from 'three';
import { parcels, span } from './oliveFields.js';
import { ridgeLight } from './ridgeLight.js';
import { seeded } from './builder.js';

// 山腳平原的田界、灌溉溝與畦紋。地塊只生成一次，依實際地勢投影。
function fields(rnd) {
  const runoff = seeded(11049);
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 2048;
  const ctx = canvas.getContext('2d');
  const colors = ['#888052', '#ab915a', '#757344', '#687342', '#ab8c59', '#92815d', '#7b824a'];
  const scale = canvas.width / span;
  ctx.fillStyle = '#74683e';
  ctx.fillRect(0, 0, 2048, 2048);
  parcels.forEach(({ x, z, w, d, vertical }) => {
    const width = (vertical ? d : w) * scale;
    const depth = (vertical ? w : d) * scale;
    ctx.save();
    ctx.translate(x * scale, z * scale);
    if (vertical) ctx.transform(0, 1, 1, 0, 0, 0);
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    ctx.fillRect(1, 1, width - 2, depth - 2);
    const furrow = ctx.createLinearGradient(0, 0, width, depth * (.2 + runoff()));
    furrow.addColorStop(0, '#433c2e45');
    furrow.addColorStop(.41 + .28 * runoff(), '#dac58220');
    furrow.addColorStop(1, '#47502a36');
    ctx.fillStyle = furrow;
    ctx.fillRect(1, 1, width - 2, depth - 2);
    const step = 4 + rnd() * 7;
    ctx.fillStyle = rnd() > .46 ? '#3d49204f' : '#f4e39836';
    for (let v = 2; v < depth - step; v += step) {
      const start = 2 + runoff() * 9;
      ctx.fillRect(start, v, width - start - 4 - runoff() * 7, step * (.11 + runoff() * .26));
    }
    ctx.fillStyle = '#363c1d85';
    ctx.fillRect(0, 0, width, 1.8);
    ctx.fillStyle = '#d0b5778a';
    ctx.fillRect(0, 1.8, width, .81);
    // 田埂旁的淺溝和荒草間斷生長，避免遠景只剩等寬的格線。
    for (let v = 0; v < width; v += 2 + runoff() * 6) {
      const size = runoff() * 4.6;
      ctx.fillStyle = runoff() > .22 ? '#243a1991' : '#b79e6342';
      ctx.fillRect(v, 1.7 - size * runoff(), size * 1.7, size);
    }
    ctx.restore();
  });
  const map = new THREE.CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  return map;
}

export const airPerspective = `
      #ifdef USE_FOG
        float distanceToEye = length(cameraPosition-vHill);
        float plainsFog = 1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
        float horizon = 1.-exp(-pow(distanceToEye*.000096,1.92));
        float valley = exp(-max(.0,vHill.y-53.)*.0027);
        float farHaze = clamp(horizon*(.84 + .22*valley)-.087*(1.-valley),0.,.91);
        float blend = smoothstep(6360.,7790.,length(vHill.xz));
        vec3 air = fogColor * mix(vec3(.797,.877,.957),vec3(1.016,1.014,1.),valley);
        gl_FragColor.rgb = mix(gl_FragColor.rgb,mix(fogColor,air,blend),
          mix(plainsFog,farHaze,blend));
      #endif
`;

export default function countryside(b, rnd, streets, woodland) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const farms = fields(rnd);
  streets.userData.elevation = woodland.userData.elevation;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, woodland.userData.elevation);
    shader.uniforms.mosaicMap = { value: farms };
    shader.uniforms.forestMap = { value: woodland };
    shader.uniforms.urbanMap = { value: streets };
    shader.uniforms.wornRoad = { value: b.mats.flagstone.map };
    shader.uniforms.roadRelief = { value: b.mats.flagstone.normalMap };
    shader.uniforms.screeMap = { value: b.mats.hedge.map };
    shader.uniforms.cliffMap = { value: b.mats.rock.map };
    shader.uniforms.cliffRelief = { value: b.mats.rock.normalMap };
    shader.uniforms.stubbleMap = { value: b.mats.grass.map };
    const vary = 'varying float vHabitat; varying vec3 vHill; varying vec4 vSlope;\n';
    shader.vertexShader = vary + 'attribute float habitat; attribute float hollow;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vHill = position; vHabitat = habitat; vSlope = vec4(normal,hollow);',
    );
    shader.fragmentShader = vary + ridgeLight + `
      uniform sampler2D mosaicMap;
      uniform sampler2D forestMap;
      uniform sampler2D urbanMap;
      uniform sampler2D wornRoad;
      uniform sampler2D roadRelief;
      uniform sampler2D screeMap;
      uniform sampler2D cliffMap;
      uniform sampler2D cliffRelief;
      uniform sampler2D stubbleMap;
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 p = vHill.xz;
      float r = length(p);
      vec2 uv = mat2(.96,.28,-.28,.96)*p;
      vec2 folds = uv+vec2(.27,.85)*vHill.y;
      float grain = texture2D(screeMap,folds*.013).r*4.;
      float ridge = texture2D(screeMap,folds*.0021).g*4.;
      float cloud = texture2D(screeMap, p*.00059).g*5.;
      float loess = texture2D(stubbleMap,uv*.028).r*6.;
      vec3 microNormal = vec3(0.);
      if (r < 6370.) {
        vec3 site = texture2D(urbanMap, .5 + p / 12800.).rgb;
        vec3 chalk = texture2D(wornRoad, p*.128).rgb;
        float road = clamp(.28 + .27*cloud + .31*grain + 2.55*chalk.g,.52,1.57);
        vec3 stone = vec3(.53,.454,.358) * road;
        float shade = (.58 + .42*site.r) * (.69 + .31*site.b);
        vec3 turf = vec3(.13,.15,.046) * (.61 + .25*grain + .43*ridge);
        float quay = 1. - smoothstep(1760.,2420., r);
        vec2 flag = fract(p / 4.5);
        vec2 mortar = min(flag,1. - flag);
        float seam = 1.-smoothstep(.0,.036 + min(.36,fwidth(flag.x)),min(mortar.x,mortar.y));
        stone = mix(stone,vec3(.62,.464,.311)*(.78 + .44*road - .23*seam),quay);
        float approach = (1. - smoothstep(44., 182.,length(cameraPosition - vHill))) * quay;
        vec3 flags = texture2D(wornRoad,p/4.5).rgb * 9.7;
        stone = mix(stone,vec3(.45,.348,.264)*clamp(flags,.12,1.72),approach);
        // 外城近地面才辨得出鋪石。兩組石板沿不同方向鋪放，在積土區交接。
        float closeRoad = (1. - smoothstep(106.,328.,length(cameraPosition - vHill)))
          * smoothstep(1880.,2400.,r) * (1. - smoothstep(.05,.314,site.g));
        if (closeRoad > 0.) {
          float ground = texture2D(screeMap,uv*.052).r * 6.;
          float stain = texture2D(stubbleMap,p*.097).r * 6.23;
          float grit = texture2D(stubbleMap,uv*.384).r * 6.23;
          float patchMix = smoothstep(.818,1.027,ground + .12*(stain-.94));
          vec2 first = p / 3.91 + .003*vec2(ground,stain);
          vec2 second = vec2(-p.y,p.x) / 4.46 + .002*vec2(stain,-ground);
          vec3 slab = mix(texture2D(wornRoad,first).rgb,texture2D(wornRoad,second).rgb,patchMix);
          vec2 a = texture2D(roadRelief,first).rg-.5;
          vec2 b = texture2D(roadRelief,second).rg-.5;
          vec2 slope = mix(a,vec2(b.y,-b.x),patchMix);
          // 牆腳與樹穴周圍比較容易積沙，石縫受遮蔽。外牆內側的通路長年踩磨。
          float powder = .24 + .71*(1.-shade) + .32*patchMix*(1.-patchMix)
            + .43*(stain-.91) + .26*(grit-.89) + .42*(grain-.64);
          float dust = smoothstep(.21,.76,powder);
          float crevice = smoothstep(.047,.239,length(slope));
          vec3 cobbles = vec3(.371,.339,.289) * clamp(slab*vec3(7.68,10.79,15.7),.44,1.74);
          cobbles *= .94 - .61*crevice;
          vec3 loam = vec3(.281,.203,.123) * clamp(.13+.62*grit+.24*stain,.41,1.43);
          vec3 worn = mix(cobbles,loam,dust*.77);
          worn *= clamp(.49+.37*ground+.21*ridge,.57,1.23);
          // 貼著城牆走的車道另鋪方整條石。兩側窄條承接砂塵，中央留下行車磨痕。
          float roadCenter = r-6322.;
          if (abs(roadCenter) < 5.) {
            float d = abs(roadCenter);
            float travelled = 1.-smoothstep(3.22,3.55,d+.13*(stain-1.));
            float edging = 1.-smoothstep(.15,.22,abs(d-3.56));
            float roadbed = max(travelled,edging);
            float rut = 1.-smoothstep(.083,.25,abs(d-.77+.095*(ground-.97)));
            float skew = .039*(grit-.87)+.103*(stain-.96);
            float row = (roadCenter+skew*.32)/.56;
            float pitch = 35000.+floor(6310.*sin(floor(row)*8.73));
            float arc = atan(p.x,p.y)*.15915494;
            vec2 course = vec2(arc*pitch+skew,row);
            if (edging > .5) course = vec2(arc*39864.+skew,(d-3.36)/.4);
            vec2 cut = fract(course)-.5;
            float joint = smoothstep(.454,.507,max(abs(cut.x),abs(cut.y)));
            float block = fract(dot(floor(course),vec2(.3374,.8157)));
            float clarity = 1.-smoothstep(32.,108.,length(cameraPosition-vHill));
            vec3 paving = vec3(.246,.211,.173)*(.27 + .46*ground + .29*grit + .14*stain);
            paving *= 1. + .26*edging + .22*rut + clarity*(.35*(block-.5)-.49*joint);
            worn = mix(worn,paving,.72*roadbed);
            worn *= .72+.28*smoothstep(.21,.83,abs(d-3.56));
            vec2 bevel = sign(cut)*smoothstep(.427,.49,abs(cut));
            vec2 ray = p/r;
            slope = slope*(1.-.59*roadbed) +
              (ray*bevel.y + vec2(ray.y,-ray.x)*bevel.x)*(.17*roadbed*clarity);
          }
          worn *= 1.-.49*smoothstep(6330.,6344.,r);
          stone = mix(stone,worn,closeRoad);
          microNormal = vec3(slope.x,0.,slope.y)*closeRoad*(1.48-.96*dust);
        }
        // 農圃沿道路與房舍收邊，港岸空地露出砂土，街屋底下保留石板。
        vec2 canals = uv + 53.*sin(uv.yx*.004) + 22.*sin(uv*.012) + 12.*sin(uv.yx*.019);
        vec3 harvest = texture2D(mosaicMap, canals*1.46/${span}.).rgb;
        float weather = smoothstep(.43,1.18,cloud*.41+ridge*.36+loess*.23);
        float pasture = smoothstep(.48,.97,.47*cloud+.31*ridge+.22*grain);
        harvest = mix(harvest,vec3(.15,.144,.059),.095+.59*pasture)*(.74+.26*loess);
        harvest *= mix(vec3(.68,.79,.65),vec3(1.26,1.12,1.14),weather);
        vec3 sand = vec3(.405,.302,.166) * (.52+.17*grain+.25*ridge+.18*cloud);
        vec3 openLand = mix(harvest*(.78+.19*grain+.16*ridge),sand,quay);
        stone = mix(stone,openLand,smoothstep(.048,.314,site.g));
        float meadow = smoothstep(.39,.84,site.g+.12*(grain-.92));
        diffuseColor.rgb = mix(stone,turf,meadow) * mix(shade,1.,quay*.73);
        #if NUM_DIR_LIGHTS > 0
          vec3 sun = inverseTransformDirection(directionalLights[0].direction,viewMatrix);
          vec2 dir = normalize(sun.xz);
          float slope = sun.y / max(.1,length(sun.xz));
          float projected = 0.;
          for(int i=0; i<5; ++i) {
            float dist = 6. + 6.5 * float(i) + float(i*i) * (1. - slope);
            float h = texture2D(urbanMap,.5 + (p + dir*dist)/12800.).a * 51.;
            projected = max(projected,smoothstep(-1.,3.,h - dist*slope));
          }
          diffuseColor.rgb *= 1. - projected * (.22 + .19*smoothstep(1940.,2850.,r));
        #endif
      } else {
        vec2 irrigation = uv + 11.*sin(uv*.014)+22.*sin(uv.yx*.004)+8.*sin(uv.yx*.024);
        vec3 plots = texture2D(mosaicMap, irrigation/${span}.).rgb;
        vec3 slope = normalize(vSlope.xyz);
        float ravine = max(0.,vSlope.w);
        float steep = 1. - clamp(slope.y,0.,1.);
        float loam = (1.-smoothstep(6880.,7890., r + (cloud-.63)*342.))
          * (1.-smoothstep(.012,.12,steep));
        loam *= 1.-smoothstep(5890.,6440.,p.y)*(1.-smoothstep(12.,49.,vHill.y + 7.*(grain-.7)));
        float wetness = smoothstep(.43,.89,.53*cloud+.31*ridge+.16*loess);
        vec3 crop = mix(vec3(.69,.79,.65),vec3(1.28,1.14,1.),wetness);
        diffuseColor.rgb = mix(diffuseColor.rgb, plots*crop*(.66+.34*loess),.92*loam);
        // 三向投影由平滑坡度控制，陡崖不沿水平面把岩石拉成直線。
        vec3 stoneUV = vHill*.0064;
        stoneUV.y += dot(p,vec2(.00036,-.00055)) + .52*cloud + .16*ridge;
        vec3 w = slope*slope;
        w *= w;
        w /= max(.01,w.x+w.y+w.z);
        vec3 rock = texture2D(cliffMap,stoneUV.zy*vec2(.71,1.11)).rgb*w.x
          + texture2D(cliffMap,stoneUV.xz).rgb*w.y
          + texture2D(cliffMap,stoneUV.xy*vec2(.71,1.11)).rgb*w.z;
        vec2 cutX = texture2D(cliffRelief,stoneUV.zy*vec2(.71,1.11)).xy-.5;
        vec2 cutY = texture2D(cliffRelief,stoneUV.xz).xy-.5;
        vec2 cutZ = texture2D(cliffRelief,stoneUV.xy*vec2(.71,1.11)).xy-.5;
        float veins = texture2D(screeMap,folds*vec2(.0013,.0041)).g * 7.56;
        float gully = texture2D(cliffMap,stoneUV.xy*vec2(.22,.31)+p.y*.00056).g*4.95;
        float fracture = smoothstep(.061,.37,steep + (veins-.89)*.085 + (gully-.93)*.091
          + .211*smoothstep(370.,1061.,vHill.y) - .13*ravine);
        vec3 shale = mix(vec3(.152,.132,.116),vec3(.326,.271,.218),smoothstep(.57,1.42,gully));
        shale *= clamp(.19 + rock*vec3(2.81,4.22,6.21),.33,1.62);
        float scrub = 1.-smoothstep(.44,1.09,steep + .00084*vHill.y+.26*(ridge-.55));
        diffuseColor.rgb *= mix(vec3(1.),vec3(.46,.584,.507),scrub*(1.-loam));
        diffuseColor.rgb = mix(diffuseColor.rgb,shale,fracture);
        diffuseColor.rgb *= clamp(.197+.33*cloud+.31*grain+.37*ridge+.17*veins,.34,1.58);
        float woods = smoothstep(.02,.64,vHabitat+.29*(grain-.74)+.19*(veins-.92));
        vec3 canopy = vec3(.059,.071,.033)*clamp(.17+.61*grain+.39*veins,.26,1.69);
        diffuseColor.rgb = mix(diffuseColor.rgb,canopy,woods*.84*(1.-.62*loam));
        diffuseColor.rgb *= (1.-.487*ravine)* (1.-.18*min(0.,vSlope.w));
        microNormal = (vec3(0.,cutX.y,cutX.x)*w.x + vec3(cutY.x,0.,cutY.y)*w.y
          + vec3(cutZ,0.)*w.z)*(.23+1.07*fracture);
        #if NUM_DIR_LIGHTS > 0
          vec3 sun = inverseTransformDirection(directionalLights[0].direction,viewMatrix);
          vec2 shade = normalize(sun.xz) * (31. - 29. * sun.y);
          float root = texture2D(forestMap,.5+p/26000.).r;
          float crown = texture2D(forestMap,.5+(p+shade)/26000.).r;
          diffuseColor.rgb *= (1. - .25*root) * (1. - .48*crown);
          float shadeLevel = ridgeShade(vHill,sun);
          diffuseColor.rgb *= mix(vec3(1.),vec3(.314,.39,.525),shadeLevel);
        #endif
        vec3 beach = mix(vec3(.34,.257,.143),vec3(.64,.49,.326),smoothstep(.52,1.27,loess));
        diffuseColor.rgb = mix(diffuseColor.rgb,beach,1.-smoothstep(0.,8.,vHill.y));
      }
    `).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      normal = normalize(normal+mat3(viewMatrix)*microNormal);
    `).replace('#include <opaque_fragment>', `
      outgoingLight += diffuseColor.rgb * vec3(.29,.203,.113) * (1.-smoothstep(1800.,2700.,r));
      #include <opaque_fragment>
    `).replace('#include <fog_fragment>', airPerspective);
  };
  return mat;
}
