import { lightFacade } from './skylight.js';
import * as THREE from 'three';
import { ashlarCourses, sillWash } from './ashlar.js';
import { exposure, limework } from './limework.js';

// 屋身沿用門窗繪圖的座標。石材、木紋與表面蝕痕以公尺取樣，避免隨窗格拉長。
const maxOpenings = 18;
export const windowDepth = .15;

// Keep one surveyed centre and extent per opening. The facade map, real
// timber frames and evening light sources all read the resulting bay.
// Fractions are relative to a single bay, not the full wall.
export function bayPlan(kind, upper, column, width, height, offset) {
  const paired = column % 2 === 0 ? 1 : -1;
  if (upper && kind === 'gallery') {
    return { width: .665, height: .527, offset: 0, drop: .23 };
  }
  if (kind === 'pairs' || (upper && kind === 'warehouse')) {
    return { width: .255, height: height + .08, offset: paired * .191, drop: .24 };
  }
  if (kind === 'warehouse' || (!upper && kind === 'gallery') || (kind === 'stairs' && paired < 0)) {
    return { width: .183 + width * .4, height: .205, offset, drop: .263 };
  }
  if (kind === 'stairs' || (kind === 'shop' && paired > 0)) {
    return { width: .58, height: .453, offset: .043 * paired, drop: .26 };
  }
  return { width, height, offset, drop: .26 };
}

const varyings = `
  varying vec4 vWall;
  varying vec3 vWallEye;
  varying vec4 vLimeMix;
`;

const wallVertex = `
  mat4 house = modelMatrix * instanceMatrix;
  vSpray = sprayAt(house[3].xz,normalize(mat3(house)*normal));
  vec3 across = abs(normal.x) > .5 ? -normal.x * house[2].xyz
    : (normal.z < 0. ? -house[0].xyz : house[0].xyz);
  vec3 upWall = abs(normal.y) > .5 ? -normal.y * house[2].xyz : house[1].xyz;
  vec3 toStreet = cameraPosition - (house * vec4(transformed, 1.)).xyz;
  vWallEye = vec3(dot(toStreet, normalize(across)), dot(toStreet, normalize(upWall)),
    dot(toStreet, normalize(mat3(house) * normal)));
  vec2 phase = fract(house[3].xz * vec2(.8753,.3943) + normal.xz * .351);
  // Mason batches carry across a lane. An owner's choice of pigment and
  // the sun-facing elevation vary independently within the same quarter.
  vec2 source = house[3].xz;
  float kiln = dot(sin(mat2(.031,.017,-.023,.012)*source),vec2(.14,.13));
  float batch = fract(dot(source,vec2(.2173,.6531)));
  float ochre = smoothstep(.49,1.06,batch+kiln);
  vLimeMix.rgb = mix(vec3(1.05,1.033,1.018),vec3(.924,.747,.563),ochre);
  vLimeMix.rgb *= 1.-.19*smoothstep(.69,1.,phase.y)*(.52+.48*vSpray);
  vLimeMix.w = fract(dot(source,vec2(.837,.223))) + .54*kiln;
  vWall = vec4(length(across), length(upWall), phase);
  vNormalMapUv = uv * vWall.xy * .31 + phase;
`;

const uniforms = `
  uniform vec2 wallGrid;
  uniform vec4 wallOpenings[${maxOpenings}];
  uniform sampler2D lime, wallStone, wallStoneNormal, wallWood, wallWoodNormal;
`;

