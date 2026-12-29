import { ashlarCourses } from './ashlar.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ceramicMap } from './ceramic.js';
import blockLibrary from './chamfer.js';
import { breakwater } from './breakwater.js';
import { seeded } from './builder.js';
import { runnels, swash } from './washLine.js';
import moleFacing from './moleFacing.js';
import waterDetail from './waterDetail.js';

const { PI, sin, cos } = Math;
const sides = [-1, 1];
const warm = 0xb5a187;
const pale = 0xd0b99a;
const base = 0x8b7a65;
const oxblood = 0x914a36;
const timber = 0x623820;
const shadow = 0x30251c;
const clay = 0x9b4d34;
const strap = 0x70553c;
const iron = 0x463c32;
const lookout = 0xb49e81;
const seaGate = 0xb7a186;
const bevel = 0xcbb494;
const quoin = 0x635c54;
const boltWood = 0x845234;
const ringStone = 0x605e58;
const block = blockLibrary();
const finishes = new Map([
  [lookout, .12], [seaGate, .25], [timber, 1], [shadow, 2], [pale, 3], [oxblood, 3],
  [clay, 4], [strap, 5], [iron, 5], [bevel, 3.25], [quoin, 3.25], [boltWood, .78],
  [ringStone, -.25],
]);

// 海防設施是復原想像。依實際公尺攤平砌體，立面保持層理，背陰處及水線有不等高的潮痕。
function finish(mats, tidal = false) {
  const stone = mats?.ashlar;
  const rock = new THREE.MeshStandardMaterial({
    name: 'sea defences', vertexColors: true, roughness: .83,
    map: stone?.map ?? null, normalMap: stone?.normalMap ?? null,
    normalScale: new THREE.Vector2(.83, .83),
  });
  if (!rock.map) return rock;
  const shoreDetail = { value: false };
  if (tidal) {
    rock.defines.SHORE_STONE = 1;
    rock.onBeforeRender = (renderer, scene, camera) => {
      shoreDetail.value = waterDetail(camera) >= 50;
    };
  }
  rock.onBeforeCompile = (shader) => {
    if (tidal) {
      shader.uniforms.shoreDetail = shoreDetail;
      shader.uniforms.time = mats.pool?.userData?.tidalClock ?? { value: 0 };
      shader.uniforms.reefRelief = { value: mats.limestone.normalMap };
    }
    shader.uniforms.lime = { value: mats.plaster.map };
    shader.uniforms.fired = { value: ceramicMap(mats) };
    shader.uniforms.beams = { value: mats.wood.map };
    shader.uniforms.trim = { value: mats.limestone.map };
    const vary = 'varying vec2 vRampart, vShore; varying vec3 vCourse;\n';
    shader.vertexShader = vary + shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vShore = (instanceMatrix*vec4(position,1.)).xz;
      vec3 scale = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vec3 at = position*scale;
      float alt = at.y+instanceMatrix[3].y;
      vec2 shift = fract(instanceMatrix[3].xz*vec2(.1617,.874))*23.;
      float edge = abs(normal.z)>abs(normal.x) ? at.x : at.z;
      if (uv.x<-.5 && uv.x>-1.5) edge = atan(at.x,at.z)*${breakwater.radius.toFixed(1)};
      vCourse = vec3(alt,uv.x,edge);
      vRampart = (abs(normal.y)>.55 ? at.xz : vec2(edge,alt)) + shift;
      if (uv.x>4.5 && alt<3.) vRampart = vec2(at.x+.29*at.z,alt+.13*at.z)+shift;
      vMapUv = vRampart/6.7;
      if (uv.x<-.5) vMapUv = vec2(edge/6.7,alt/6.7);
      if (uv.x<-1.5) {
        float ledge = abs(at.x)-${breakwater.width / 2};
        vRampart = vec2(at.z+.36*ledge,alt+.21*ledge)+shift;
        vMapUv = vec2(vRampart.x/6.7,uv.y);
      }
      if (uv.x>3.5 && uv.x<4.5) vMapUv = vec2(edge/3.36,alt/.914);
      #ifdef USE_NORMALMAP
        vNormalMapUv = vMapUv;
      #endif
    `);
    shader.fragmentShader = ashlarCourses + vary + (tidal ? swash : '')
      + 'uniform sampler2D lime, fired, beams, trim;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        vec2 mortar = vMapUv;
        vec2 bedDX = dFdx(mortar), bedDY = dFdy(mortar);
        vec2 eroded = vec2(0.);
        float wetGloss = 0.;
        float oxidation = 0.;
        if (vCourse.y>4.5) {
          vec3 fleck = texture2D(lime,vRampart*vec2(2.74,3.96)).rgb;
          float streak = texture2D(beams,vRampart*vec2(3.1,.79)).g;
          oxidation = smoothstep(.155,.336,fleck.r+.37*streak);
          diffuseColor.rgb = mix(diffuseColor.rgb*(.56+2.63*fleck.r),
            vec3(.047,.105,.084)*(.57+1.62*fleck.g),.84*oxidation);
          eroded = (fleck.rg-.23)*.96;
        } else if (vCourse.y>3.5) {
          vec4 tile = texture2D(fired,vMapUv);
          diffuseColor.rgb *= vec3(1.,.8+.36*tile.g,.7+.54*tile.g)*tile.r*1.48;
        } else if (vCourse.y>2.5) {
          vec3 face = texture2D(trim,vRampart*.313).rgb;
          float chips = texture2D(lime,vRampart*vec2(.35,.81)).r;
          float dust = texture2D(lime,vRampart*vec2(.154,.049)).r;
          vec2 course = vRampart/vec2(2.64,1.27);
          course.x += floor(course.y)*.5;
          vec2 gap = (.5-abs(fract(course)-.5))*vec2(2.64,1.27);
          float edge = min(gap.x,gap.y)+.027*(chips-.22);
          float aa = min(.16,fwidth(vRampart.x)+fwidth(vRampart.y));
          float joint = vCourse.y>3.1 ? 0. : (1.-smoothstep(.004,.022+aa*.53,edge))/(1.+aa*22.);
          vec3 tone = (.23+1.28*face)*(.38+1.19*chips+.89*dust);
          float scar = texture2D(lime,vRampart*vec2(2.03,1.32)).r-.23;
          diffuseColor.rgb *= clamp(tone*(1.+.74*scar),.32,1.34)*(1.-.57*joint);
          eroded = vec2(chips-.24,scar)*.58;
        } else if (vCourse.y>1.5) {
          diffuseColor.rgb *= .29;
        } else if (vCourse.y>.5) {
          bool door = vCourse.y>.9 && vCourse.x>30.5 && vCourse.x<34.1;
          float board = vCourse.z*3.86;
          vec2 along = door ? vec2(vRampart.y+.29*cos(7.51*floor(board)),vRampart.x) : vRampart;
          float joint = vCourse.y<.9 ? 0. : abs(fract(door ? board : along.y*2.75)-.5);
          vec3 wood = texture2D(beams,along*vec2(.4,1.8)).rgb;
          diffuseColor.rgb *= clamp(.31+4.7*wood,.23,1.66)*(1.-.71*smoothstep(.45,.498,joint));
          eroded.x = .21*(wood.g-.15);
        } else {
          vec3 stain = texture2D(lime,vRampart*vec2(.086,.042)).rgb;
          vec3 laid = laidStone(mortar,abs(bedDX)+abs(bedDY));
          mortar = laid.xy;
          vec3 blocks = textureGrad(map,mortar,bedDX,bedDY).rgb*laid.z;
          float drip = texture2D(lime,vRampart*vec2(.547,.076)+stain.rg*.026).r;
          float y = vCourse.x;
          // The ring is fixed into a single jamb. Twin green streaks run
          // down from the sides of its bronze plate after each soaking.
          if (vCourse.y<-.1 && vCourse.y>-.5) {
            float below = 1.362-y;
            float side = abs(vCourse.z);
            float run = abs(side-.166+.39*(drip-.24)+.014*sin(8.1*y));
            float trace = (1.-smoothstep(.013,.082,run))*smoothstep(.0,.19,below)
              *(1.-smoothstep(.29,.93,below));
            float rim = 1.-smoothstep(.245,.325,length(vec2(below,side)));
            blocks = vec3(.69)*texture2D(trim,vRampart*.92).ggg;
            blocks *= 1.-trace*vec3(.51,.11,.23)-.4*rim;
          }
          float exposed = .28+.82*drip+1.36*stain.g;
          float height = y+.65*drip+.87*stain.r+.19*blocks.g;
          float wet = 1.-smoothstep(.68,2.15,height);
          float salt = 1.-smoothstep(.018,.187,abs(height-1.67));
          float base = 1.-smoothstep(12.13,14.62,y+drip);
          if (vCourse.y>.06) {
            // 窗臺兩端留下長短不同的雨漬，陰影與窗孔對齊。
            bool gate = vCourse.y>.19;
            float sill = gate ? 25.72 : 33.24;
            float period = gate ? 6. : 6.6;
            float dx = abs(fract(vCourse.z/period+.5)-.5)*period;
            float run = max(0.,sill-y);
            float trace = 1.-smoothstep(.035,.35+.038*run,abs(dx-(gate ? .87 : .65))+.27*(drip-.25));
            float damp = smoothstep(-.23,.3,sill-y)*(1.-smoothstep(.1,3.8+5.*stain.g,run));
            exposed *= 1.-damp*(.14+.37*trace)*(1.-smoothstep(.51,1.46,dx));
          }
          // A salt bloom and a wicking front above the landing. The wall
          // stays darker where rain reaches the water in narrow rivulets.
          float detail = 1.-smoothstep(24.,82.,length(vViewPosition));
          if (detail>0.) {
            vec2 track = vRampart*vec2(.69,.051)+vec2(.54,.16);
            float wash = texture2D(lime,track).g;
            float pits = texture2D(trim,vRampart*vec2(.26,.41)).r;
            float seepage = smoothstep(.21,.51,.54*wash+.49*drip+.13*pits);
            float front = y-2.57-.94*stain.r-.94*drip-.34*pits+.43*wash;
            float damp = 1.-smoothstep(-.42,.42,front);
            float deposit = 1.-smoothstep(.015,.16,abs(front));
            float stainDepth = .42*damp+seepage*(.25+.55*damp);
            blocks *= 1.-detail*stainDepth*vec3(.63,.57,.48);
            blocks += detail*deposit*smoothstep(.12,.38,pits)*vec3(.093,.08,.062);
          }
          float shadow = max(exp(-abs(29.8-y)*.84),exp(-abs(37.31-y)*1.49));
          shadow = max(shadow,exp(-abs(33.49-y)*1.65));
          diffuseColor.rgb *= mix(blocks,vec3(blocks.g),.59)*2.27*clamp(exposed,.53,1.32);
          diffuseColor.rgb *= (1.-.18*shadow)*(1.-base*.15);
          diffuseColor.rgb *= mix(vec3(1.),vec3(.43,.57,.49),wet);
          if (y<2.65) {
            vec2 crust = texture2D(lime,vRampart*vec2(1.42,2.71)+drip*.27).rg;
            float line = y-.47-.13*sin(vRampart.x*.83+4.*stain.r)-1.53*stain.r
              +.62*drip+.89*(crust.g-.22)+.07*sin(vRampart.x*3.1+crust.r);
            float moss = 1.-smoothstep(-.11,.36,line);
            diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.044,.076,.038)
              *(.31+2.7*crust.r+1.46*blocks.r),.78*moss);
            diffuseColor.rgb += (salt+.48*(1.-smoothstep(.01,.17,abs(line-.28))))
              *vec3(.071,.064,.05)*smoothstep(.16,.38,crust.r);
            eroded = moss*(crust-.23)*1.65;
            if (detail>.0) {
              // Pockets left by salt flaking have dark centres and a pale
              // crust on the lip. Damp stone between them is more reflective.
              vec2 cell = mat2(19.,8.,-7.,22.)*vRampart + 1.33*crust + 6.*stain.rg;
              vec2 id = floor(cell);
              vec3 hash = fract(id.xyx*vec3(.1031,.103,.0973));
              hash += dot(hash,hash.yxz+33.33);
              vec3 chips = fract((hash.xxy+hash.yzz)*hash.zyx);
              vec2 chip = fract(cell)-.5+.54*(chips.xy-.5);
              float r = length(chip*vec2(1.14-.31*chips.y,1.07))+.22*(crust.r-.22);
              float band = detail*(1.-smoothstep(.61,1.55,abs(line)));
              float wear = band*smoothstep(.78,1.04,chips.z+.22*drip)
                *smoothstep(.26,.49,drip+.38*crust.g)
                *(1.-smoothstep(.009,.044,max(length(bedDX),length(bedDY))*6.7));
              float pit = wear*(1.-smoothstep(.04,.216,r));
              float lip = wear*(1.-smoothstep(.01,.079,abs(r-.216)));
              diffuseColor.rgb *= 1.-pit*.67;
              diffuseColor.rgb += vec3(.041,.039,.026)*lip;
              eroded -= chip*3.3*pit;
              wetGloss = .26*wet*detail-.18*lip;
              ${tidal ? runnels : ''}
            }
          }
        }
      `).replace('#include <metalnessmap_fragment>', `
        float metalnessFactor = vCourse.y>4.5 ? .68-.48*oxidation : metalness;
        roughnessFactor = clamp(roughnessFactor-wetGloss,.29,1.);
        if (vCourse.y>4.5) roughnessFactor = .39+.32*oxidation;
      `).replace('#include <normal_fragment_maps>', `
        #ifdef USE_NORMALMAP_TANGENTSPACE
          if (vCourse.y<.5) {
            vec3 n = textureGrad(normalMap,mortar,bedDX,bedDY).xyz;
            normal = normalize(tbn*((n*2.-1.)*vec3(normalScale,1.)+vec3(eroded,0.)));
          } else if (vCourse.y>3.5 && vCourse.y<4.5) {
            vec2 relief = texture2D(fired,vMapUv).ba*2.-1.;
            normal = normalize(tbn*vec3(.84*relief,1.));
          } else normal = normalize(tbn*vec3(eroded,1.));
        #endif
      `);
  };
  return rock;
}

