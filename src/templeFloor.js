import * as THREE from 'three';
import { seeded } from './builder.js';
import { rosetteAt } from './castings.js';

const tau = Math.PI * 2;
const { cos, sin } = Math;
const sides = [-1, 1];
const chalk = '#ecd9b3';
const iron = '#994f3b';
const serpentine = '#486761';
const basalt = '#373f40';
const shell = '#dbbf95';
const brass = '#ce9d59';
const middle = -12.55;
const plane = new THREE.PlaneGeometry();

// 廳內的石材、海浪嵌帶與棕櫚花盤是創作推想。先畫石匠分色的底稿，
// 實際小石粒、接縫、風化與反射在同一塊大理石著色器裡依視距計算。
function drawing(width, height, paint, wrap = false) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const p = canvas.getContext('2d');
  p.translate(width / 2, height / 2);
  p.scale(width / 2, height / 2);
  paint(p);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (wrap) tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function path(p, points, shade, width) {
  p.beginPath();
  points.forEach(([x, y], i) => {
    if (i) p.lineTo(x, y);
    else p.moveTo(x, y);
  });
  if (width) {
    p.lineWidth = width;
    p.strokeStyle = shade;
    p.stroke();
  } else {
    p.closePath();
    p.fillStyle = shade;
    p.fill();
  }
}

function dot(p, x, y, r, color) {
  p.fillStyle = color;
  p.beginPath();
  p.arc(x, y, r, 0, tau);
  p.fill();
}

// 一對連續相扣的繩紋帶，交替壓在前後，穿過一列貝殼圓片。
function braid(p) {
  p.fillStyle = basalt;
  p.fillRect(-1, -1, 2, 2);
  sides.forEach((sign) => {
    [[0.952, 0.054, shell], [0.845, 0.036, brass], [0.748, 0.084, iron]]
      .forEach(([x, w, tint]) => {
        p.fillStyle = tint;
        p.fillRect(x * sign - w / 2, -1, w, 2);
      });
  });
  const strand = (sign, center, length) => {
    const points = Array.from({ length: 69 }, (_, i) => {
      const y = center + (i / 68 - 0.5) * length;
      return [0.476 * sign * cos(Math.PI * y), y];
    });
    [[0.39, basalt], [0.297, sign > 0 ? shell : serpentine],
      [0.164, sign > 0 ? brass : '#799283'], [0.041, chalk]].forEach(([w, c]) => path(p, points, c, w));
  };
  sides.forEach((sign) => strand(sign, 0, 2.6));
  strand(-1, 0.5, 0.65);
  for (let i = -1; i <= 1; i += 1) {
    p.save();
    p.translate(0, i);
    p.scale(1, 1 / 3);
    dot(p, 0, 0, 0.212, chalk);
    dot(p, 0, 0, 0.167, iron);
    dot(p, 0, 0, 0.088, brass);
    p.restore();
  }
}

function petals(p, count, inside, outside, width, shift, base, highlight) {
  p.save();
  p.rotate(shift);
  for (let j = 0; j < count; j += 1) {
    const length = outside - inside;
    p.rotate(tau / count);
    p.fillStyle = base;
    p.beginPath();
    p.moveTo(0, inside);
    p.bezierCurveTo(-width * 0.68, inside + length * 0.3, -width, outside - length * 0.26, 0, outside);
    p.bezierCurveTo(width, outside - length * 0.26, width * 0.68, inside + length * 0.3, 0, inside);
    p.fill();
    p.fillStyle = highlight;
    p.beginPath();
    p.moveTo(0, inside + 0.006);
    p.bezierCurveTo(width * 0.6, inside + length * 0.32,
      width * 0.87, outside - length * 0.32, 0, outside - 0.009);
    p.fill();
    path(p, [[0, inside + 0.008], [0, outside - 0.016]], basalt, 0.0033);
  }
  p.restore();
}