// 遠處只需畫布與石灰的漫反射、法線。近處用同一扇門窗的邊界計算視差及框邊積灰。
const wallFragment = `
  #include <map_fragment>
  vec2 wallSize = vWall.xy;
  vec2 wallP = vMapUv * wallSize;
  vec2 wallDX = dFdx(wallP), wallDY = dFdy(wallP);
  float wallAA = max(.003, .5 * (length(wallDX) + length(wallDY)));
  float wallRange = length(vViewPosition);
  float wallDetail = 1. - smoothstep(34., 136., wallRange);
  float blind = smoothstep(43., 89., wallRange) * (1.-smoothstep(.44,1.38,wallAA));
  float limeGrain = texture2D(lime, vNormalMapUv).r;
  float corner = min(wallP.x, wallSize.x - wallP.x);
  float damp = 1. - smoothstep(.0, 1.15, wallP.y + (limeGrain - .265) * .71);
  vec3 wallN = texture2D(normalMap, vNormalMapUv).xyz * 2. - 1.;
  wallN.xy *= normalScale;
  float wallRough = .89;
  float renderFace = smoothstep(.064,.39,dot(diffuseColor.rgb,vec3(.31,.56,.13)));
  // The older mineral coat wraps around the entire building. A later
  // storey may be whitewashed or retain a deep earth-red finish.
  float houseType = vLimeMix.w;
  float belt = 1.-344./(384.*wallGrid.y);
  float washLine = (vMapUv.y-belt)*wallSize.y+.21*(limeGrain-.25);
  float topCoat = smoothstep(-wallAA,wallAA+.07,washLine)*step(1.5,wallGrid.y);
  float mineral = smoothstep(.65,.91,houseType);
  float soot = 1.-smoothstep(.13,.32,houseType);
  vec3 pigment = mix(vec3(1.),vec3(.72,.302,.185),mineral*(.59+.41*topCoat));
  pigment *= mix(vec3(1.),vec3(.41,.588,.624),soot*(1.-topCoat));
  diffuseColor.rgb *= mix(vec3(1.),vLimeMix.rgb*pigment,renderFace);
  diffuseColor.rgb *= clamp(.69 + limeGrain * 1.14, .64, 1.3);
  diffuseColor.rgb *= 1. - .33 * damp - .14 * (1. - smoothstep(.0, .14, corner))
    - .18 * smoothstep(.82, 1., vMapUv.y);
  if (wallDetail + blind > .001) {
    vec2 cell = floor(vec2(vMapUv.x, (1. - vMapUv.y) * (384. / 344.)) * wallGrid);
    cell = clamp(cell, vec2(0.), wallGrid - 1.);
    vec4 aperture = wallOpenings[int(cell.y * wallGrid.x + cell.x)];
    vec2 q = (vMapUv - aperture.xy) * wallSize;
    vec2 extent = aperture.zw * wallSize;
    vec2 inset = vec2(extent.x - abs(q.x), min(q.y, extent.y - q.y));
    float edge = min(inset.x, inset.y);
    float inside = smoothstep(-wallAA, wallAA, edge);
    float door = 1. - step(.001, aperture.y);
    // The actual joinery retires around 60 m. A reed blind or a faded
    // board then covers part of the same aperture. Each row inherits a
    // dye lot, while the extent of closure varies independently per bay.
    if (blind > .001 && door < .5) {
      float owner = fract(dot(vWall.zw,vec2(3.33,7.62))+.736*cell.y);
      float code = fract(dot(cell,vec2(.631,.397))+owner*5.18+vWall.w);
      float down = smoothstep(.32-.24*owner,.78,code);
      float seam = max(abs(q.x)-extent.x, extent.y*(1.-down)-q.y);
      float cover = (1.-smoothstep(-wallAA,wallAA,seam))*inside;
      vec3 dye = mix(vec3(.143,.224,.212),vec3(.382,.264,.141),smoothstep(.17,.47,owner));
      dye = mix(dye,vec3(.68,.555,.391),smoothstep(.68,.84,owner));
      float slat = 1.-smoothstep(.01,.034+wallAA,abs(q.y-extent.y*(1.-down)-.09));
      diffuseColor.rgb = mix(diffuseColor.rgb,dye*(.61+.76*limeGrain)*(1.-.52*slat),
        blind*cover*.86);
    }
    if (wallDetail > .001) {
      vec2 brush = wallSize / vec2(768.,384.);
      float lintel = min(inset.x + (10. + door * 8.) * brush.x,
        min(q.y - extent.y, extent.y + 10. * brush.y - q.y));
      float sill = min(inset.x + 10. * brush.x, min(-q.y, 4. * brush.y + q.y));
      float crosspiece = smoothstep(-wallAA, wallAA, lintel);
      float frame = max(crosspiece, smoothstep(-.085 - wallAA, -.075 + wallAA, edge));
      float overhang = max(.0,wallSize.y - wallP.y - .45);
      float eaveShade = .59*exp(-4.2*overhang) + .16*exp(-1.4*overhang);
      float sillShade = smoothstep(-.27,.0,inset.x) * (1. - smoothstep(.0,.16,q.y))
        * exp(-5.7 * abs(q.y + .11)) * (1.-door);

      vec2 streak = vec2(.87, .145);
      float wash = textureGrad(lime, wallP * streak + vWall.zw, wallDX * streak, wallDY * streak).r;
      float runoff = (1. - smoothstep(.02, .23, abs(inset.x) + (wash - .28) * .29))
        * (1. - smoothstep(.0, 1.5, abs(q.y))) * (1. - step(.0, q.y));
      float wet = smoothstep(.145,.372,.74*wash+.26*limeGrain);
      float drip = (1.-door)*sillStreak(q,extent.x+6.*brush.x,wet,limeGrain);
      float damage = .43 * (1. - smoothstep(.0, .32, corner)) + .38 * damp
        + .32 * runoff + .23 * drip + (.3 - limeGrain) * 2.15 + (.27 - wash) * 1.37;
      float spall = smoothstep(.64, .76, damage);
      float footing = 1. - smoothstep(-wallAA, wallAA,
        wallP.y - wallSize.y * .13 + (wash - .27) * .07);
      float stone = max(footing, spall) * (1. - frame);
      vec3 finish = diffuseColor.rgb * clamp(.76 + .9 * wash, .68, 1.2);
      // Uneven repairs at the base of the plaster. Preserve wood and the
      // painted dado; the previous coat shows through at the feathered edges.
      float limeEdge = .38+vWall.z*1.8 + (wash-.24)*2.1 + (limeGrain-.23)*.89;
      float rinsed = (1.-smoothstep(limeEdge,limeEdge+.34,wallP.y))*renderFace;
      finish *= 1.-vec3(.14,.175,.21)*rinsed*(1.-frame);
      float flake = 1.-smoothstep(.002,.076,abs(.68-damage));
      float age = .47+.42*vWall.z;
      finish *= 1. - .25 * runoff - .22 * spall * (1. - spall);
      finish *= 1.-age*drip*vec3(.39,.48,.53);
      finish += vec3(.086,.078,.062)*flake*age;
      vec3 finishN = wallN;
      finishN.xy += (textureGrad(normalMap, wallP * 1.62 + vWall.wz,
        wallDX * 1.62, wallDY * 1.62).xy - .5) * .66;
      float detailRange = textureSize(lime,0).x>128 ? 67. : 24.;
      float detail = (1.-smoothstep(detailRange*.42,detailRange,length(vViewPosition)));
      if (detail>.001) {
        float lot = fract(dot(cell,vec2(.743,.327))+dot(vWall.zw,vec2(4.72,7.91)));
        vec4 history = limeHistory(q,extent.x+.174,door,wallP.y,lot,
          vec3(limeGrain, wash,wet*.16+.19),wallAA);
        vec2 slope = limeSlope(history,wallDX,wallDY);
        float render = detail*(1.-frame)*(1.-footing);
        finish = mix(finish,limeColor(finish,history,limeGrain),render);
        finishN.xy += slope*render;
        stone = mix(stone,max(stone*(1.-history.y),history.x),render);
      }
      if (stone > .001) {
        vec2 blocks = wallP * .31 + vec2(vWall.z, .003);
        vec3 laid = laidStone(blocks, .31*(abs(wallDX)+abs(wallDY)));
        vec3 masonry = textureGrad(wallStone, laid.xy, wallDX * .31, wallDY * .31).rgb * laid.z;
        vec3 masonryN = textureGrad(wallStoneNormal, laid.xy, wallDX * .31, wallDY * .31).xyz * 2. - 1.;
        finish = mix(finish, masonry * vec3(.8,.7,.62) * (1. - .53 * damp), stone);
        finishN = mix(finishN, masonryN, stone);
      }

      // 門扇和窗板後退至牆內。斜看僅露出內側壁，取樣不能跨進隔壁窗格。
      vec2 shift = mix(${windowDepth}, .08, door) * vWallEye.xy / max(vWallEye.z, max(.01, length(vWallEye) * .32));
      vec2 back = q - shift;
      vec2 bound = vec2(extent.x - abs(back.x), min(back.y, extent.y - back.y));
      float visible = smoothstep(-wallAA, wallAA, min(bound.x, bound.y));
      vec2 pane = clamp(back, vec2(-extent.x, 0.), extent);
      vec3 shutter = textureGrad(map, aperture.xy + pane / wallSize, wallDX / wallSize, wallDY / wallSize).rgb;
      vec3 reveal = vec3(.086,.049,.027) * (.52 + .48 * visible);
      finish = mix(finish, mix(reveal, shutter, visible), inside);
      float fibre = 1.;
      if (frame > .001) {
        // 過梁的木紋橫向，門板的木紋縱向。切線空間法線跟著木紋一起轉。
        mat2 cut = crosspiece > .5 ? mat2(0.,.43,-.81,0.) : mat2(.81,0.,0.,.43);
        vec2 board = cut * (wallP - shift * inside) + vWall.zw;
        vec3 timber = textureGrad(wallWood, board, cut * wallDX, cut * wallDY).rgb;
        vec3 timberN = textureGrad(wallWoodNormal, board, cut * wallDX, cut * wallDY).xyz * 2. - 1.;
        if (crosspiece > .5) timberN.xy = vec2(timberN.y, -timberN.x);
        fibre = clamp(.48 + dot(timber, vec3(1.5,1.7,.45)), .46, 1.8);
        if (door > .5) {
          // 與畫布上九片門板的分縫對齊，距離拉遠時濾掉細小的稜線。
          float width = max(.01, extent.x - 5. * brush.x);
          float seam = (fract((pane.x / width + 1.) * 4.5 + .5) - .5) * width / 4.5;
          float joint = (1. - smoothstep(.004,.016,abs(seam))) * visible * inside
            * (1. - smoothstep(.007,.035,wallAA)) * step(abs(pane.x), width);
          fibre *= 1. - .41 * joint;
          timberN.x -= sign(seam) * .65 * joint;
        }
        finishN = mix(finishN, timberN, frame);
      }
      float occlusion = 1. - smoothstep(.0, .17, abs(edge));
      finish *= mix(1., fibre, frame) * (1. - .39 * occlusion);
      finish *= (1.-eaveShade) * (1.-.53*sillShade) *
        (1.-.45*exp(-5.5*max(.0,wallP.y-.62))*(1.-door*frame));
      vec2 bevel = inset.x < inset.y ? vec2(-sign(q.x), 0.) : vec2(0., sign(.5 * extent.y - q.y));
      float chamfer = 1. - smoothstep(.01, .05, wallAA);
      finishN.xy += bevel * .47 * (1. - smoothstep(.0, .033, abs(edge))) * chamfer;
      finishN.y += .52 * chamfer * (1. - smoothstep(.0, .028, abs(lintel))) * sign(q.y - extent.y - 5. * brush.y);
      finishN.y += .52 * chamfer * (1. - smoothstep(.0, .028, abs(sill))) * sign(q.y + 2. * brush.y) * (1. - door);
      wallN = mix(wallN, finishN, wallDetail);
      diffuseColor.rgb = mix(diffuseColor.rgb, finish, wallDetail);
      wallRough = mix(wallRough, mix(.92 - wash * .16 - .18*drip, .69 - fibre * .082, frame), wallDetail);
    }
  }
`;