function colored(part, tint) {
  const { position, uv } = part.attributes;
  const colors = new Float32Array(position.count * 3);
  const color = new THREE.Color(tint);
  // 著色器由局部尺寸還原公尺座標，空出的 UV 通道區分木、暗室、抹面和瓦。
  const kind = finishes.get(tint) ?? 0;
  for (let i = 0; i < position.count; i += 1) {
    color.toArray(colors, 3 * i);
    uv.setX(i, kind);
  }
  part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return part;
}

function works() {
  const parts = [];
  function box(x, y, z, w, h, d, tint, yaw = 0, openEnds = false) {
    const piece = new THREE.BoxGeometry(w, h, d).translate(x, y, z).rotateY(yaw);
    // 貫穿上下石帶的豎材不繪製埋在牆內的端面。
    if (openEnds) piece.setIndex([...piece.index.array.slice(0, 12), ...piece.index.array.slice(24)]);
    parts.push(colored(piece, tint));
  }
  function roof(w, h, y, r) {
    const p = [];
    for (const s of sides) {
      const d = w * s / 2;
      p.push(-d, 0, d, d, 0, d, r * s, h, 0);
      p.push(-d, 0, d, r * s, h, 0, -r * s, h, 0);
      p.push(d, 0, d, d, 0, -d, r * s, h, 0);
    }
    const facets = new THREE.BufferGeometry();
    facets.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    facets.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.length * 2 / 3), 2));
    facets.computeVertexNormals();
    facets.setIndex(Array.from({ length: facets.attributes.position.count }, (_, i) => i));
    parts.push(colored(facets.translate(0, y, 0), clay));
    box(0, y - .17, 0, w, .36, w, timber);
    box(0, y + h, 0, 2 * r + .29, .38, .47, oxblood);
  }
  return {
    box, roof, add: (part, tint) => parts.push(colored(part, tint)), merge: () => mergeGeometries(parts),
  };
}