function trident(p) {
  p.fillStyle = brass;
  p.fillRect(-0.007, -0.081, 0.014, 0.199);
  p.fillRect(-0.014, 0.038, 0.028, 0.009);
  p.fillRect(-0.013, 0.114, 0.026, 0.009);
  path(p, [[0, -0.146], [0.024, -0.079], [0, -0.093], [-0.024, -0.079]], brass);
  sides.forEach((s) => {
    p.save();
    p.scale(s, 1);
    p.strokeStyle = brass;
    p.lineWidth = 0.012;
    p.beginPath();
    p.moveTo(0, 0.02);
    p.bezierCurveTo(0.067, 0.02, 0.074, -0.007, 0.074, -0.067);
    p.stroke();
    path(p, [[0.074, -0.103], [0.056, -0.053], [0.074, -0.061], [0.092, -0.053]], brass);
    p.restore();
  });
  dot(p, 0, 0.018, 0.016, shell);
  dot(p, 0, 0.018, 0.009, iron);
}

// 盤心呼應主像，外圈以兩種深淺的石瓣表現翻轉的葉背。
function anthemion(p) {
  [[1.01, basalt], [0.994, shell], [0.984, iron], [0.973, basalt], [0.955, brass],
    [0.944, serpentine], [0.823, basalt], [0.813, chalk], [0.801, iron], [0.784, basalt],
    [0.769, chalk], [0.758, '#c4b28d'], [0.727, shell], [0.718, serpentine]]
    .forEach(([r, c]) => dot(p, 0, 0, r, c));
  for (let i = 0; i < 42; i += 1) {
    p.rotate(tau / 42);
    const curl = Array.from({ length: 37 }, (_, j) => {
      const angle = j / 36 * tau * 1.12;
      const radius = 0.009 + angle * 0.0061;
      return [sin(angle) * radius, 0.887 - cos(angle) * radius];
    });
    path(p, [...curl, [0.065, 0.856], [0.091, 0.876]], shell, 0.013);
    dot(p, 0, 0.884, 0.012, brass);
  }
  petals(p, 48, 0.51, 0.71, 0.042, 0, chalk, brass);
  petals(p, 24, 0.267, 0.676, 0.069, Math.PI / 24, basalt, iron);
  petals(p, 24, 0.311, 0.646, 0.042, Math.PI / 24, iron, '#b3724c');
  dot(p, 0, 0, 0.525, basalt);
  dot(p, 0, 0, 0.515, shell);
  petals(p, 12, 0.246, 0.507, 0.063, Math.PI / 12, basalt, '#8d4933');
  petals(p, 12, 0.199, 0.511, 0.095, 0, serpentine, '#75857b');
  [[0.225, basalt], [0.216, chalk], [0.205, iron], [0.197, brass], [0.187, basalt],
    [0.174, serpentine]].forEach(([r, c]) => dot(p, 0, 0, r, c));
  trident(p);
}

