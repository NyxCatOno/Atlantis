import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// 海床每隔 16 公尺才換格。遮蔽紋理固定每公尺 16 點，換格後重疊處仍對齊同一砂粒。
// 水面折射不經螢幕空間遮蔽，石底及草根的暗部須由海床本身提供。
export function sediment(sand) {
  const span = 48;
  const size = span * 16;
  const data = new Uint8Array(size * size);
  const contact = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  contact.magFilter = THREE.LinearFilter;
  contact.minFilter = THREE.LinearFilter;
  const origin = new THREE.Vector2();
  function begin(x, z) {
    origin.set(x - span / 2, z - span / 2);
    data.fill(0);
    contact.needsUpdate = true;
  }
  function imprint(x, z, w, d, yaw, strength) {
    const cx = (x - origin.x) * 16 - .5;
    const cz = (z - origin.y) * 16 - .5;
    const r = 16 * Math.max(w, d);
    if (cx + r < 0 || cx - r >= size || cz + r < 0 || cz - r >= size) return;
    const cos = Math.cos(yaw) / 16;
    const sin = Math.sin(yaw) / 16;
    const right = Math.min(size - 1, cx + r);
    const top = Math.min(size - 1, cz + r);
    const left = Math.max(0, Math.ceil(cx - r));
    for (let j = Math.max(0, Math.ceil(cz - r)); j <= top; j += 1) {
      for (let i = left; i <= right; i += 1) {
        const a = ((i - cx) * cos - (j - cz) * sin) / w;
        const b = ((i - cx) * sin + (j - cz) * cos) / d;
        const f = 1 - a * a - b * b;
        if (f <= 0) continue;
        const k = j * size + i;
        data[k] = Math.max(data[k], strength * f * f);
      }
    }
  }

  sand.onBeforeCompile = (shader) => {
    shader.uniforms.bedContact = { value: contact };
    shader.uniforms.bedOrigin = { value: origin };
    shader.fragmentShader = `
      uniform sampler2D bedContact;
      uniform vec2 bedOrigin;
      // 近看才分辨得出的貝殼碎片及深色石屑，依單一畫素覆蓋的砂面面積漸隱。
      float fragments(vec2 p) {
        vec2 cell = mat2(61.,24.,-24.,61.) * p;
        float spread = max(fwidth(cell.x),fwidth(cell.y));
        if (spread > .55) return 0.;
        vec3 q = fract(floor(cell).xyx * vec3(.1031,.103,.0973));
        q += dot(q,q.yxz+33.33);
        vec3 rnd = fract((q.xxy+q.yzz)*q.zyx);
        vec2 d = fract(cell)-.5-.58*(rnd.xy-.5);
        d.y += d.x*(rnd.z*2.-1.);
        float r = length(d*vec2(.86,1.+rnd.y));
        float chip = 1.-smoothstep(.04,.075+.127*rnd.x,r);
        float hue = rnd.z > .91 ? .94 : -.55*(1.-smoothstep(.18,.45,rnd.z));
        return chip*hue*(1.-smoothstep(.11,.55,spread));
      }
    `
      + shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 p = vMapUv/.254;
      vec2 footprint = (p-bedOrigin)/${span}.;
      float nearby = 1. - smoothstep(12.,15.7,length(cameraPosition.xz-p));
      float shade = texture2D(bedContact,footprint).r * nearby;
      vec2 grains = mat2(.89,.46,-.46,.89)*p*1.192;
      float grit = texture2D(map,grains).g;
      vec2 sandNormal = texture2D(normalMap,grains).xy-.5;
      float silt = texture2D(map,p*.084).g;
      vec3 grain = texture2D(map,vMapUv).rgb;
      // 長浪沿主流向堆起砂脊，局部回流使脊線分叉。碎礫、根際及石底打斷波紋。
      vec2 eddy = sin(mat2(.73,.91,-1.24,.59)*p + 1.47*sin(p.yx*.49));
      vec2 phase = vec2(dot(p,vec2(17.65,6.44)),dot(p,vec2(14.58,10.87)))
        + mat2(2.19,-1.16,.89,1.73)*eddy + .74*sin(p.yx*2.38+eddy.yx);
      float switchback = smoothstep(-1.25,1.32,eddy.x+.54*eddy.y+1.38*(silt-.31));
      float intact = 1.-smoothstep(.9,3.,max(fwidth(phase.x),fwidth(phase.y)));
      float relief = smoothstep(.25,.41,silt+.11*grain.g+.037*eddy.y)*intact*(1.-.91*shade);
      vec2 ripples = mix(vec2(sin(phase.x),cos(phase.x)),vec2(sin(phase.y),cos(phase.y)),switchback);
      float ridge = ripples.x*relief;
      float coarse = smoothstep(.35,.57,silt+.39*grain.g+.037*eddy.y);
      diffuseColor.rgb *= vec3(.54+1.21*grit) * mix(vec3(.39,.35,.295),grain,.36);
      diffuseColor.rgb *= mix(vec3(.72,.82,.63),vec3(1.21,1.13,1.04),coarse);
      diffuseColor.rgb *= (1.01 + fragments(p) + .104*ridge - .066*relief*max(0.,-ridge)) * (1.-shade);
    `).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      float tilt = ripples.y*relief*(.22+.11*ripples.x);
      normal = normalize(normal + tbn * vec3(.81*sandNormal - tilt*vec2(.91-.11*switchback,.34+.31*switchback),0.));
    `);
  };
  return { begin, imprint };
}