export default function makeFacade(map, openings, stories, bays, { plaster, ashlar, wood }) {
  const facade = new THREE.MeshStandardMaterial({ map, normalMap: plaster.normalMap, roughness: .89 });
  facade.name = 'painted stucco';
  facade.userData.openings = openings;
  facade.normalScale.set(.78, .78);
  const bounds = openings.map((bay) => new THREE.Vector4(bay.x + .5, bay.y, bay.w / 2, bay.h));
  while (bounds.length < maxOpenings) bounds.push(new THREE.Vector4());
  facade.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      wallGrid: { value: new THREE.Vector2(bays, stories) },
      wallOpenings: { value: bounds },
      lime: { value: plaster.map },
      wallStone: { value: ashlar.map },
      wallStoneNormal: { value: ashlar.normalMap },
      wallWood: { value: wood.map },
      wallWoodNormal: { value: wood.normalMap },
    });
    shader.vertexShader = exposure + varyings + shader.vertexShader.replace(
      '#include <project_vertex>', `${wallVertex}\n#include <project_vertex>`,
    );
    shader.fragmentShader = limework + ashlarCourses + sillWash + varyings + uniforms + shader.fragmentShader
      .replace('#include <map_fragment>', wallFragment)
      .replace('#include <normal_fragment_maps>', `
        normal = normalize(tbn * wallN);
        roughnessFactor = wallRough;
      `);
    lightFacade(shader, plaster);
  };
  return facade;
}