// 16 至 23 毫米的切石，圓花以極座標分列，帶紋沿兩股繩的方向排放。
// 讓顆粒和填縫在小於像素時漸次消失，保留深色帶與金線的輪廓。
function mosaic(b, pattern, round) {
  const stone = b.mats.marble;
  const material = stone.clone();
  material.name = '石嵌飾';
  material.userData.inlayPattern = pattern;
  material.roughness = 0.32;
  material.customProgramCacheKey = () => (round ? 'hall-palm' : 'hall-braid');
  material.onBeforeCompile = (shader) => {
    stone.onBeforeCompile(shader);
    shader.uniforms.inlayPattern = { value: pattern };
    shader.vertexShader = 'varying vec2 vCut;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vCut = uv;',
    );
    const tile = round ? `
      vec2 delta = vStone.xz - vec2(0., ${middle.toFixed(2)});
      float radial = length(delta) / .018;
      float angle = atan(delta.y,delta.x);
      float slices = max(6., floor((floor(radial)+.5)*6.28318));
      vec2 row = vec2(angle * slices / 6.283185, radial);
      vec2 unit = vec2(-sin(angle),cos(angle)) / 4.18;
      vec2 ortho = vec2(unit.y,-unit.x);
    ` : `
      vec2 row = vStone.xz / vec2(.016,.018);
      row.x += .38 * cos(7.17*vStone.z);
      vec2 unit = vec2(1./.324,0.);
      vec2 ortho = vec2(0.,1./.972);
    `;
    const sample = `
      ${tile}
      row.x += .47 * mod(floor(row.y),2.);
      vec2 seamUv = fract(row) - .5;
      vec2 id = floor(row);
      float variation = fract(52.982 * fract(dot(id,vec2(.06711,.00583))));
      vec2 grain = texture2D(stoneGrain, vStone.xz*2.31).xy-.5;
      float size = max(length(dFdx(vStone.xz)),length(dFdy(vStone.xz)));
      float fineCut = 1. - smoothstep(.005,.019,size);
      float edgeCut = max(abs(seamUv.x + grain.x * .3),abs(seamUv.y + grain.y * .3));
      float joint = smoothstep(.434,.49,edgeCut + (variation - .5) * .045) * fineCut;
      vec2 center = unit * seamUv.x + ortho * seamUv.y;
      vec2 pick = vCut - vec2(center.x,-center.y) * (.0135 * fineCut);
      vec3 design = textureGrad(inlayPattern,pick,dFdx(vCut),dFdy(vCut)).rgb;
      float nick = fineCut * (variation - .5);
      vec3 slate = mix(design,vec3(.61,.49,.34),.093 + .087*erosion);
      diffuseColor.rgb *= slate * (1.25 + nick*.48) * (1.-.57*joint);
    `;
    const micro = `
      vec3 stoneN = inverseTransformDirection(normal,viewMatrix);
      vec3 grit = addRelief(stoneN, vStone, -.0018*joint + .00066*nick, 1.);
      normal = normalize(mat3(viewMatrix) * grit);
      roughnessFactor = clamp(roughnessFactor + .15*nick + joint*.31,.16,.84);
    `;
    shader.fragmentShader = 'varying vec2 vCut; uniform sampler2D inlayPattern;\n'
      + shader.fragmentShader
        // 大理石沒有獨立的粗糙度貼圖。沿用底色，為嵌花留出一個 WebGL 紋理單元。
        .replace('uniform sampler2D cavities;', '#define cavities map')
        .replace('#include <color_fragment>', sample + '\n#include <color_fragment>')
        .replace('#include <lights_physical_fragment>', micro + '\n#include <lights_physical_fragment>');
  };
  return material;
}


