import * as THREE from 'three';
import { ceramicMap } from './ceramic.js';

// 市集和宮廊各自保留原有表面與燈光，瓦列沿實際屋寬取整，不切斷兩端的筒瓦。
const skins = new WeakMap();
const count = (width) => Math.max(1, Math.round(width / .428));
const profile = new THREE.BoxGeometry(1, 1, 1, 1, 1, 2);
const { position } = profile.attributes;
for (let i = 0; i < position.count; i += 1) {
  if (position.getY(i) > 0 && position.getZ(i) === 0) position.setY(i, 1.61);
}
profile.computeVertexNormals();

function tileSkin(mats, silver) {
  const source = silver ? mats.silver : mats.roof;
  if (skins.has(source)) return skins.get(source);
  const skin = source.clone();
  skin.name = silver ? '銀覆板' : '陶瓦板';
  const key = source.customProgramCacheKey();
  skin.customProgramCacheKey = () => key + (silver ? '/silver-plates' : '/pantiles');
  skin.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer);
    const vary = 'varying vec4 vDeck; varying vec3 vAcross;\n';
    shader.vertexShader = vary + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec2 roofScale = vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));
      vDeck = vec4(position.xz * roofScale,roofScale);
      vAcross = normalize(mat3(modelViewMatrix)*instanceMatrix[0].xyz);
    `);
    // 陶瓦沒有鋪地石板的高度圖，沿用其取樣器以維持 WebGL 的 16 組上限。
    if (!silver) {
      shader.uniforms.craft = { value: 0 };
      shader.uniforms.displacement = { value: ceramicMap(mats) };
    }
    const face = silver ? `
      // 神殿原有銀白包板，金屬扣縫橫越坡面，色差只在個別板材之間變化。
      vec2 course = vec2(abs(vStone.x)*20./26.,(vStone.z+21.)/1.642);
      vec2 joint = abs(fract(course+.5)-.5);
      vec2 pixel = clamp(fwidth(course)*.77,.0006,.41);
      vec2 gap = 1.-smoothstep(vec2(.003),vec2(.013)+pixel,joint);
      vec3 saltMix = fract(floor(course.xyx)*vec3(.1661,.1463,.1987));
      saltMix += dot(saltMix,saltMix.yzx+22.159);
      float weathering = fract((saltMix.x+saltMix.y)*saltMix.z);
      float closePlate = 1.-smoothstep(76.,187.,range);
      float occlusion = max(gap.x*.52,gap.y*.26);
      diffuseColor.rgb *= mix(vec3(.785,.784,.77),vec3(1.042,1.067,1.141),weathering);
      diffuseColor.rgb *= 1.-occlusion*closePlate;
      roofRelief = vec2(sign(vDeck.x)*gap.x*.32,0.)*closePlate;
    ` : `
      float tiles = max(1.,floor(vDeck.z/.428+.5));
      vec2 course = vec2((vDeck.x/vDeck.z+.5)*tiles,(vDeck.w*.5-abs(vDeck.y))/.481);
      vec4 fired = texture2D(displacement,(course+floor(vSalt.xy*8.))*.125);
      vec3 warmth = mix(vec3(1.,.88,.71),vec3(1.,1.08,1.18),fired.g);
      diffuseColor.rgb *= warmth*fired.r*1.48;
      roofRelief = (fired.ba*2.-1.)*vec2(.91,sign(vDeck.y)*.81);
    `;
    shader.fragmentShader = vary
      + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 roofRelief = vec2(0.);
        if (f.y>.87) { ${face} }
      `).replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        normal = normalize(normal+vAcross*roofRelief.x+cross(normal,vAcross)*roofRelief.y);
      `);
  };
  skins.set(source, skin);
  return skin;
}

function extrusion(points) {
  const path = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const geometry = new THREE.ExtrudeGeometry(path, { depth: 1, bevelEnabled: false });
  geometry.translate(0, 0, -.5);
  geometry.userData.detailDistance = 138;
  return geometry;
}

// 瓦口是中空的半圓管，能看見下緣厚度；石簷口的退縮帶在斜陽下形成一條陰影。
const arc = Array.from({ length: 7 }, (_, i) => [Math.cos(i * Math.PI / 6), Math.sin(i * Math.PI / 6)]);
const roll = extrusion([...arc, ...arc.map(([x, y]) => [x * .72, y * .72]).reverse()]);
const ledge = extrusion([
  [-.104,-.117],[.015,-.116],[.041,-.095],[.041,-.071],[.024,-.059],
  [.053,-.042],[.068,-.014],[.087,-.007],[.094,.061],[.071,.083],[-.104,.083],
]);

export function terracotta(b, y, z, width, depth, height, frontOnly = false) {
  b.add(tileSkin(b.mats, false), profile, 0, y, z, 0, 0, 0, width, height, depth);
  const rows = count(width);
  const pitch = width / rows;
  const fall = Math.atan2(height * 2.22, depth);
  const rise = y + height * 1.61;
  b.cyl('roof', 0, rise, z, .094, .094, width + .071, 10, 0, 0, Math.PI / 2);
  const sides = frontOnly ? [1] : [-1, 1];
  for (const s of sides) {
    for (let i = 0; i < rows; i += 1) {
      const x = (i + .5) * pitch - width / 2;
      b.add('roof', roll, x, y + height / 2 + .13 * Math.tan(fall), z + s * (depth / 2 - .13),
        0, s * fall, 0, pitch * .152, .075, .43);
    }
  }
}

export function cornice(b, y, z, width, depth, frontOnly = false) {
  for (const s of frontOnly ? [1] : [-1, 1]) {
    b.add('limestone', ledge, 0, y, z + s * depth / 2, -s * Math.PI / 2, 0, 0, 1, 1, width);
  }
}

export function silverSlope(b, s, roofHalf, slope) {
  b.box(tileSkin(b.mats, true), s * 13, 25.54, 0, roofHalf + .76, .58, 101.16, 0, 0, -s * slope);
  for (let i = 1; i < 20; i += 1) {
    const x = i * 26 / 20;
    const y = 25.54 + (13 - x) * Math.tan(slope) + .29 / Math.cos(slope);
    b.box('tin', s * x, y, 0, .061, .057, 100.65, 0, 0, -s * slope);
  }
}