// 嵌入外牆、貼住窗臺的三角托座僅保留兩側和下斜面。
function bracket(x, s) {
  const shape = new THREE.BufferGeometry();
  const xyz = [];
  for (const offset of sides) {
    const edge = x + .31 * offset;
    xyz.push(edge, 33.24, 9.49 * s, edge, 32.53, 9.49 * s, edge, 33.24, 10.16 * s);
  }
  shape.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  shape.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(12), 2));
  const faces = [0, 1, 2, 3, 5, 4, 1, 4, 5, 1, 5, 2];
  shape.setIndex(s > 0 ? faces : faces.reverse());
  shape.computeVertexNormals();
  return shape;
}

// 牆冠保留中央巡道，兩面女牆與外側雉堞連續。塔座一直托住上層柱廊。
function defences(radius, length, close) {
  const wall = works();
  const { box } = wall;
  box(0, 20.96, 0, length, 19.21, 12, warm);
  box(0, 13.36, 0, length, 3.4, 12.67, base);
  box(0, 30.14, 0, length, .86, 12.93, pale);
  for (const side of sides) {
    box(0, 31.08, side * 5.6, length, 1.08, 1.24, warm);
    if (!close) continue;
    box(0, 28.98, side * 6, length, .43, .53, base);
    for (const u of [16, 28, 40]) {
      box(u * side, 21.86, 6.24, 1.64, 14.71, 1.12, base);
      box(u * side, 29.31, 6.33, 2.22, .69, 1.31, pale);
      box(u * side, 21.96, -6.14, 1.29, 14.63, 1.03, base);
    }
  }
  const pitch = length / 26;
  for (let j = 3; j < 13; j += 1) {
    for (const s of sides) box(s * (j + .5) * pitch, 32.19, 5.6, 2.13, 1.16, 1.21, pale);
  }

  if (close) {
    // 兩側窗洞在同一道石帶內切穿，室內牆面退後八十公分，斜看可見側壁。
    box(0, 22.5075, 0, 21, 21.785, 19, lookout);
    box(0, 37.0225, 0, 21, 2.045, 19, lookout);
    box(0, 34.7, 0, 19, 2.6, 17.4, shadow, 0, true);
    for (const s of sides) {
      box(s * 3.3, 34.7, 0, 5.85, 2.6, 19, lookout, 0, true);
      box(s * 8.7375, 34.7, 0, 3.525, 2.6, 19, lookout, 0, true);
    }
  } else box(0, 24.83, 0, 21, 26.43, 19, lookout);
  box(0, 13.87, 0, 21.82, 4.71, 19.91, base);
  box(0, 37.59, 0, 22.37, 1.02, 21.62, pale);
  box(0, 38.62, 0, 20.96, 1.11, 19.37, base);
  box(0, 40.32, 0, 5.82, 2.68, 5.14, timber);
  box(0, 41.58, 0, 21.51, .67, 20.34, oxblood);
  for (const s of sides) {
    for (let j = -2; j <= 2; j += 1) {
      box(4.87 * j, 40.18, s * 9.23, .72, 2.3, .72, pale, 0, true);
      if (Math.abs(j) !== 2) box(4.87 * s * 2, 40.18, j * 4.61, .72, 2.3, .72, pale, 0, true);
    }
    if (!close) continue;
    box(0, 16.51, s * 9.61, 21.62, .67, .91, pale);
    for (const j of [-1, 0, 1]) {
      const x = j * 6.6;
      box(x, 36.12, s * 9.7, 1.72, .37, .78, pale);
      box(x, 33.36, s * 9.47, 1.69, .28, 1.5, base);
      wall.add(bracket(x, s), pale);
      for (const k of sides) box(x + k * .49, 34.68, s * 9.48, .37, 2.58, 1, pale, 0, true);
      box(x, 35.67, s * 9.19, .81, .11, .14, strap);
    }
    // 僅在巡道相接的兩側設門，門檻與鋪面等高。
    box(s * 10.52, 32.28, 0, .08, 3.42, 2.12, timber);
    for (const y of [31.13, 33.28]) box(s * 10.6, y, 0, .117, .191, 2.12, strap);
    box(s * 10.69, 32.08, .11, .18, .14, 1.58, boltWood);
    for (const k of sides) box(s * 10.68, 32.08, k * .52, .28, .322, .103, iron);
    box(s * 10.67, 34.22, 0, .69, .55, 3.71, pale);
    for (const k of sides) box(s * 10.67, 32.29, k * 1.34, .59, 3.49, .63, pale);
    box(0, 36.77, s * 9.53, 21.59, .4, .92, oxblood);
    box(0, 39.17, s * 9.54, 21.31, .28, .87, pale);
    box(0, 39.87, s * 9.22, 19.57, .12, .17, timber);
    for (let j = -2; j <= 2; j += 1) box(4.87 * j, 41.18, s * 9.23, 1.25, .35, 1.21, pale);
  }
  wall.roof(22.43, 2.19, 42.14, 3.52);
  // 兩側端面依半徑斜切，巡道頂面不互疊。
  const geometry = wall.merge();
  const { position } = geometry.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    if (Math.abs(x) > length / 2 - .01) position.setX(i, x * (1 + position.getZ(i) / radius));
  }
  return geometry;
}