// 按四個角的破損程度切出倒角和表面落差。以公尺為基準的石塊共用六種剖面，
// 溝底是獨立的灰漿層，掠射光可看出磨圓的邊與角落缺口。
function fittedSlab(random) {
  const ring = [];
  for (let side = 0; side < 4; side += 1) {
    const angle = side * Math.PI / 2;
    const chip = random() > 0.71 ? 0.011 + 0.016 * random() : 0.003;
    const chipAt = 0.13 + random() * 0.68;
    const section = [
      [0.004 + random() * 0.007, 0.002], [0.032, 0.0004],
      [chipAt - 0.036, 0], [chipAt - 0.012, chip * 0.28], [chipAt, chip],
      [chipAt + 0.017, chip * 0.38], [chipAt + 0.044, 0],
      [0.965, 0.0006], [0.994 - 0.018 * random(), 0.0018],
    ];
    section.forEach(([t, d]) => {
      const x = t - 0.5;
      const z = 0.5 - d - random() * 0.0009;
      ring.push([x * cos(angle) + z * sin(angle), z * cos(angle) - x * sin(angle),
        0.0022 + 0.003 * random() + d * 0.49, random()]);
    });
  }
  const n = ring.length;
  const position = [0, 0.001, 0];
  const indices = [];
  const color = [1, 1, 1];
  const uv = [0.5, 0.5];
  const normal = [0, 1, 0];
  for (let layer = 0; layer < 4; layer += 1) {
    const offset = layer * n + 1;
    for (let i = 0; i < n; i += 1) {
      const [x, z, chip, k] = ring[i];
      const inset = [0.032 + chip, chip, chip * 0.25, 0][layer];
      const y = [0.00013 * k, -chip * 0.046, -0.0029 - k * 0.0019, -0.014][layer];
      const scale = 1 - inset * 2;
      const tone = [1, 0.95 + k * 0.044, 0.67 + k * 0.22, 0.33][layer];
      position.push(x * scale, y, z * scale);
      uv.push(x + 0.5, z + 0.5);
      color.push(tone, tone, tone * (0.97 + 0.028 * k));
      const ramp = [0.003, 0.108, 0.61, 0.96][layer];
      const dir = Math.floor(i * 4 / n) * Math.PI / 2;
      normal.push(sin(dir) * ramp, Math.sqrt(1 - ramp ** 2), cos(dir) * ramp);
      const a = offset + i;
      const b = offset + (i + 1) % n;
      if (layer === 0) indices.push(0, a, b);
      else indices.push(a - n, a, b, a - n, b, b - n);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.userData.detailDistance = 112;
  return g;
}

// 門扇下、柱列和中軸各自有不同踩踏程度。沿走向的擦痕在逆光下比較明顯。
function polish(source, metal) {
  const mat = source.clone();
  mat.name = metal ? '門檻銅板' : '殿內拼石';
  mat.vertexColors = true;
  mat.roughness = metal ? 0.335 : 0.305;
  mat.customProgramCacheKey = () => (metal ? 'temple-sill' : 'temple-courses');
  mat.onBeforeCompile = (shader) => {
    source.onBeforeCompile(shader);
    const wear = `
      float wearX = abs(vStone.x) + dust * .16;
      float steps = 1. - smoothstep(1.03, 3.52, wearX + .29*speck);
      vec2 grainAxis = mat2(.959,.285,-.285,.959) * vStone.xz;
      vec2 scratches = texture2D(stoneGrain,grainAxis*vec2(1.2,.047)).xy - .5;
      vec2 rub = texture2D(stoneGrain,vStone.xz*vec2(.79,.025)).xy - .5;
      float scuff = dot(scratches+rub,vec2(.57,.4)) * proximity;
      roughnessFactor = clamp(roughnessFactor + .065 - steps * .107 + scuff*.31, .145, .68);
      float burnished = (.087 + scuff * .42) * steps;
      diffuseColor.rgb *= (1. + burnished);
      normal = normalize(normal + mat3(viewMatrix)*vec3(rub.x,0.,scratches.y)*proximity*.056);
      ${metal ? `
        float track = steps * (.28 + .36 * flow);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.485,.287,.125),track);
        metalnessFactor = mix(metalnessFactor,.84,track);
      ` : `
        // 石板覆一層磨薄的銅合金。接縫處露出深色氧化邊，走道留下不規則擦亮面。
        float filmed = (.82+.11*steps-.36*erosion*proximity);
        float jointWear = clamp((1.-f.y)*2.1 + .21*salt,0.,1.);
        vec3 copper = mix(vec3(.503,.259,.117),vec3(.778,.516,.292),steps*.7 + .139*flow);
        float metalgrain = clamp(.43+.52*value+.26*speck,.54,1.17);
        diffuseColor.rgb = mix(diffuseColor.rgb, copper*metalgrain, filmed);
        diffuseColor.rgb *= 1.-jointWear*.33;
        metalnessFactor = mix(.47,.67,steps)*(1.-.37*jointWear);
        roughnessFactor = clamp(roughnessFactor + .07*jointWear,.207,.56);
      `}
    `;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_physical_fragment>', wear + '\n#include <lights_physical_fragment>',
    );
  };
  return mat;
}

