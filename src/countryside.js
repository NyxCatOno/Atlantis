import * as THREE from 'three';
import { parcels, span } from './oliveFields.js';
import { ridgeLight } from './ridgeLight.js';
import { streetDistance } from './landUse.js';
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
        float horizon = 1.-exp(-pow(distanceToEye*.000089,1.86));
        float valley = exp(-max(.0,vHill.y-53.)*.0027);
        float farHaze = clamp(horizon*(.84 + .19*valley)-.093*(1.-valley),0.,.93);
        float blend = smoothstep(6360.,7790.,length(vHill.xz));
        vec3 air = fogColor * mix(vec3(.62,.756,.93),vec3(.973,.995,1.02),valley);
        gl_FragColor.rgb = mix(gl_FragColor.rgb,mix(fogColor,air,blend),
          mix(plainsFog,farHaze,blend));
      #endif
`;

// Blend the three nearest paving beds on a triangular lattice. Each lattice
// point owns a stable cut of the scan, shared by all its adjacent triangles.
// Use unbroken gradients for mip choice and rotate normals back to world XZ.
export const courtStone = `
  void courtSample(vec2 p, vec2 dx, vec2 dy, vec2 anchor, float weight,
      inout vec3 color, inout vec2 slope) {
    vec3 draw = fract(anchor.x*vec3(.617,.137,.283)
      +anchor.y*vec3(.273,.672,.879)+vec3(.418,.211,.849));
    float angle = 6.2831853*fract(draw.x+draw.y*draw.z*4.13);
    vec2 axis = vec2(cos(angle),sin(angle));
    mat2 turn = mat2(axis,vec2(-axis.y,axis.x));
    mat2 project = turn/(4.55+1.86*draw.z);
    vec2 uv = project*p+draw.xy;
    vec2 du = project*dx;
    vec2 dv = project*dy;
    color += weight*textureGrad(wornRoad,uv,du,dv).rgb;
    slope += weight*transpose(turn)*(textureGrad(roadRelief,uv,du,dv).rg-.5);
  }

  void courtPaving(vec2 p, vec2 dx, vec2 dy, vec2 drift, out vec3 slab, out vec2 slope) {
    vec2 grid = mat2(1.,0.,-.57735027,1.15470054)*(p/6.75+drift);
    vec2 cell = floor(grid);
    vec2 uv = fract(grid);
    float flip = step(1.,uv.x+uv.y);
    vec2 local = mix(uv,1.-uv,flip);
    vec3 weights = max(vec3(1.-local.x-local.y,local),0.);
    weights *= weights;
    weights *= weights;
    weights /= dot(weights,vec3(1.));
    slab = vec3(0.);
    slope = vec2(0.);
    courtSample(p,dx,dy,cell+flip,weights.x,slab,slope);
    courtSample(p,dx,dy,cell+vec2(1.-flip,flip),weights.y,slab,slope);
    courtSample(p,dx,dy,cell+vec2(flip,1.-flip),weights.z,slab,slope);
  }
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
    shader.fragmentShader = vary + ridgeLight + streetDistance + `
      uniform sampler2D mosaicMap;
      uniform sampler2D forestMap;
      uniform sampler2D urbanMap;
      uniform sampler2D wornRoad;
      uniform sampler2D roadRelief;
      uniform sampler2D screeMap;
      uniform sampler2D cliffMap;
      uniform sampler2D cliffRelief;
      uniform sampler2D stubbleMap;
    ` + courtStone + shader.fragmentShader.replace('#include <color_fragment>', `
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
        vec4 site = texture2D(urbanMap, .5 + p / 12800.);
        float sight = length(cameraPosition-vHill);
        vec2 dx = dFdx(p), dy = dFdy(p);
        float closeGround = 1. - smoothstep(74.,176.,sight);
        float closeRoad = (1. - smoothstep(106.,328.,sight))
          * smoothstep(1740.,1790.,r) * (1. - smoothstep(.05,.314,site.g));
        // Skip the two old projection reads wherever the close pavement
        // covers them completely. Retain their cross-fade at distance.
        float chalk = .089;
        if (closeRoad < 1.) {
          mat2 cut = .128*mat2(.96,.28,-.28,.96);
          chalk = textureGrad(wornRoad,cut*p,cut*dx,cut*dy).g;
        }
        float road = clamp(.28 + .27*cloud + .31*grain + 2.55*chalk,.52,1.57);
        vec3 stone = vec3(.53,.454,.358) * road;
        // In fields without a building or tree overhead, the red channel
        // holds the width of the worn path instead of contact occlusion.
        float travel = smoothstep(.73,.98,site.b)*(1.-smoothstep(.018,.16,site.a));
        float track = max(.0,site.b-site.r)*travel;
        float shade = (.58 + .42*(site.r+track)) * (.69 + .31*site.b);
        vec3 turf = vec3(.13,.15,.046) * (.61 + .25*grain + .43*ridge);
        float quay = 1. - smoothstep(1760.,2420., r);
        stone = mix(stone,vec3(.62,.464,.311)*(.78 + .44*road),quay);
        float approach = (1. - smoothstep(44.,182.,sight))*quay;
        if (approach > 0. && closeRoad < 1.) {
          vec3 flags = textureGrad(wornRoad,p/4.5,dx/4.5,dy/4.5).rgb * 9.7;
          stone = mix(stone,vec3(.45,.348,.264)*clamp(flags,.12,1.72),approach);
        }
        // 外城近地面才辨得出鋪石。兩組石板沿不同方向鋪放，在積土區交接。
        if (closeRoad > 0.) {
          float ground = texture2D(screeMap,uv*.052).r * 6.;
          float stain = texture2D(stubbleMap,p*.097).r * 6.23;
          float grit = texture2D(stubbleMap,uv*.384).r * 6.23;
          vec2 drift = clamp(vec2(ground,loess)-.85,-.56,.61);
          vec2 slope;
          vec3 slab;
          if (textureSize(wornRoad,0).x > 128) {
            courtPaving(p,dx,dy,drift*.21,slab,slope);
          } else {
            // Keep the lowest tier to one pair of samples with a broad warp.
            vec2 cheap = uv*.179 + drift*.053;
            slab = texture2D(wornRoad,cheap).rgb;
            slope = mat2(.96,-.28,.28,.96)*(texture2D(roadRelief,cheap).rg-.5);
          }
          // The same height field that catches roof shadows marks sheltered
          // plinths. Wind deposits dust there, then runoff darkens the seams.
          float shelter = smoothstep(.043,.49,(1.-shade)+site.a*.74);
          float bed = smoothstep(.44,1.11,.42*loess+.36*grain+.22*stain);
          float powder = .22 + .36*shelter + .21*bed
            + .43*(stain-.91) + .26*(grit-.89) + .31*(grain-.64);
          float dust = smoothstep(.16,.82,powder);
          float crevice = smoothstep(.047,.239,length(slope));
          vec3 cobbles = mix(vec3(.30,.238,.183),vec3(.459,.369,.276),bed)
            * clamp(slab*vec3(7.68,10.79,15.7),.36,1.76);
          cobbles *= .96 - .62*crevice;
          vec3 loam = vec3(.292,.201,.112) * clamp(.13+.62*grit+.24*stain,.41,1.43);
          vec3 worn = mix(cobbles,loam,dust*.63);
          float damp = smoothstep(.21,.77,.38*shelter+.36*crevice+.15*bed+.32*(stain-.8));
          worn *= clamp(.42+.42*ground+.24*ridge,.52,1.27);
          worn *= 1.-damp*vec3(.36,.28,.24)-shelter*.18;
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
        // The ground map has 6.25 metre texels. Break up its straight
        // boundaries under the trees with the same dirt as the paved lanes.
        float plot = site.g;
        if (closeGround > .0 && site.g > .015) {
          vec3 leaf = textureGrad(stubbleMap,uv*.453,dx*.453,dy*.453).rgb;
          vec3 dust = textureGrad(screeMap,p*.29,dx*.29,dy*.29).rgb;
          float grit = clamp(3.3*leaf.g+1.6*dust.r,.38,1.54);
          plot += closeGround * (.21*(grit-.84)+.13*(loess-.87));
          vec3 soil = vec3(.29,.207,.115)*(.31+.81*grit);
          openLand = mix(openLand,soil,closeGround*.89);
          turf *= mix(vec3(1.),.32+5.1*leaf,closeGround);
          microNormal.xz += closeGround * smoothstep(.034,.21,plot)
            * clamp(2.1*(dust.rg-leaf.gr),vec2(-.27),vec2(.27));
        }
        // The broader footprint samples the adjacent yards, not the roof
        // directly overhead. Break up the field margin without moving the road.
        vec3 block = textureLod(urbanMap,.5+p/12800.,1.72).rgb;
        float silt = clamp(.48*grain+.36*ridge+.16*loess,.15,1.36);
        float edge = smoothstep(1736.,1800.,r)*(1.-smoothstep(6110.,6360.,r));
        float street = streetDistance(p,r);
        float wheel = street + 1.9*(grain-.74) + 1.1*(loess-.91);
        float pixel = min(6.,.42*max(length(dx),length(dy)));
        float shoulder = smoothstep(3.-pixel,11.+pixel,wheel);
        float root = smoothstep(.015,.18,block.g);
        float court = 1.-smoothstep(.54,.99,.4*site.b+.6*block.b);
        float border = smoothstep(.06,.32,plot+.43*block.g+.12*(silt-.75));
        float verge = edge*shoulder*(1.-closeGround*.65);
        vec3 clay = vec3(.34,.232,.144)*(.42+.78*silt);
        vec3 scrub = mix(vec3(.22,.167,.086),vec3(.123,.151,.057),root);
        vec3 soil = mix(clay,scrub*(.51+.81*silt),border);
        float wash = smoothstep(.32,1.05,.62*silt+.19*ridge+.19*loess);
        stone = mix(stone,soil,verge*clamp(.12+.34*wash+.58*court+.49*border,.0,.88));
        float plotEdge = mix(smoothstep(.048,.314,plot),border,verge*.75);
        openLand = mix(openLand,scrub*(.42+.79*silt),verge*quay*root*(.33+.39*wash));
        stone = mix(stone,openLand,plotEdge);
        float rut = 1.-smoothstep(.4,1.56+pixel,abs(wheel-2.45));
        stone *= 1.-edge*(1.-shoulder)*(.07+.14*rut/(1.+pixel));
        stone *= 1.-edge*(1.-closeRoad)*(.11+.24*wash);
        float tread = smoothstep(.28,.65,track+.13*(grain-.75)+.12*(loess-.87));
        vec3 pathBed = vec3(.35,.24,.137)*clamp(.25+.56*silt+.21*loess,.47,1.31);
        stone = mix(stone,pathBed,tread*edge*.88);
        float meadow = smoothstep(.39,.84,plot+.12*(grain-.92));
        diffuseColor.rgb = mix(stone,turf,meadow) * mix(shade,1.,quay*(.73-.47*edge));
        #if NUM_DIR_LIGHTS > 0
          vec3 sun = inverseTransformDirection(directionalLights[0].direction,viewMatrix);
          vec2 dir = sun.xz / max(.001,length(sun.xz));
          float slope = max(0.,sun.y) / max(.1,length(sun.xz));
          // 五個取樣點始終朝向光源。正午縮短距離，低日照時逐步放寬半影。
          float stride = 1./max(1.,slope);
          float projected = 0.;
          for(int i=0; i<5; ++i) {
            float dist = (4. + 6.5*float(i) + float(i*i)*max(0.,1.-slope))*stride;
            vec4 cover = texture2D(urbanMap,.5 + (p + dir*dist)/12800.);
            float h = cover.a * 51.;
            float penumbra = 1.25 + .063*dist;
            float leafy = smoothstep(.34,.73,cover.g);
            float gap = mix(1.,clamp(.39+.29*grain+.21*loess,.44,1.),leafy);
            projected = max(projected,gap*smoothstep(.0,2.*penumbra,h - dist*slope));
          }
          float contact = projected * (.25 + .29*smoothstep(1940.,2850.,r));
          diffuseColor.rgb *= 1. - contact*vec3(1.,.91,.73);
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
        // 讓岩層斜穿相鄰的崖面。細縫在遠處退到平均色，避免移動鏡頭時閃爍。
        float bed = dot(vHill,vec3(.0027,.018,-.0018)) + 1.37*cloud + .32*ridge;
        float seam = abs(fract(bed)-.5);
        float exposed = smoothstep(.09,.42,steep) * (1.-smoothstep(.09,.46,fwidth(bed)));
        float joint = (1.-smoothstep(.01,.14,seam))*smoothstep(.54,1.13,veins);
        float ledge = smoothstep(.48,1.24,veins+.23*sin(2.47*bed));
        shale *= 1. + exposed * ((ledge-.55)*.33 - .47*joint);
        shale = mix(shale,shale*vec3(.51,.58,.66),smoothstep(.12,.89,ravine));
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
      // 碼頭的暖色反射隨日照收斂，避免入夜後外城地面仍有一圈自發光。
      #if NUM_DIR_LIGHTS > 0
        float sunlit = smoothstep(.15,2.7,directionalLights[0].color.r);
        outgoingLight += diffuseColor.rgb * vec3(.29,.203,.113)
          * (.057+.943*sunlit) * (1.-smoothstep(1800.,2700.,r));
      #endif
      #include <opaque_fragment>
    `).replace('#include <fog_fragment>', airPerspective);
  };
  return mat;
}