export function outerDefences(radius, mats, place, flush, ornament) {
  const n = 432;
  const length = 2 * radius * Math.tan(PI / n);
  const material = finish(mats);
  const far = defences(radius, length, false);
  ornament.set(far, defences(radius, length, true));
  const sectors = Array.from({ length: 12 }, () => []);
  for (let i = 0; i < n; i += 1) {
    const a = (i + .5) * 2 * PI / n;
    const x = radius * sin(a);
    const z = radius * cos(a);
    if (z > 0 && Math.abs(x) < 58) continue;
    place(sectors[Math.floor(i / 36)], x, z, 1, a, 1, 1, 0xfffafa, 0);
  }
  for (const group of sectors) flush(group, far, material, '外城長牆', false);
}

// 只在朝海的一面嵌入繫纜環，避免向航道兩側伸出。扣環下端按重力懸垂。
function gateFoot(tower) {
  // 塔角交錯搭接。外緣只向海突出，橫向仍留在原石臺寬度內。
  for (const s of sides) {
    let y = 2.885;
    for (let i = 0; i < 9; i += 1) {
      const top = i === 8 ? 11.414 : 2.885 + .947 * (i + 1) + .117 * sin(8.1 * i + s);
      const h = top - y - .013;
      const w = 1.28 + .76 * (i % 2) + .241 * sin(7.73 * i + s);
      const corner = block(w, h, .153, .024).clone().scale(w, h, .153);
      tower.add(corner.translate(s * (13.483 - w * .5), (top + y) * .5, 14.005), quoin);
      y = top;
    }
  }
  for (const x of [-9.43, -.9, 8.82]) {
    tower.box(x, 2.49, 14.288, .66, .68, .101, iron);
    for (const s of sides) {
      for (const k of sides) {
        const bolt = new THREE.CylinderGeometry(.043, .063, .057, 7);
        bolt.rotateX(PI / 2).translate(x + s * .228, 2.49 + k * .237, 14.348);
        tower.add(bolt, strap);
      }
    }
    const lug = new THREE.TorusGeometry(.123, .058, 6, 14);
    tower.add(lug.rotateY(PI / 2).translate(x, 2.51, 14.409), iron);
    const ring = new THREE.TorusGeometry(.335, .052, 7, 24);
    tower.add(ring.rotateY(.04 * sin(x)).translate(x, 2.162, 14.413), strap);
  }
}