function bedding(b) {
  const random = seeded(80642);
  const faces = Array.from({ length: 6 }, () => fittedSlab(random));
  const marble = polish(b.mats.marble, false);
  const plate = polish(b.mats.bronze, true);
  function slab(material, x, top, z, width, depth) {
    const g = faces[Math.floor(random() * faces.length)];
    const turn = Math.floor(random() * 4);
    b.add(material, g, x, top + random() * 0.0013, z, turn * Math.PI * 0.5,
      0, 0, turn % 2 ? depth : width, 1, turn % 2 ? width : depth);
  }
  const fill = plane.clone();
  fill.userData.detailDistance = 112;
  function coursing(x0, x1, z0, z1, count, columns) {
    const step = (z1 - z0) / count;
    b.add('dark', fill, (x0 + x1) / 2, 51.023, (z0 + z1) / 2, 0,
      -Math.PI / 2, 0, x1 - x0, z1 - z0, 1);
    for (let row = 0; row < count; row += 1) {
      const z = z0 + (row + 0.5) * step;
      let left = x0;
      const n = columns + (row % 2);
      for (let i = 1; i <= n; i += 1) {
        const right = i === n ? x1 : x0 + (x1 - x0) * (i + random() * 0.18 - 0.09) / n;
        const gap = 0.0043 + random() * 0.0026;
        slab(marble, (left + right) * 0.5, 51.033, z, right - left - gap, step - gap);
        left = right;
      }
    }
  }
  coursing(-2.305, 2.305, -25.69, 13.194, 27, 3);
  sides.forEach((s) => {
    const mid = s * 3.796;
    coursing(mid - 1.14, mid + 1.14, -25.69, 13.194, 33, 2);
  });
  coursing(-4.933, 4.933, -55.195, -46.13, 7, 7);
  return (x, top, z, w, d) => slab(plate, x, top, z, w, d);
}


// 轉軸承座、襯套和槌扁的釘頭。斷面座標依次為半徑和高度。
function turned(profile, n = 32) {
  const g = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), n);
  g.userData.detailDistance = 78;
  return g;
}

function crest() {
  const leaf = new THREE.Shape();
  leaf.moveTo(0, 0);
  leaf.bezierCurveTo(0.022, 0.021, 0.041, 0.078, 0, 0.11);
  leaf.bezierCurveTo(-0.032, 0.077, -0.021, 0.01, 0, 0);
  const g = new THREE.ExtrudeGeometry(leaf, {
    depth: 0.0009, bevelEnabled: true, bevelThickness: 0.0011,
    bevelSegments: 1, bevelSize: 0.001, curveSegments: 5,
  });
  g.rotateX(-Math.PI / 2);
  g.userData.detailDistance = 72;
  return g;
}


// 門柱內側保留原鎏金邊框，在兩道止口間嵌入打凸棕櫚葉與成對卷鬚。
// 片材兩側低、中脊高，移動燈光時明暗沿著葉脈轉折。
function palmLeaf() {
  const g = new THREE.BufferGeometry();
  const points = [];
  const indices = [];
  const tex = [];
  const steps = 12;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const width = (0.028 + 0.042 * t) * Math.sqrt(sin(t * 3.13) + 0.014);
    const spine = 0.003 + 0.024 * sin(t * 2.72);
    for (let j = 0; j <= 4; j += 1) {
      const side = j * 0.5 - 1;
      const x = side * width;
      const y = t * 0.716;
      const z = spine * (1 - 0.82 * Math.abs(side)) + (j === 2 ? 0.005 : 0);
      points.push(x, y, z);
      tex.push(j / 4, t);
      if (i && j) {
        const v = i * 5 + j;
        indices.push(v - 6, v - 5, v - 1, v - 1, v - 5, v);
      }
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.userData.detailDistance = 66;
  return g;
}

function volute(sign) {
  const p = [];
  for (let i = 0; i <= 31; i += 1) {
    const a = i / 31 * 1.33 * tau;
    const radius = 0.013 + 0.021 * a;
    p.push(new THREE.Vector3(sign * (0.232 + radius * cos(a)), 0.254 - radius * sin(a), 0.027));
  }
  p.push(new THREE.Vector3(sign * 0.037, 0.026, 0.027));
  const shape = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 46, 0.011, 7);
  shape.userData.detailDistance = 58;
  return shape;
}

