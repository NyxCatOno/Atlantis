import { lightFacade } from './skylight.js';
import { releaseStaticPixels } from './textureBudget.js';
import { ashlarCourses, sillWash } from './ashlar.js';
import { exposure, limework } from './limework.js';
import * as THREE from 'three';
import { tileShader } from './ceramic.js';
import { interior } from './windowInterior.js';
import { canvasThickness } from './precincts.js';
import fieldPaths from './fieldPaths.js';

// 里坊各棟落地的位置在地圖上累加遮蔽，保留開闊的街巷、柱廊前庭與樹下草地。
// 紅色為屋腳接觸陰影，綠色低值標示農圃、高值為樹蔭，藍色為較寬的環境光衰減。
export function groundPlan(saved) {
  const n = 2048;
  const pixels = saved ?? new Uint8Array(n * n * 4).fill(255);
  if (!saved) {
    for (let i = 1; i < pixels.length; i += 2) pixels[i] = 0;
  }
  const tex = new THREE.DataTexture(pixels, n, n);
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  releaseStaticPixels(tex);
  tex.needsUpdate = true;
  if (saved) return { tex, mark() {}, height() {}, field() {} };
  const lots = [];
  const scale = n / 12800;
  // CPU 以整數索引寫入，GPU 取樣在像素中心。補回半格，避免屋腳與投影平移 3.125 m。
  const origin = .5 * (n - 1);
  const mark = (x, z, size, green = false, crop = false) => {
    const { data: image } = tex.image;
    const u = origin + scale * x;
    const v = origin + scale * z;
    const r = .74 + scale * size;
    const inverse = 1 / (r * r);
    const lastX = Math.min(n - 1, u + r);
    const lastZ = Math.min(n - 1, v + r);
    for (let j = Math.max(0, Math.ceil(v - r)); j <= lastZ; j += 1) {
      const line = (j - v) ** 2;
      for (let i = Math.max(0, Math.ceil(u - r)); i <= lastX; i += 1) {
        const d = (line + (i - u) ** 2) * inverse;
        if (d >= 1) continue;
        const k = (j * n + i) * 4;
        if (crop) {
          image[k + 1] = Math.max(image[k + 1], Math.min(92, 172 * (1 - d)));
          continue;
        }
        image[k] = Math.min(image[k], d * 341);
        if (green) image[k + 1] = Math.max(image[k + 1], 254 * (1 - d));
        image[k + 2] *= .48 + .52 * d;
      }
    }
  };
  // 留下屋頂相對地面的高度，在即時陰影範圍之外，仍能依日照方向推算街道上的投影。
  function height(x, z, w, d, yaw, h, crown = false) {
    const { data: image } = tex.image;
    const x0 = origin + x * scale;
    const z0 = origin + z * scale;
    if (!crown && Math.min(w, d) >= 5.5) lots.push(x0, z0);
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const a = .5 * w * scale;
    const b = .5 * d * scale;
    // On the six-metre grid a narrow cypress can fall between four
    // texels. Integrate its rounded canopy over the nearest cell.
    const padding = crown ? .84 : 0;
    const du = Math.abs(a * c) + Math.abs(b * s) + padding;
    const dv = Math.abs(a * s) + Math.abs(b * c) + padding;
    const y = Math.min(255, 5 * h);
    for (let j = Math.max(0, Math.ceil(z0 - dv)); j < n && j <= z0 + dv; j += 1) {
      for (let i = Math.max(0, Math.ceil(x0 - du)); i < n && i <= x0 + du; i += 1) {
        const u = Math.abs((i - x0) * c - (j - z0) * s);
        const v = Math.abs((i - x0) * s + (j - z0) * c);
        const k = (j * n + i) * 4 + 3;
        if (crown) {
          const radius = (u / (a + padding)) ** 2 + (v / (b + padding)) ** 2;
          if (radius < 1) image[k] = Math.max(image[k], y * Math.sqrt(1 - radius));
        } else if (u <= a && v <= b) {
          image[k] = Math.max(image[k], y);
        }
      }
    }
  }
  const field = (x, z, size) => mark(x, z, size, false, true);
  const paths = () => {
    fieldPaths(pixels, n, lots);
    lots.length = 0;
  };
  return { mark, height, tex, field, paths };
}