// 合併球面接縫和相鄰面共用的頂點。礫石不沿球面 UV 採樣，避免石頂聚成放射狀紋路。
export function shingle(detail, noise) {
  const source = new THREE.IcosahedronGeometry(1, detail);
  source.deleteAttribute('uv');
  source.deleteAttribute('normal');
  const shape = mergeVertices(source);
  const pos = shape.attributes.position;
  const scale = detail > 1 ? 1 : .56;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const f = .97 + scale * (.28 * noise.noise(x * 1.6, y * 2.7, z * 2.3)
      + .142 * noise.noise(6 * x, 6 * y, 6 * z));
    pos.setXYZ(i, x * f, y * f, z * f);
  }
  shape.computeVertexNormals();
  return shape;
}

export function waterworn(stone) {
  const mat = stone.clone();
  mat.side = THREE.FrontSide;
  mat.color.set(0xd8c7ab);
  mat.onBeforeCompile = (shader) => {
    const vary = 'varying vec4 reef;\n';
    shader.vertexShader = vary + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float radius = length(instanceMatrix[0].xyz);
      vec3 offset = fract(instanceMatrix[3].xyz*vec3(37.73,11.49,29.17));
      reef.xyz = (mat3(instanceMatrix)*position)*(.92+.27/max(.16,radius)) + offset;
      reef.w = position.y;
    `);
    shader.fragmentShader = vary + shader.fragmentShader.replace('#include <map_fragment>', `
      vec3 weight = abs(normalize(vNormal*mat3(viewMatrix)));
      weight *= weight;
      weight *= weight;
      weight /= dot(weight,vec3(1.));
      vec3 flake = weight.x*texture2D(map,reef.zy).rgb + weight.y*texture2D(map,reef.xz).rgb
        + weight.z*texture2D(map,reef.xy).rgb;
      // 向上的磨面最容易積亮砂，深凹處附著藻膜和鐵褐色沉積。
      float faceUp = max(0.,normalize(vNormal*mat3(viewMatrix)).y);
      vec2 stratum = vec2(dot(reef.xyz,vec3(.74,.27,-.91)),reef.y+.23*reef.z);
      float fleck = texture2D(map,stratum*vec2(1.76,3.12)).g;
      float pit = smoothstep(.124,.269,.71*flake.g+.29*fleck);
      float patina = smoothstep(.17,.67,pit+.13*reef.w+.08*faceUp);
      vec3 crust = mix(vec3(.72,.87,.55),vec3(1.09,1.01,.9),patina);
      float dust = faceUp*faceUp*smoothstep(.16,.29,fleck+.038*pit);
      diffuseColor.rgb *= mix(flake*crust,vec3(.38,.35,.265),.59*dust);
      diffuseColor.rgb *= .52+.71*smoothstep(.02,.79,reef.w);
    `).replace('#include <normal_fragment_maps>', `
      vec2 xFace = texture2D(normalMap,reef.zy).xy*2.-1.;
      vec2 yFace = texture2D(normalMap,reef.xz).xy*2.-1.;
      vec2 zFace = texture2D(normalMap,reef.xy).xy*2.-1.;
      vec3 slope = vec3(0.,xFace.yx)*weight.x + vec3(yFace.x,0.,yFace.y)*weight.y
        + vec3(zFace,0.)*weight.z;
      normal = normalize(normal + .66*mat3(viewMatrix)*slope);
    `);
  };
  return mat;
}