function portalTrim(b) {
  const leaf = palmLeaf();
  const curls = sides.map(volute);
  const rail = new THREE.BoxGeometry(1, 1, 1);
  rail.userData.detailDistance = 88;
  const boss = turned([[0, 0], [0.032, 0], [0.031, 0.006], [0.025, 0.011], [0.022, 0.016],
    [0.015, 0.019], [0, 0.021]], 16);
  const bar = (metal, x, y, z, w, h, d) => {
    b.add(metal, rail, x, y, z, 0, 0, 0, w, h, d);
  };
  sides.forEach((s) => {
    b.group(s * 4.15, 0, 0.72, -s * Math.PI / 2, () => {
      sides.forEach((q) => {
        bar('dark', 0.584 * q, 6.938, 0.004, 0.095, 12.31, 0.017);
        bar('bronze', 0.607 * q, 6.938, 0.016, 0.049, 12.307, 0.026);
        bar('gold', 0.578 * q, 6.938, 0.024, 0.024, 12.309, 0.018);
        bar('teal', 0.672 * q, 6.938, 0.003, 0.019, 12.303, 0.013);
        for (let i = 0; i < 19; i += 1) {
          b.add('bronze', boss, q * 0.738, 1.116 + 0.65 * i, 0.001, 0, Math.PI / 2);
        }
      });
      for (let i = 0; i < 6; i += 1) {
        const y = 1.814 + 2.047 * i;
        bar('bronze', 0, y, 0.006, 1.123, 2.04, 0.019);
        bar('teal', 0, y, 0.015, 0.985, 1.915, 0.012);
        sides.forEach((q, index) => {
          bar('gold', 0, y + q * 0.957, 0.022, 1.009, 0.022, 0.016);
          bar('gold', q * 0.494, y, 0.022, 0.021, 1.89, 0.016);
          b.add('gold', curls[index], 0, y - 0.287, 0.005);
          b.add('gold', curls[index], 0, y - 0.289, 0.005, 0, 0, Math.PI);
          [-1, 1].forEach((t) => {
            b.add('gold', boss, q * 0.447, y + 0.899 * t, 0.02, 0, Math.PI / 2);
          });
        });
        for (let k = -4; k <= 4; k += 1) {
          const a = k * 0.227;
          const scale = 1.02 - 0.41 * a * a;
          b.add(k % 2 ? 'bronze' : 'gold', leaf, -sin(a) * 0.025, y + 0.077,
            0.019, 0, 0, a, 1.27, scale, 1.33);
        }
        rosetteAt(b, 0, y - 0.278, 0.031, 0.156, i * 0.063);
      }
    });
  });
}