// 只依宅地尺度調整屋體。沿坡面排瓦，牆面分成門廊、窗洞、過樑及紅色矮牆。
export function streetside(mats, plan) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (shader) => {
    const vary = 'varying vec3 vHouse, vWard; varying vec4 vWall, vBlock; varying vec2 vAspect;\n';
    shader.uniforms.chipped = { value: mats?.plaster?.map ?? null };
    shader.uniforms.chisel = { value: mats?.ashlar?.map ?? null };
    shader.uniforms.shutters = { value: mats?.wood?.map ?? null };
    shader.uniforms.limeNormal = { value: mats?.plaster?.normalMap ?? null };
    shader.vertexShader = 'attribute vec3 roofJoints;\n' + exposure + vary + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vRidge = roofJoints * vec3(span,span,slope);
      vSpray = sprayAt(instanceMatrix[3].xz,normalize(mat3(instanceMatrix)*normal));
      vHouse = position;
      float ix = length(instanceMatrix[0].xyz);
      float iz = length(instanceMatrix[2].xyz);
      bool sideWall = normal.y < .01 && abs(normal.x) > abs(normal.z);
      float width = sideWall ? iz : ix;
      float depth = sideWall ? ix : iz;
      vWall = vec4(normal.y, width, length(instanceMatrix[1].xyz), depth);
      // A full ridge closes with a vertical end. Both LODs carry the same
      // distances to its sloping edges and a zero-to-one height in vRidge.
      if (normal.y == 0. && roofJoints.z > 90.) {
        vWall.x = -2.;
        vRidge.z = step(.841, position.y);
      }
      vBlock.xy = fract(instanceMatrix[3].xz * vec2(.361,.812));
      vBlock.z = abs(normal.z) > abs(normal.x) ? position.x*sign(normal.z) : -position.z*sign(normal.x);
      // 正面才能有入口，女兒牆後的頂層僅留窗與通氣口。
      vBlock.w = step(0.,instanceColor.r)*(1.+step(.99,normal.z));
      if (normal.y > .9999 && instanceColor.r > 0. && instanceColor.g < 0.) {
        // Use the strips left vacant by dryingFrame and the narrow roofs
        // without a timber frame. Keep the parapet coping clear.
        float frame = fract(vBlock.x*8.31+vBlock.y*5.57);
        if (position.y < .864 && min(ix,iz) > 5.9 && (frame < .209 || (min(ix,iz) < 9.49 && frame > .82))) {
          vBlock.w = -1.;
        }
      }
      // Same street and side as the near joinery. The playable sea market
      // keeps its existing openings, stairs and obstacle shapes.
      vec2 plan = instanceMatrix[3].xz;
      bool market = plan.x >= 162. && plan.x <= 304. && plan.y >= 6210. && plan.y <= 6352.;
      float side = sideWall ? (normal.x>0. ? 1. : 3.) : (normal.z>0. ? 0. : 2.);
      float custom = .53*sin(plan.x*.013+plan.y*.007)+.47*cos(plan.y*.019-plan.x*.005);
      vAspect = market ? vec2(0.) : vec2(custom,side);
      // 地方土源沿低地延伸。街坊共享一批灰漿與瓦土，單戶修補時才混入少量別色。
      // 全部取自同一個屋基，切換遠近屋架和觀看方向都不會跳色。
      float bed = .57*sin(dot(plan,vec2(.0081,-.0052))+2.6*custom)
        + .43*cos(dot(plan,vec2(.0042,.0157))-custom);
      float salt = sin(dot(plan,vec2(.023,.017))+1.7*bed+1.3*custom);
      float age = fract(dot(vBlock.xy,vec2(13.21,8.71)));
      vWard.x = 1.-smoothstep(1750.,2400.,length(plan)+116.*bed);
      vWard.y = smoothstep(-.64,.73,.76*bed+.32*salt+.47*(age-.5));
      vWard.z = smoothstep(-.48,.74,.54*custom-.35*bed+.31*salt+.51*(vBlock.x-.5));
      if (market) vWard.yz = vec2(.5);
      vColor.rgb = abs(vColor.rgb);
      // 沿用街區原有的底色。每棟的燒成深淺與單面換瓦的色差留在頂點，
      // 遠景讀不到單片瓦時仍分得出屋面，近遠兩套屋架不會換色。
      if (normal.y > .01 && normal.y < .9999) {
        float firing = smoothstep(.04,.96,fract(dot(vBlock.xy,vec2(2.49,1.72))));
        float batch = fract(dot(vBlock.xy,vec2(7.57,9.39)));
        vec3 baked = mix(vec3(.77,.61,.59),vec3(1.21,1.41,1.34),firing);
        float flankTone = dot(normal.xz, vBlock.xy-.5);
        baked *= .887+.21*batch+.19*flankTone;
        // Keep darker fired reds and paler, salted tiles in related groups
        // of roofs. The district tint is shared across the whole slope.
        float clay = firing + .43*vAspect.x;
        baked *= mix(vec3(1.),vec3(.64,.61,.67),1.-smoothstep(-.17,.22,clay));
        baked *= mix(vec3(1.),vec3(.87,1.12,1.26),smoothstep(.87,1.29,clay));
        vColor.rgb *= baked + vec3(.036,.069,.081)*vSpray;
      }
    `);
    shader.fragmentShader = limework + ashlarCourses + sillWash + vary + 'uniform sampler2D chipped, limeNormal, chisel, shutters;\n'
      + interior + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float vDistrict = vWard.x;
      vec2 surfaceSlope = vec2(0.);
      vec2 seed = vBlock.xy;
      float edge = min(.5-abs(vHouse.z),.5-abs(vHouse.x));
      if (vWall.x < -1.) {
        // The gable belongs to the attic. Do not run an extra storey of
        // windows through the timber plate at the top of the wall.
        vec2 metric = vec2(vBlock.z,vHouse.y)*vWall.yz;
        float endGrain = texture2D(chipped,metric*.29+seed).r;
        float rise = vRidge.z;
        float side = min(vRidge.x,vRidge.y);
        float u = abs(vRidge.x-vRidge.y)*.5;
        float filterX = min(.65,fwidth(u)*.57);
        float filterY = min(.42,fwidth(rise)*.57);
        float boards = smoothstep(.31,.72,seed.x+.29*vAspect.x);
        vec3 infill = mix(vec3(.57,.464,.338),vec3(.249,.127,.066),boards);
        float slat = 1.-smoothstep(.028,.054+filterX,abs(fract(metric.x*3.4)-.5));
        infill *= 1.-.43*boards*slat*(1.-smoothstep(.025,.17,filterX));
        float verge = 1.-smoothstep(.13,.29+filterX,side);
        float beam = 1.-smoothstep(.071,.144+filterY,rise);
        float vent = (1.-smoothstep(.29-filterX,.35+filterX,u))*
          (1.-smoothstep(.092-filterY,.143+filterY,abs(rise-.423)));
        float king = 1.-smoothstep(.056,.093+filterX,u);
        float truss = max(max(beam,verge),king*boards);
        diffuseColor.rgb = mix(infill*(1.-.91*vent),vec3(.103,.052,.027),truss)
          *(.48+1.87*endGrain)*(1.-.47*verge);
      } else if (vWall.x < .01) {
        float hue = fract(dot(seed,vec2(2.49,1.72)));
        vec2 dims = vWall.yz;
        vec2 metric = vec2(vBlock.z,vHouse.y)*dims;
        float family = fract(dot(seed,vec2(18.07,7.51)));
        float service = step(1.5,vAspect.y)*(1.-step(2.5,vAspect.y)*step(.67,seed.x));
        float pitchWidth = 3.34+seed.y*2.68+2.31*service-.51*vAspect.x;
        vec2 cells = max(vec2(1.),floor(dims/vec2(pitchWidth,4.96+hue*1.51)+.58));
        float sunk = min(1.21,.22*dims.y)*step(.5,vBlock.w);
        float storeys = max(.001,metric.y-sunk)/(.84*dims.y-sunk);
        // Use the same old and rebuilt bay counts as the 3D joinery.
        // Differentiate the continuous wall before changing the upper span.
        vec2 face = vec2(vBlock.z+.5, storeys);
        vec2 wallPixel = fwidth(face);
        float row = floor(storeys*cells.y);
        float craft = fract(.271*vAspect.y + 4.97*seed.x + 9.73*seed.y);
        float local = sign(abs(vAspect.x));
        float rebuilt = local*step(.5,vBlock.w)*step(10.5,dims.x)*step(2.,cells.y);
        float last = rebuilt*step(cells.y-1.,row)*(1.-step(cells.y,row));
        float gallery = last*(1.-step(1.5,vAspect.y))*(1.-step(.31+.2*vAspect.x,family));
        float closer = max(gallery,(1.-service)*step(.63,craft));
        float wider = step(3.,cells.x)*(1.-step(.43,craft));
        cells.x = mix(cells.x,mix(cells.x-wider,min(cells.x+1.,floor(dims.x/2.95)),closer),last);
        vec2 plane = face*cells;
        vec2 uv = fract(plane);
        // The upper storey can have a different bay count. Fade marks
        // before changing cells, using the wall grid before sill shifts.
        float drainEnd = smoothstep(.0,.153,uv.y);
        float w = clamp(wallPixel.x*cells.x*.61,.0016,.23);
        float h = clamp(wallPixel.y*cells.y*.61,.0016,.23);
        float entry = floor(cells.x*(.23+family*.54));
        float door = step(1.5,vBlock.w)*(1.-step(.6,abs(floor(plane.x)-entry)+floor(plane.y)));
        float course = mix(.317,.175+.354*craft,local);
        float bay = fract(dot(floor(plane),vec2(course,.743)) + seed.x + .237*vAspect.y);
        float store = step(plane.y,1.)*(1.-door)*step(.5,vBlock.w);
        float endBay = seed.y > .5 ? cells.x-1. : 0.;
        float stair = rebuilt*(1.-gallery-door)*(1.-step(.53,craft))*step(3.,cells.x)
          *(1.-step(.5,abs(floor(plane.x)-endBay)));
        float slitWindow = max(stair,max(store*step(.4,family),service*(1.-step(.71,bay))));
        float radius = mix(.108+.076*seed.x,.073,slitWindow);
        radius = mix(radius,clamp(cells.x*.98/dims.x,.147,.231),door);
        float top = mix(.133+.096*seed.y,.087,slitWindow)+.024*door;
        float upstairs = (1.-store)*(1.-door);
        float paired = upstairs * (1.-step(.43,family))*step(.19,bay)*(1.-slitWindow)*(1.-gallery);
        float slender = upstairs * step(.66,family)*(1.-step(.78,bay))*(1.-slitWindow);
        radius = mix(radius,.241+.041*seed.x,paired)*(1.-.28*slender);
        top = mix(top,min(.226,top*1.12),slender)*(1.-.09*paired);
        float galleryEnd = 1.-step(1.,min(plane.x,cells.x-plane.x));
        float clearance = .5-(.023*dims.x+.12)*cells.x/dims.x;
        radius = mix(radius,min(.354+.032*seed.x,mix(.5,clearance,galleryEnd)),gallery);
        top = mix(top,.307,gallery);
        // Set-out is shared with the projecting joinery. Take derivatives
        // before the shift, so an irregular bay cannot blur the next one.
        uv.x -= (1.-door-gallery)*((bay-.5)*.137+(family-.5)*.046);
        uv.y -= slitWindow*.082+(1.-door-gallery)*(bay-.5)*.053-.236*stair;
        vec2 hole = abs(uv-.5);
        float span = 1.-smoothstep(radius+.047,radius+.052+w,hole.x);
        float occupied = max(door+gallery,step(.08+.17*store+.29*service,bay));
        float lip = hole.y*(1.-door*step(uv.y,.5));
        float aperture = occupied*(1.-smoothstep(radius-w,radius+w,hole.x))*(1.-smoothstep(top-h,top+h,lip));
        float mullion = .097*cells.x/dims.x;
        aperture *= 1.-paired*(1.-smoothstep(mullion-.54*w,mullion+w,hole.x));
        float distanceToWall = length(vViewPosition);
        float close = 1.-smoothstep(80.,232.,distanceToWall);
        vec2 shift = vec2(0.);
        float gap = 0.;
        float board = 0.;
        float bar = 0.;
        float shut = max(door,step(.64,bay))*(1.-gallery);
        // hearth 的窗光邊緣隨窗洞收斂，百葉閉合時僅讓板縫漏出燈光。
        float pane = aperture;
        vec3 inside = vec3(.019,.012,.008);
        float lintel = occupied*(1.-smoothstep(.12,.46,length(hole*vec2(1.21,.98))));
        if (close>.001) {
          vec3 eye = normalize(vViewPosition);
          vec2 sight = vec2(dot(eye,vTileAxis),dot(eye,cross(vNormal,vTileAxis)));
          shift = .195*sight/max(.22,dot(eye,vNormal));
          vec2 cellSize = vec2(dims.x,.84*dims.y-sunk)/cells;
          vec2 cut = uv-.5-shift/cellSize;
          gap = min(radius-abs(cut.x),top-mix(abs(cut.y),cut.y,door));
          board = 1.-smoothstep(.0,.067+w*4.,abs(fract(cut.x*13.+.5)-.5));
          bar = 1.-smoothstep(.009,.014+h,abs(abs(cut.y)-.132));
          float slit = (.028+.49*board*board)*(1.-bar*.8);
          float flame = (.41+.58*smoothstep(.01,.167,gap))*(1.-.21*cut.y);
          pane *= mix(1.,mix(flame,slit,shut)*smoothstep(-w,w,gap),close);
          lintel *= 1.-close*shut*.85;
          float nearEye = 1.-smoothstep(32.,94.,length(vViewPosition));
          if (shut<.5 && aperture>.001 && gap>-w && nearEye>.001 && slitWindow<.5) {
            float familyRoom = fract(bay*.723+family*.42+seed.y*.517);
            float pixel = max(w*cellSize.x,h*cellSize.y);
            vec4 chamber = throughWall((uv-.5)*cellSize,-shift/.195,cellSize,
              vec2(radius,top)*cellSize,familyRoom,pixel);
            inside = mix(inside,chamber.rgb,nearEye);
            pane *= mix(1.,chamber.a,nearEye);
          }
        }
        float grain = texture2D(chipped,metric*.21+seed).r;
        float mortar = texture2D(chipped,metric*vec2(.087,.32)+seed.yx).g;
        float trails = texture2D(chipped,metric*vec2(1.1,.237)+seed).r;
        float splash = smoothstep(.12,.55,mortar+trails*.52);
        float roofGap = max(.0,(.84-vHouse.y)*dims.y);
        float sill = 1.-smoothstep(.015,.018+h,abs(uv.y-(.482-top)));
        float jambs = (1.-smoothstep(radius+.014,radius+.021+w,hole.x))
          * (1.-smoothstep(top+.013,top+.022+h,lip));
        vec3 stone = mix(vec3(.72,.637,.508),vec3(.45,.337,.234),seed.x);
        // Lime and local earth in the rendering mix follow the neighbourhood
        // tints already stored on every house. Keep the opening colours separate.
        float limeShare = smoothstep(.24,.74,vColor.g/max(.001,vColor.r));
        stone *= mix(vec3(.92,.746,.582),vec3(1.11,1.12,1.08),limeShare);
        float kiln = smoothstep(.61,.98,hue-.23*vAspect.x);
        stone *= mix(vec3(1.),vec3(.83,.53,.37),kiln);
        stone *= mix(vec3(1.),vec3(.88,.97,1.09),smoothstep(.38,.92,vAspect.x+.26-hue));
        vec3 pigment = mix(vec3(.49,.193,.115),vec3(.58,.392,.248),smoothstep(.28,.67,family));
        pigment = mix(pigment,vec3(.208,.353,.384),smoothstep(.49,.81,vAspect.x+.31*seed.y));
        float trim = 1.-smoothstep(.014,.019+h, abs(fract(plane.y)-.058));
        float beam = 1.-smoothstep(.017,.022+h, abs(uv.y-(.524+top)));
        float shop = fract(dot(seed,vec2(5.61,2.95)));
        // Added storeys retain their older, darker masonry below the beam.
        // Keep the change in finish visible as individual windows recede.
        float refit = fract(dot(seed,vec2(4.97,9.73)));
        float lifted = step(2.,cells.y) * smoothstep(.29,.66,refit);
        float oldLine = cells.y-1.-floor(shop*.53*(cells.y-1.))+.062;
        float breakAt = plane.y-oldLine+.021*(trails-grain)+.037*(mortar-.26);
        float later = lifted*smoothstep(-.012-h,.012+h,breakAt);
        float chase = lifted*(1.-smoothstep(.01,.033+h,abs(breakAt)));
        vec3 ochre = mix(vec3(1.06,.89,.75),vec3(.91,.974,1.08),shop);
        stone *= mix(ochre,vec3(.96,.64,.48),smoothstep(.80,.95,family)*.81);
        stone *= clamp(.157+1.78*grain+.8*mortar+.62*trails,.34,1.49);
        // Irregular lime patches over an older earth or mineral wash. Broad
        // changes in exposure survive the loss of fine plaster at a distance.
        vec2 lye = texture2D(chipped,metric*vec2(.054,.078)+seed.yx).rg;
        float saltBloom = smoothstep(.191,.317,.54*lye.g+.46*mortar+.057*service);
        float plinth = .25+.68*smoothstep(.16,.79,refit);
        float paint = 1.-smoothstep(plinth-.042-h,plinth+.019+h,plane.y+.17*(trails-lye.r));
        paint *= smoothstep(.32,.75,hue+.19*vAspect.x)*(.93-.51*saltBloom);
        stone *= mix(vec3(1.),pigment,paint);
        stone *= mix(vec3(.71,.55,.43),vec3(1.),smoothstep(.07,1.65,metric.y+splash*.69));
        stone *= 1.-.64*close*jambs*occupied;
        stone += vec3(.25,.195,.146)*close*sill*span*(1.-door)*occupied;
        stone *= 1.-(.59-.23*trails)*(1.-smoothstep(.04,1.35,roofGap));
        float paintLeft = smoothstep(.087,.249,grain*.45+mortar*.36+trails*.19+.19*family);
        stone *= mix(vec3(1.),pigment,trim*(.09+.85*step(.74,seed.y))*paintLeft);
        stone *= mix(vec3(1.),vec3(.79,.731,.653),lifted-later);
        stone = mix(stone,vec3(.68,.59,.49)*(.71+grain),.28*later);
        stone *= 1.-chase*.51;
        // A later upper floor sometimes retains the whole lower storey's
        // mineral wash. Carry the finish around the corner, not per window.
        float oxide = shop-.28*vAspect.x;
        vec3 wash = mix(vec3(.72,.367,.243),vec3(.46,.604,.598),step(.56,oxide));
        float intact = smoothstep(.27,.55,abs(oxide-.56))*(1.-.42*saltBloom);
        float lower = 1.-smoothstep(.94-h,1.06+h,plane.y+.15*(lye.r-trails));
        stone *= mix(vec3(1.),wash,local*intact*mix(lower,later,step(.64,refit)));
        // The recessed stair pier finishes just below an open gallery.
        float pier = stair*(1.-smoothstep(.40,.5+w,hole.x));
        stone *= 1.-pier*vec3(.22,.264,.279);
        float runoff = 1.-smoothstep(.083,.214,.46*lye.r+.24*trails+.3*grain);
        float streak = 1.-smoothstep(.12,.32,abs(hole.x-radius));
        float hanging = occupied*streak*(1.-smoothstep(.26,.44,uv.y))*drainEnd;
        stone *= 1.-vec3(.24,.28,.32)*runoff*(.46+service*.34+.31*hanging);
        stone = mix(stone,vec3(.54,.47,.39),saltBloom*(.088+.13*later));
        stone *= (1.-.72*beam*span*occupied)*(1.-.68*smoothstep(.75,.84,vHouse.y));
        stone *= .31+.69*smoothstep(.02,.32,vHouse.y);
        vec3 reflected = mix(vec3(.022,.016,.011),stone*.31,
          smoothstep(.18,.91,1.-uv.y)*(.49+.43*bay));
        float reed = fract(seed.x*3.68+.33*row+bay*2.17);
        vec3 closedWood = mix(vec3(.193,.11,.058),vec3(.077,.147,.136),step(.71,family));
        closedWood = mix(closedWood,vec3(.443,.337,.215),smoothstep(.56,.84,reed));
        vec3 opening = mix(reflected,closedWood*(.71+.41*shop),shut);
        vec3 slats = vec3(.26,.24,.217)*(.72+.57*bay);
        if (close>.001) {
          float base = 1.-smoothstep(.04,.14,metric.y-min(2.32,dims.y*.173));
          vec2 dx = dFdx(metric), dy = dFdy(metric);
          vec3 block = laidStone(metric/4.3+seed,(abs(dx)+abs(dy))/4.3);
          vec3 exposed = textureGrad(chisel,block.xy,dx/4.3,dy/4.3).rgb*block.z;
          // 鹽霧使臨海屋舍底部、牆角和窗臺下方的石灰層先剝落。
          float above = max(.0,metric.y-sunk);
          float corner = 1.-smoothstep(.01,.87, (.477-abs(vBlock.z))*dims.x);
          float leaks = texture2D(chipped,metric*vec2(.58,.053)+seed).r;
          float streaks = texture2D(shutters,metric.yx*vec2(.19,.87)+seed).g;
          float lime = grain*.41 + mortar*.33 + trails*.17 + leaks*.09;
          float damp = 1.-smoothstep(.48,2.89,above-.68*splash);
          float erosion = smoothstep(.047,.142,.245-lime+.043*corner+.071*damp);
          float wet = smoothstep(.27,.47,leaks*.47+streaks*.62+trails*.26);
          float rim = (1.-smoothstep(.022,.12,abs(hole.x-radius)))*occupied;
          vec2 bayScale = vec2(dims.x,.84*dims.y-sunk)/cells;
          vec2 under = (uv-vec2(.5,.482-top))*bayScale;
          float run = sillStreak(under, (radius+.027)*bayScale.x, wet, trails);
          float drip = (1.-door)*occupied*run*drainEnd;
          float wideRun = rim*smoothstep(.13,.45,lip)*(1.-step(.5,uv.y))*drainEnd;
          float age = clamp(.81-.63*family+.24*lifted-.41*later+.14*vSpray,.16,.98);
          stone *= mix(vec3(1.),vec3(.41,.33,.28),age*wet*(.64*damp+.48*drip+.37*corner));
          stone *= 1.-(.36*wideRun+.17*damp)*wet;
          float fineWall = 1.-smoothstep(29.,76.,length(vViewPosition));
          // Lifted lime reveals individual stones. Vary the drips by bay and
          // taper them to zero before reaching the next opening below.
          float rain = drip*(.23+.54*age)*(.56+.44*bay);
          float waterMark = above-.67-.94*leaks-.76*mortar+.46*trails;
          float rising = 1.-smoothstep(-.46,.39,waterMark);
          float salt = 1.-smoothstep(.021,.182,abs(waterMark));
          float trace = (1.-smoothstep(.01,.33,corner))*.52+.48;
          float scratch = .58*grain+.31*leaks+.11*trails;
          float injury = (.264-scratch)*4.+.34*corner+.24*damp+.32*rain+.36*salt;
          float chippedArea = smoothstep(.43,.61,injury)*(.27+.73*age);
          float flake = 1.-smoothstep(.004,.095,abs(injury-.51));
          // Lime peels in broad fields around filled-in masonry, with
          // chipped arrises and salt concentrated on the lower courses.
          float damage = .57*age+.27*corner+.36*damp+.64*(.27-mortar)
            +.88*(.26-trails)+.49*(.27-leaks)+.19*drip+.26*chase;
          float loss = smoothstep(.74,.88,damage);
          float wear = max(loss,max(erosion*(.42*age+.51*damp+.16*corner),fineWall*chippedArea));
          float render = textureSize(chipped,0).x>128 ? fineWall :
            1.-smoothstep(10.,24.,length(vViewPosition));
          vec2 lift = vec2(0.);
          if (render>.001) {
            vec2 relative = mix(under,vec2(under.x,above),door);
            float footprint = max(w*bayScale.x,h*bayScale.y);
            vec4 history = limeHistory(relative,radius*bayScale.x+.13,door,above,
              fract(bay*6.43+seed.y),vec3(grain,mortar+.02,trails),footprint);
            float plaster = occupied*render*(1.-jambs)*(1.-base)*mix(drainEnd,1.,door);
            stone = mix(stone,limeColor(stone,history,grain),plaster);
            lift = limeSlope(history,dx,dy)*plaster;
            wear = mix(wear,max(wear*(1.-history.y),history.x),plaster);
          }
          vec3 rubble = stone*exposed*vec3(1.34,1.24,1.06);
          stone = mix(stone,rubble,close*clamp(max(base,wear),.0,1.));
          stone *= 1.-.29*close*loss*(1.-loss)*4.;
          stone *= 1.-fineWall*(vec3(.82,.94,1.)*rain+vec3(.23,.21,.17)*rising);
          stone += fineWall*(salt*trace+.43*flake)*vec3(.088,.078,.062)*(.6+.9*age);

          stone *= .76+.24*smoothstep(.03,.84,above);
          // 門楣的窄陰影和受水洗的灰泥邊，落在窗洞外。
          // The wet patch begins under the sill and bleeds into lime.
          // It must not resemble the hard rectangular shadow of a shutter.
          float fall = max(.0,-under.y);
          float side = abs(under.x)+(trails-.26)*.42-radius*bayScale.x;
          float apron = smoothstep(.03,.18,fall)*drainEnd
            *(1.-smoothstep(.0,.39+.61*wet,fall+.41*(leaks-.26)))
            *(1.-smoothstep(-.12,.21+fall*.22,side));
          float deposit = smoothstep(.16,.4,leaks*.47 + mortar*.39 + trails*.31);
          stone *= 1.-close*occupied*apron*(1.-door)*(.085+.16*deposit);
          stone *= 1.-.16*close*occupied*span*(1.-smoothstep(.01,.145,abs(uv.y-.49-top)));
          surfaceSlope = (texture2D(limeNormal,metric*.21+seed).rg*2.-1.)
            * ((.88+.74*wear+.42*fineWall*flake)*close*(1.-aperture))+lift;
          float depth = smoothstep(-w,w,gap);
          vec3 boards = texture2D(shutters,(metric.yx-shift.yx)*.51+seed).rgb;
          vec3 timber = boards*vec3(.96,.58,.37)*(1.-.51*board)*(1.-.43*bar);
          vec3 room = mix(inside,timber,shut);
          vec3 reveal = stone*(.43+.58*smoothstep(.0,.09,-gap));
          room *= .38+.62*smoothstep(0.,.059,gap);
          opening = mix(opening,mix(reveal,room,depth),close);
          slats = mix(slats,boards*(1.-.65*bar)*(1.-.33*board),close);
        }
        // A shaded gallery catches bounce light from the wall beneath its
        // railing. Its timber posts continue with the facade in the far LOD.
        opening += gallery * vec3(.086,.062,.038) * (.61+.75*bay)
          * (1.-smoothstep(.21,.84,uv.y));
        // Keep the shutters and projecting balcony sills readable after the
        // timber instances retire. Fade by bay footprint at oblique angles.
        float middle = smoothstep(69.,108.,distanceToWall)*(1.-smoothstep(.087,.214,max(w,h)));
        if (middle>.001) {
          float panel = smoothstep(radius+.007,radius+.022+w,hole.x)
            *(1.-smoothstep(radius*1.87-w,radius*1.87+w,hole.x));
          panel *= occupied*(1.-shut)*(1.-slitWindow)*(1.-paired)*(1.-gallery)*step(.25,bay)
            *(1.-smoothstep(top-h,top+h,lip))*middle;
          vec3 faded = mix(vec3(.95,.52,.26),vec3(.38,.61,.59),step(.71,family));
          stone = mix(stone,slats*faded,panel);
          // Replace the rolled screen with its projected shade as the
          // window recess recedes. Keep the mullion and door untouched.
          float roll = .5+top*(1.-1.83*smoothstep(.41,.89,reed));
          float veil = smoothstep(roll-h,roll+h,uv.y)*(1.-shut)*(1.-door)*(1.-slitWindow);
          opening = mix(opening,vec3(.286,.209,.138)*(.8+.54*shop),veil*middle);
          float balcony = step(.5,vBlock.w)*step(14.,dims.x)*step(.3,seed.x)*(1.-gallery)*(1.-slitWindow)
            *step(.25,bay)*(1.-step(.61,bay))*step(1.,plane.y)*(1.-step(2.,plane.y));
          float spread = 1.-smoothstep(radius+.08-w,radius+.11+w,hole.x);
          float apron = 1.-smoothstep(.049,.122+h,abs(uv.y+top-.412));
          stone *= 1.-.61*middle*balcony*spread*apron;
          stone = mix(stone,vec3(.34,.227,.151),middle*balcony*spread*sill);
          float rail = 1.-smoothstep(.012,.033+h,abs(uv.y-.393));
          float posts = 1.-smoothstep(.011,.031+w,min(hole.x,abs(hole.x-.6*radius)));
          float timber = max(rail,posts*(1.-step(.393,uv.y)));
          opening = mix(opening,vec3(.25,.136,.071),middle*gallery*timber);
        }
        // Below a few pixels per window, preserve mean coverage instead of
        // sampling the dark room at the centre of each repeating opening.
        float average = 4.*radius*top*(.86-.28*service);
        aperture = mix(aperture,average,smoothstep(.108,.23,max(w,h)));
        diffuseColor.rgb = mix(stone,opening,aperture)*(.734+.367*seed.y);
        vec3 renderTone = mix(vec3(.72,.62,.54),vec3(1.12,1.16,1.19),vWard.y);
        diffuseColor.rgb *= mix(renderTone,vec3(1.),aperture*.81);
        if (edge < .016 && vHouse.y > .799) {
          float line = smoothstep(.82,.824,vHouse.y);
          float ends = smoothstep(.28,.38,abs(fract(metric.x*1.72)-.5));
          diffuseColor.rgb = mix(vec3(.082,.036,.017)*(.6+.76*ends),vec3(.51,.413,.302),line)
            *(.53+1.65*grain);
        }
      } else {
        vec2 metric = vHouse.xz * vWall.yw;
        float weather = texture2D(chipped,metric*.068+seed).g;
        float tarnish = texture2D(chipped,metric*.354+seed).r;
        diffuseColor.rgb *= clamp(.59+1.06*weather+.68*tarnish,.53,1.61);
        if (vWall.x < .9999) {
          vec4 tile = texture2D(claySheet,vTileUv);
          surfaceSlope = (tile.ba*2.-1.)*.82;
          diffuseColor.rgb *= firedClay(tile);
          // 頂脊和斜脊的覆瓦高於板瓦，沿兩側收口。按像素投影寬度淡出細縫。
          float ridge = min(vRidge.x,min(vRidge.y,vRidge.z));
          float filterSize = fwidth(ridge);
          float band = (1.-smoothstep(.19,.42,filterSize));
          float roll = (1.-smoothstep(.057,.144+filterSize,ridge))*band;
          float seam = (1.-smoothstep(.026,.084+filterSize,abs(ridge-.149)))*band;
          vec2 slope = vRidge.z<min(vRidge.x,vRidge.y) ? vec2(0.,-.88)
            : vec2(vRidge.x<vRidge.y ? .68 : -.68,-.53);
          surfaceSlope = mix(surfaceSlope,slope*smoothstep(.012,.118,ridge),roll);
          float joints = abs(fract((metric.x + .83*metric.y)*2.13)-.5);
          diffuseColor.rgb *= 1.-.39*seam-.34*roll*(1.-smoothstep(.016,.082,joints));
          float runs = texture2D(chipped,vec2(vTileUv.x*.63,vTileUv.y*.12)+seed).r;
          // Replacement tiles come in small contiguous runs. Use the
          // actual tile grid and soften their outline once subpixel.
          vec2 grid = 8.*vTileUv;
          vec2 footprint = fwidth(grid)*vec2(.42,.47);
          float pixel = max(footprint.x,footprint.y);
          vec2 unit = mix(floor(grid),grid-.5,smoothstep(.12,.47,pixel));
          vec2 area = (unit-seed*vec2(31.,14.)-vec2(7.,3.))*vec2(.092,.16);
          float boundary = max(abs(area.x-.26*(area.y-.5)),abs(area.y)*.81);
          float blur = min(.37,.17*pixel);
          float replaced = smoothstep(.17,.24,seed.y)
            *(1.-smoothstep(.42-blur,.54+blur,boundary+.35*(weather-.23)));
          float repair = replaced*(1.-smoothstep(.61,2.32,pixel));
          vec3 relaid = mix(vec3(.77,.68,.65),vec3(1.23,1.32,1.31),smoothstep(.23,.72,seed.x));
          diffuseColor.rgb *= mix(vec3(1.),relaid,repair);
          float drip = 1.-smoothstep(.842,.879,vHouse.y+.022*(tarnish-.2));
          diffuseColor.rgb *= (.81+.29*smoothstep(.84,.99,vHouse.y))*
            clamp(.72+1.21*runs+.39*weather,.53,1.43)*(1.-.32*drip);
        } else {
          // Neighbouring terraces use different cuts and bond directions.
          // Repairs reuse the slab grid, fading before the joints alias.
          vec2 course = seed.x < .51 ? metric : metric.yx;
          vec2 slab = course*vec2(.81+.29*seed.y,1.14+.51*seed.x)+seed;
          float row = floor(slab.y+.5);
          float run = fract(row*.427+seed.x);
          slab.x = slab.x*(.78+.49*run)+.5*mod(row,2.)+.19*run;
          vec2 joints = abs(fract(slab)-.5);
          float footprint = max(fwidth(course.x),fwidth(course.y));
          float joint = 1.-smoothstep(.004,.014+min(.09,footprint),min(joints.x,joints.y));
          float detail = 1.-smoothstep(.16,.64,footprint);
          vec2 piece = floor(slab+.5);
          float cut = fract(dot(piece,vec2(.3461,.5973))+seed.y);
          vec2 area = abs(piece/(vWall.y+vWall.w)-.38*(seed-.5));
          float relaidArea = 1.-smoothstep(.079,.104,max(area.x,.72*area.y)+.023*cut);
          float resolved = detail*(1.-smoothstep(.13,.52,footprint));
          diffuseColor.rgb *= 1.+resolved*(.23*(cut-.5)+relaidArea*(.54*seed.x-.34));
          diffuseColor.rgb *= 1.-.57*(1.-smoothstep(.014,.119,edge));
          // Some households have bedded over the old flags with an
          // earth-and-lime coat. The edge and repaired joints wear first.
          float wash = smoothstep(.45,.69,fract(seed.x*6.73+seed.y*4.82)+.16*vAspect.x);
          float worn = smoothstep(.095,.23,edge+.79*(weather-.24)+.21*(tarnish-.25));
          float coat = wash*worn*(1.-relaidArea*resolved);
          vec3 lime = mix(vec3(.81,.63,.51),vec3(1.14,1.16,1.11),seed.y);
          diffuseColor.rgb *= mix(vec3(1.),lime,coat);
          diffuseColor.rgb *= (.86+.18*smoothstep(.0,.25,edge))*(1.-.24*joint*detail*(1.-.93*coat));
          // Spread one to three lengths of dyed cloth on the existing
          // stone, leaving the other side for access and drainage.
          if (vBlock.w < 0.) {
            vec2 deck = seed.x < .48 ? vHouse.zx : vHouse.xz;
            vec2 size = vec2(.47+.2*seed.y,.187+.24*seed.x);
            float turn = (fract(7.43*seed.x+1.41*seed.y)-.5)*.185;
            deck.y += deck.x*turn;
            vec2 fabric = (deck+(.76-size)*(seed-.5)) / size+.5;
            float rolls = 1.+floor(fract(5.3*seed.y)*3.);
            vec2 lane = fabric*vec2(1.,rolls);
            vec2 pixel = clamp(fwidth(lane)*.57,vec2(.001),vec2(.48));
            vec2 edgeUV = abs(vec2(fabric.x,fract(lane.y))-.5);
            vec2 coverage = 1.-smoothstep(vec2(.49,.445)-pixel,vec2(.49,.445)+pixel,edgeUV);
            float inside = 1.-smoothstep(.49-pixel.y/rolls,.49+pixel.y/rolls,abs(fabric.y-.5));
            float pattern = 1.-smoothstep(.007,.025+pixel.x,abs(edgeUV.x-.381));
            float dye = fract(3.12*seed.x+6.81*seed.y+.217*floor(lane.y));
            vec3 fabricTint = mix(vec3(.43,.106,.062),vec3(.083,.197,.221),step(.45,dye));
            fabricTint = mix(fabricTint,vec3(.82,.55,.28),step(.76,dye));
            float relief = (.73+weather+.56*tarnish)*(1.-.48*pattern);
            float visible = 1.-smoothstep(.13,.48,max(pixel.x,pixel.y));
            diffuseColor.rgb = mix(diffuseColor.rgb,fabricTint*relief,inside*coverage.x*coverage.y*visible);
          }
          // Rain carries lime to the lower corner of the parapet. Preserve
          // the dark line cast by the rim when the distant LOD loses it.
          vec2 drain = (.5-sign(seed-.5)*vHouse.xz)*vWall.yw;
          float damp = 1.-smoothstep(.22,2.8,length(drain)+1.4*(weather-.19));
          diffuseColor.rgb *= 1.-damp*vec3(.44,.37,.32);
          #if NUM_DIR_LIGHTS > 0
            vec3 sun = directionalLights[0].direction;
            vec2 azimuth = -vec2(dot(sun,cross(vNormal,vTileAxis)),dot(sun,vTileAxis));
            float altitude = dot(vNormal,sun);
            vec2 ray = abs(metric+azimuth*(.033*vWall.z/max(.15,altitude)))-.468*vWall.yw;
            float penumbra = .09+footprint*.58;
            float shade = smoothstep(-penumbra,penumbra,max(ray.x,ray.y));
            diffuseColor.rgb *= 1.-.43*shade*smoothstep(.06,.23,altitude)
              *smoothstep(.12,1.5,directionalLights[0].color.r);
          #endif
          if (vHouse.y > .864) {
            vec2 lengthwise = (.5-abs(vHouse.xz))*vWall.yw;
            float cap = lengthwise.x < lengthwise.y ? metric.y : metric.x;
            float coping = cap*(.75+.56*seed.y)+seed.x;
            float tone = fract(floor(coping)*.713+seed.y);
            float split = 1.-smoothstep(.0,.017+min(.12,footprint),abs(fract(coping+.5)-.5));
            diffuseColor.rgb = vec3(.71,.61,.46)*(.71+.94*tarnish)
              *(.88+.21*tone)*(1.-.49*split*detail);
          }
        }
        float neutral = dot(diffuseColor.rgb,vec3(.34,.51,.15));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(neutral),.18);
      }
      if (vWall.x > .8) {
        float wash = texture2D(chipped,vHouse.xz * 4. + seed).g;
        float patina = texture2D(chipped,vHouse.xz * 1.1 + seed).g;
        vec3 kiln = diffuseColor.rgb * vec3(.67,.72,.65);
        if (vWall.x < .9999) kiln *= vec3(.91,.95,.91);
        diffuseColor.rgb = mix(diffuseColor.rgb,kiln*clamp(.34 + 2.06*wash + 1.29*patina,.62,1.45),vDistrict);
        // Keep the differences between sun-bleached limestone, burnt clay
        // and dark roof beds when all the individual tiles share one pixel.
        vec3 chalk = mix(vec3(.63,.53,.41),vec3(1.26,1.29,1.34),vWard.y);
        vec3 clay = mix(vec3(.69,.77,.89),vec3(1.23,1.05,.92),vWard.z);
        diffuseColor.rgb *= mix(clay, chalk, step(.9999,vWall.x));
      }
      diffuseColor.rgb *= 1.09 + vDistrict * .07;
    `).replace('#include <opaque_fragment>', `
      // The sunlit earth around the inner wards ceases to glow at dusk.
      #if NUM_DIR_LIGHTS > 0
        vec3 districtSun = directionalLights[0].color;
        float sunlit = smoothstep(.06,2.81,districtSun.g);
        outgoingLight += vWard.x * diffuseColor.rgb * vec3(.096,.079,.055) * sunlit;
      #endif
      #include <opaque_fragment>
    `);
    tileShader(shader, mats, .84);
    lightFacade(shader, mats?.plaster, plan);
  };
  return mat;
}