// 端塔下的矩形孔洞保留凹進牆體的暗室。塔樓外側只有瞭望口，沒有面海的懸空門檻。
function gatehouse(close) {
  const tower = works();
  const { box } = tower;
  for (let i = 0; i < 4; i += 1) {
    const yaw = PI * i / 2;
    const face = (x, y, z, w, h, d, color) => box(x, y, z, w, h, d, color, yaw);
    face(0, 21.39, 11.53, 22.87, 9.37, .56, seaGate);
    face(0, 31.61, 11.53, 22.87, 4.35, .56, warm);
    for (const s of sides) {
      face(s * 3, 27.76, 11.53, 5.06, 3.39, .56, warm);
      face(s * 8.95, 27.76, 11.53, 4.97, 3.39, .56, warm);
    }
    for (const x of [-6, 0, 6]) {
      face(x, 29.68, 11.88, 2.66, .62, .62, pale);
      face(x, 30.07, 11.87, 2.9, .18, .74, base);
      for (const s of sides) {
        face(x + s * .63, 27.77, 11.79, .53, 3.32, .61, pale);
        face(x + s * .216, 27.73, 11.65, .081, 3.4, .092, timber);
        if (close) {
          const y = 27.78 + s * (x === 0 ? 1.08 : .96);
          face(x, y, 11.743, .84, .107, .084, strap);
          for (const k of sides) {
            const stud = new THREE.CylinderGeometry(.035, .049, .043, 7);
            stud.rotateX(PI / 2).translate(x + k * .216, y, 11.789).rotateY(yaw);
            tower.add(stud, strap);
          }
          for (let j = 0; j < 3; j += 1) {
            const jamb = block(.548, 1.069, .62, .021).clone().scale(.548, 1.069, .62);
            jamb.translate(x + s * .63, 26.70 + j * 1.082, 11.847).rotateY(yaw);
            tower.add(jamb, bevel);
          }
        }
      }
    }
    face(0, 32.69, 11.81, 23.71, .54, .46, oxblood);
    face(0, 33.29, 11.79, 23.98, .48, .82, pale);
    face(0, 16.84, 11.78, 23.87, .39, .69, pale);
    face(0, 15.59, 11.56, 23.74, .37, .68, base);
    face(0, 36.49, 10.21, 21.6, 1.02, .73, oxblood);
    face(0, 37.04, 10.21, 21.43, .17, 1, pale);
    face(0, 42.99, 10.17, 21.67, .91, .99, timber);
    for (let j = -2; j < 2; j += 1) {
      face(j * 5.1, 36.53, 10.2, 1.58, 1.14, 1.58, pale);
      face(j * 5.1, 37.19, 10.2, 1.73, .24, 1.73, base);
      face(j * 5.1, 42.76, 10.2, 1.42, .44, 1.42, pale);
    }
    for (let j = -9; j <= 9; j += 1) {
      face(j * 1.16, 43.68, 11.56, .44, .49, 1.87, timber);
    }
  }
  if (close) gateFoot(tower);
  tower.roof(25.58, 3.57, 44.56, 4.68);
  return tower.merge();
}