function threshold(b, plate) {
  const collar = turned([[0.095, 0], [0.119, 0], [0.127, 0.009], [0.117, 0.014],
    [0.117, 0.032], [0.127, 0.037], [0.117, 0.045], [0.095, 0.046]]);
  const hinge = turned([[0, 0], [0.151, 0], [0.151, 0.076], [0.143, 0.091],
    [0.142, 0.103], [0.107, 0.119], [0.107, 0.309], [0.092, 0.325],
    [0.092, 0.589], [0.104, 0.605], [0.104, 0.928], [0.088, 0.964], [0.082, 0.991],
    [0.059, 1.016], [0.053, 1.048], [0.022, 1.082], [0, 1.093]]);
  const socket = turned([[0, 0], [0.043, 0], [0.043, 0.001], [0.037, 0.003],
    [0.03, 0.003], [0.028, 0.001], [0, 0.001]], 20);
  const stud = turned([[0, 0], [0.022, 0], [0.022, 0.002], [0.017, 0.005],
    [0.011, 0.006], [0, 0.006]], 12);
  const leaf = crest();
  const plateEmblem = turned([[0, 0], [0.222, 0], [0.222, 0.003], [0, 0.003]], 72);
  const fillet = turned([[0.191, 0], [0.205, 0], [0.203, 0.0029],
    [0.201, 0.0039], [0.193, 0.0039], [0.191, 0.0027]], 64);
  const edging = new THREE.BoxGeometry(1, 1, 1);
  edging.userData.detailDistance = 95;
  const line = (mat, x, y, z, w, h, d) => b.add(mat, edging, x, y, z, 0, 0, 0, w, h, d);
  const fastener = (x, y, z) => {
    b.add('dark', socket, x, y, z);
    b.add('gold', stud, x, y + 0.0012, z);
  };
  function emblem(x, z) {
    const y = 0.111;
    b.add('dark', plateEmblem, x, y, z);
    b.add('gold', fillet, x, y + 0.0016, z);
    b.add('bronze', fillet, x, y + 0.0016, z, 0, 0, 0, 0.876, 1, 0.876);
    b.add('gold', fillet, x, y + 0.0016, z, 0, 0, 0, 0.258, 1, 0.258);
    for (let k = 0; k < 14; k += 1) {
      const angle = k * tau / 14;
      const dx = -sin(angle);
      const dz = -cos(angle);
      b.add(k % 2 === 0 ? 'copper' : 'gold', leaf, x + dx * 0.058,
        y + 0.0038, z + dz * 0.058, angle);
    }
    fastener(x, y + 0.003, z);
  }
  const panel = () => {
    portalTrim(b);
    // 舊門檻頂高 0.096，保留前方的鎏金止滑線；銅板銜接處留 6 毫米。
    const w = 1.114;
    const mid = 0.271;
    for (let i = -3; i <= 3; i += 1) {
      const x = i * w;
      plate(x, 0.109, mid, w - 0.006, 0.914);
      if (i % 3 === 0) emblem(x, mid);
      sides.forEach((s) => {
        sides.forEach((q) => fastener(x + s * 0.466, 0.11, mid + q * 0.361));
        line('dark', x, 0.11, mid + s * 0.36, 0.834, 0.0034, 0.016);
        line('gold', x, 0.11, mid + s * 0.327, 0.813, 0.0038, 0.007);
        line('bronze', x + s * 0.465, 0.11, mid, 0.016, 0.0037, 0.603);
      });
    }
    [0.758, 0.824, -0.206].forEach((z, i) => {
      line(i === 1 ? 'gold' : 'dark', 0, 0.097, z, 7.844, 0.005, i === 1 ? 0.009 : 0.024);
    });
    sides.forEach((s) => {
      const x = 3.947 * s;
      b.add('bronze', hinge, x, 0.096, -0.119);
      [0.129, 0.36, 0.645, 0.955].forEach((y, i) => {
        b.add(i === 2 ? 'teal' : 'gold', collar, x, y, -0.119);
      });
      line('dark', 3.976 * s, 0.594, -0.32, 0.101, 0.199, 0.302);
      line('bronze', 3.99 * s, 0.87, -0.213, 0.109, 0.27, 0.31);
      for (let j = 0; j < 5; j += 1) {
        const zz = 0.152 + j * 0.224;
        b.add('bronze', socket, s * 3.974, 0.287, zz, 0, 0, s * Math.PI / 2, 1.55, 4, 1.55);
        b.add('gold', stud, s * 3.966, 0.287, zz, 0, 0, s * Math.PI / 2, 1.42, 3.1, 1.42);
      }
    });
  };
  b.group(0, 51, 13.5, 0, panel);
  b.group(0, 51, -55.5, Math.PI, panel);
}