// 城牆和柱廊依每個面的公尺尺寸對齊砂岩，同一石作面的色圖與法線共用座標。
export function masonry(mats) {
  const stone = mats?.ashlar;
  const rock = new THREE.MeshLambertMaterial({
    map: stone?.map ?? null, normalMap: stone?.normalMap ?? null,
    normalScale: new THREE.Vector2(.84, .84),
  });
  if (!rock.map) return rock;
  rock.onBeforeCompile = (shader) => {
    const vary = 'varying vec2 vStoneEnd;\n';
    shader.vertexShader = vary + shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vec3 span = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vec2 faceSize = abs(normal.x)>.5 ? span.zy : abs(normal.y)>.5 ? span.xz : span.xy;
      vec2 offset = fract(instanceMatrix[3].xz*vec2(.158,.307));
      vMapUv = uv*faceSize/4.3 + offset;
      #ifdef USE_NORMALMAP
        vNormalMapUv = vMapUv;
      #endif
      vStoneEnd = abs(normal.y)>.5 ? vec2(2.) : span.y*vec2(uv.y,1.-uv.y);
      // Thin pitched cloth uses the same district draw and depth passes.
      if (abs(span.y-${canvasThickness.toFixed(3)}) < .0001) vStoneEnd = -uv-1.;
    `);
    shader.fragmentShader = vary + shader.fragmentShader.replace('#include <map_fragment>', `
      vec3 stoneSample = texture2D(map,vMapUv).rgb * 2.35;
      float pore = dot(stoneSample,vec3(.3,.54,.16));
      float lower = smoothstep(.07,1.88,vStoneEnd.x+.36*pore);
      float upper = smoothstep(.045,.215,vStoneEnd.y);
      if (vStoneEnd.x < 0.) {
        vec2 seam = .5-abs(vStoneEnd+1.5);
        float width = min(.15, fwidth(seam.x));
        float border = 1.-smoothstep(.018-width,.024+width,abs(seam.x-.076));
        float wave = cos(vMapUv.x*31.+.74*sin(3.*vMapUv.y));
        float fold = wave*(1.-smoothstep(.025,.073,fwidth(vMapUv.x)));
        diffuseColor.rgb *= (.77+.24*pore+.13*fold)*(1.-.27*border);
        diffuseColor.rgb *= .68+.32*smoothstep(.0,.082,min(seam.x,seam.y));
      } else {
        diffuseColor.rgb *= clamp(mix(vec3(pore),stoneSample,.31),.08,2.);
        diffuseColor.rgb *= mix(vec3(.47,.38,.28),vec3(1.),lower) * (.75+.25*upper);
      }
    `);
  };
  return rock;
}