function wing() {
  const wingWall = works();
  const { box } = wingWall;
  for (const side of sides) {
    box(0, 31.08, side * 5.6, 46, 1.14, 1.24, warm);
    for (let i = 0; i < 6; i += 1) box(side * (i + .5) * 3.56, 32.19, 5.6, 2.13, 1.16, 1.21, pale);
    box(0, 14, side * 5.98, 46, 3.79, .62, base);
    box(0, 16.12, side * 6, 46, .61, .91, pale);
  }
  return wingWall.merge();
}

// Three offset courses overlap the submerged tower drum. Break back selected
// corners near the wash line while keeping the swim clearance of the head.
function beaconFoot() {
  const random = seeded(86549);
  const parts = [];
  const { radius } = breakwater;
  const rise = 6.7 / 11;
  [34, 39, 32].forEach((count, row) => {
    const arc = 2 * PI / count;
    const shift = random() * arc;
    for (let i = 0; i < count; i += 1) {
      const angle = shift + i * arc;
      if (cos(angle) < -.87) continue;
      const outer = radius + .053 + random() * .143;
      const depth = outer - radius + .15;
      const width = 2 * Math.tan(arc * .5) * radius - .012;
      const bevel = .028 + random() ** 2 * .065;
      const piece = block(width, rise, depth, bevel).clone();
      piece.scale(width, rise - .012, depth);
      const { position } = piece.attributes;
      // Cull the back and its bevels where they are embedded in the drum.
      const faces = [];
      const ids = piece.index.array;
      for (let j = 0; j < ids.length; j += 3) {
        const triangle = ids.subarray(j, j + 3);
        if (triangle.some((k) => position.getZ(k) > 0)) faces.push(...triangle);
      }
      piece.setIndex(faces);
      for (let j = 0; j < position.count; j += 1) {
        if (position.getZ(j) <= 0) continue;
        const edge = Math.abs(position.getX(j)) / width;
        position.setZ(j, position.getZ(j) - random() ** 4 * edge * .19);
      }
      piece.computeVertexNormals();
      piece.translate(0, (row - .5) * rise, outer - depth * .5).rotateY(angle);
      colored(piece, random() < .66 ? warm : base);
      const { uv } = piece.attributes;
      for (let j = 0; j < uv.count; j += 1) uv.setX(j, -1);
      parts.push(piece);
    }
  });
  const foot = mergeGeometries(parts);
  foot.userData.detailDistance = 156;
  return foot;
}

export function harbourWorks(mats) {
  const gate = gatehouse(true);
  gate.userData.distant = gatehouse(false);
  return {
    rock: finish(mats, true),
    beaconFoot: beaconFoot(),
    facing: moleFacing(),
    ringStone: colored(block(.63, 2.677, .613, .023).clone(), ringStone),
    gate,
    wing: wing(),
    foot: colored(new THREE.BoxGeometry(), base),
    curtain: colored(new THREE.BoxGeometry(), warm),
    bank: colored(new THREE.BoxGeometry(), 0x98846e),
    cap: new THREE.BoxGeometry(),
  };
}