// 八座燈臺正好跨過殿邊的石材與嵌帶。底部壓條包住黑石，銅箍箍住石鼓兩端。
function lampFeet(b) {
  const lower = turned([[0.493, 0], [0.609, 0], [0.609, 0.012], [0.598, 0.019],
    [0.571, 0.023], [0.563, 0.033], [0.557, 0.038], [0.557, 0.065],
    [0.563, 0.072], [0.551, 0.084], [0.516, 0.084]], 48);
  const ring = turned([[0.541, 0], [0.561, 0], [0.562, 0.012], [0.548, 0.016]], 48);
  const peg = turned([[0, 0], [0.049, 0], [0.049, 0.006], [0.043, 0.011], [0.027, 0.011],
    [0.025, 0.018], [0.018, 0.022], [0, 0.024]], 14);
  const border = new THREE.BoxGeometry(1, 1, 1);
  border.userData.detailDistance = 78;
  const side = (s) => {
    b.add('bronze', border, 0, 0.128, s * 0.728, 0, 0, 0, 1.453, 0.072, 0.023);
    b.add('gold', border, 0, 0.146, s * 0.739, 0, 0, 0, 1.431, 0.008, 0.006);
    b.add('bronze', border, s * 0.728, 0.128, 0, 0, 0, 0, 0.023, 0.072, 1.431);
    b.add('gold', border, s * 0.739, 0.146, 0, 0, 0, 0, 0.006, 0.008, 1.431);
    sides.forEach((q) => {
      b.add('bronze', peg, 0.526 * q, 0.227, 0.526 * s);
    });
  };
  sides.forEach((s) => {
    [-1, -12, -24.15, -49.4].forEach((z) => {
      b.group(s * 5.53, 51, z, 0, () => {
        b.add('bronze', lower, 0, 0.227, 0);
        b.add('gold', ring, 0, 0.271, 0);
        b.add('bronze', lower, 0, 1.078, 0, 0, Math.PI, 0, 0.816, 1, 0.816);
        b.add('gold', ring, 0, 1.025, 0, 0, 0, 0, 0.816, 1, 0.816);
        sides.forEach(side);
      });
    });
  });
}

function borders(b) {
  const rail = new THREE.BoxGeometry(1, 1, 1);
  rail.userData.detailDistance = 91;
  const metal = (mat, x, z, width, depth) => {
    b.add(mat, rail, x, 51.034, z, 0, 0, 0, width, 0.012, depth);
  };
  sides.forEach((s) => {
    metal('gold', s * 2.307, -6.25, 0.014, 38.88);
    metal('bronze', s * 2.647, -6.25, 0.014, 38.88);
    metal('bronze', s * 4.881, -6.25, 0.018, 38.88);
    metal('teal', s * 4.801, -6.25, 0.071, 38.88);
    metal('gold', s * 4.746, -6.25, 0.012, 38.88);
  });
  const frame = turned([[2.087, -0.007], [2.129, -0.007], [2.129, 0],
    [2.125, 0.002], [2.099, 0.002], [2.094, 0], [2.087, 0]], 192);
  b.add('bronze', frame, 0, 51.041, middle);
  b.add('gold', frame, 0, 51.041, middle, 0, 0, 0, 1.033, 1, 1.033);
  metal('bronze', 0, 13.219, 7.88, 0.044);
  metal('bronze', 0, -25.721, 9.82, 0.048);
}

export default function templeFloor(b) {
  const plate = bedding(b);
  borders(b);
  lampFeet(b);
  threshold(b, plate);
  const medallion = mosaic(b, drawing(1536, 1536, anthemion), true);
  const ribbon = mosaic(b, drawing(256, 768, braid, true), false);
  const disc = new THREE.CircleGeometry(2.09, 192);
  b.add(medallion, disc, 0, 51.044, middle, 0, -Math.PI / 2);
  const strip = plane.clone();
  const uv = strip.attributes.uv;
  for (let i = 0; i < uv.count; i += 1) uv.setY(i, uv.getY(i) * 40);
  sides.forEach((s) => {
    b.add(ribbon, strip, s * 2.477, 51.04, -6.25, 0, -Math.PI / 2, 0, 0.324, 38.88, 1);
  });
}
