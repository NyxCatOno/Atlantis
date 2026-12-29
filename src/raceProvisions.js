import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const { PI, sin, cos } = Math;
const turn = 2 * PI;
const base = .052;
const radius = .0875;
const height = .084;
const ring = radius / sin(PI / 7);
const lathe = (profile, sides) => new THREE.LatheGeometry(
  profile.map(([r, y]) => new THREE.Vector2(r, y)), sides,
);

// 陶衣圖集以器底為 0、唇緣為 1。口沿以下的內壁回到深色素釉。
function jar(row, close = true) {
  const profile = [
    [0, 0], [.099, 0], [.108, .006], [.112, .021], [.11, .033], [.098, .042],
    [.099, .055], [.118, .092], [.151, .173], [.184, .264], [.204, .346],
    [.216, .428], [.22, .503], [.215, .572], [.201, .626], [.179, .669],
    [.147, .701], [.109, .725], [.091, .744], [.084, .773], [.081, .844],
    [.087, .909], [.092, .931], [.111, .941], [.116, .951], [.115, .973],
    [.11, .991], [.105, 1], [.082, 1], [.076, .996], [.072, .986],
    [.071, .945], [.064, .859], [.068, .776], [.081, .746], [.137, .699],
    [.18, .618], [.197, .531], [.196, .433], [.165, .277], [.089, .098], [0, .08],
  ];
  const points = close ? profile : [1, 7, 9, 11, 12, 14, 17, 19, 22, 24, 27, 29, 33, 41]
    .map((index) => profile[index]);
  const pot = lathe(points, close ? 42 : 12);
  const { position, uv } = pot.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const a = uv.getX(i) * turn;
    const k = i % points.length;
    const [width, y] = points[k];
    const r = width * (1 + .006 * sin(3 * a + row + y) + .003 * cos(a * 4 - y * 5));
    const wave = .0014 * sin(5 * a + 2.3 * y + row);
    const paint = k > (close ? 28 : 10) ? .17 : .957 - .77 * y + wave;
    uv.setY(i, 1 - (row + paint) / 4);
    position.setXYZ(i, sin(a) * r, y + wave * y, cos(a) * r);
  }
  pot.userData.detailDistance = 118;
  if (close) pot.userData.distant = jar(row, false);
  return pot;
}

function ear(row) {
  const path = new THREE.CatmullRomCurve3([
    [.079, .883, 0], [.129, .914, .002], [.182, .911, .003],
    [.224, .879, .001], [.242, .797, 0], [.23, .698, 0], [.191, .621, 0],
  ].map((v) => new THREE.Vector3(...v)));
  const handle = new THREE.TubeGeometry(path, 18, .016, 9);
  const { position, normal, uv } = handle.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const t = uv.getX(i);
    const edge = sin(turn * uv.getY(i));
    const joint = .009 * (2 * t - 1) ** 6;
    position.setXYZ(i, position.getX(i) + normal.getX(i) * joint,
      position.getY(i) + normal.getY(i) * joint, position.getZ(i) + normal.getZ(i) * (joint + .008));
    uv.setXY(i, t * .42, 1 - (row + .17 + .012 * edge) / 4);
  }
  handle.userData.detailDistance = 99;
  return handle;
}

function platter() {
  const tray = lathe([
    [0, .019], [.199, .019], [.21, .004], [.217, 0], [.236, 0], [.24, .004],
    [.244, .023], [.274, .03], [.31, .042], [.342, .066], [.36, .095],
    [.369, .127], [.374, .133], [.375, .143], [.369, .149], [.36, .149],
    [.355, .145], [.353, .138], [.349, .117], [.337, .093], [.319, .075],
    [.293, .062], [.268, .055], [.241, base], [ring, base], [.154, base], [.091, base], [0, base],
  ], 56);
  // 接觸遮蔽隨果堆一起轉動，只影響內面，不另加透明平面。
  const { position } = tray.attributes;
  const shade = [];
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const a = Math.round(Math.atan2(x, z) * 7 / turn) * turn / 7;
    const d = Math.min(Math.hypot(x, z), Math.hypot(x - ring * sin(a), z - ring * cos(a)));
    const t = position.getY(i) >= base - .00001 ? 1 - .78 * Math.exp(-207 * d * d) : 1;
    shade.push(t, t, t);
  }
  tray.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  tray.userData.detailDistance = 84;
  return tray;
}

// 以果肉的局部座標取樣石灰灰泥圖的細顆粒，各果實有獨立的色澤、斑點和反光。
function rind(map) {
  const material = new THREE.MeshStandardMaterial({
    name: 'market fruit', map, vertexColors: true, roughness: .46, side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    const varyings = 'varying vec3 vFruit; varying vec2 vRipeness;\n';
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vFruit = position;
      vRipeness = fract(instanceMatrix[3].xz*vec2(.18,.48)+instanceMatrix[0].xz*2.47);
    `);
    shader.fragmentShader = varyings + shader.fragmentShader.replace('#include <map_fragment>', `
      vec3 w = vFruit*vFruit;
      w *= w;
      w /= max(dot(w,vec3(1.)),.00001);
      vec3 q = vFruit*4.7;
      vec2 seed = vRipeness;
      float skin = dot(w,vec3(texture2D(map,q.yz+seed).r,texture2D(map,q.zx+seed).r,
        texture2D(map,q.xy+seed).r));
      vec3 st = q*.198;
      float blush = dot(w,vec3(texture2D(map,st.yz+seed).r,texture2D(map,st.zx+seed).r,
        texture2D(map,st.xy+seed).r));
      st = q*3.4;
      float fleck = dot(w,vec3(texture2D(map,st.yz+seed).g,texture2D(map,st.zx+seed).g,
        texture2D(map,st.xy+seed).g));
      // 果皮的小孔隨成熟度換位，只有足夠近、能分辨果點時才顯示。
      vec3 cell = vFruit*291.+vec3(seed,seed.y)*19.;
      vec3 hash = fract(floor(cell)*vec3(.1071,.1031,.0997));
      hash += dot(hash,hash.yzx+33.33);
      vec3 dotSeed = fract((hash.xxy+hash.yzz)*hash.zyx);
      vec3 delta = fract(cell)-(.25+.5*dotSeed);
      float ink = 1.-smoothstep(.12,.83,length(fwidth(cell)));
      float pit = ink*(1.-smoothstep(.07,.25,length(delta)));
      float freckle = pit*smoothstep(.56,.9,dotSeed.z);
      float spots = smoothstep(.316,.469,fleck+.19*skin);
      float dry = smoothstep(.077,.092,vFruit.y);
      float facing = dot(vFruit.xz,vec2(sin(seed.y*6.28),cos(seed.y*6.28)));
      float patina = smoothstep(.315,.45,.74*blush+.26*skin+.69*facing)*(1.-dry);
      diffuseColor.rgb *= vec3(.62+.44*seed.x,.62+.85*seed.y,1.);
      diffuseColor.rgb *= vec3(.45+1.95*blush,.15+3.07*blush,.5+blush*1.83);
      diffuseColor.rgb *= (.59+1.43*skin)*(1.-.79*spots)*(.63+.37*smoothstep(-.08,.013,vFruit.y));
      diffuseColor.rgb *= vec3(1.+.13*patina,1.+1.92*patina,1.+.14*patina);
      float pore = (.3*skin+.18*fleck-.08*pit-.13*spots);
    `).replace('#include <roughnessmap_fragment>', `
      float roughnessFactor = clamp(.49+.125*vRipeness.x+.22*spots+.21*dry
        +.75*(skin-.28)+.086*patina+.11*pit,.36,.97);
    `).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      diffuseColor.rgb += vec3(.212,.097,.036)*freckle*(1.-dry);
      normal = normalize(normal-vec3(dFdx(pore),dFdy(pore),0.));
    `);
  };
  return material;
}

function paint(shape, fn) {
  const { position, uv } = shape.attributes;
  const colors = [];
  for (let i = 0; i < position.count; i += 1) {
    const tone = fn(position, i, uv.getX(i) * turn, uv.getY(i));
    colors.push(tone.r, tone.g, tone.b);
  }
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return shape;
}

function calyx() {
  // 外翻乾萼的尖端有不同長度，內側向下收攏形成深色花心。
  const petals = paint(lathe([
    [.016, .072], [.012, .083], [.014, .087], [.013, .087], [.008, .082], [0, .077],
  ], 25), (p, i, a, v) => {
    const edge = i % 6 === 2 || i % 6 === 3;
    const fold = .5 + .5 * cos(5 * a);
    const tip = edge ? fold * (.012 + .004 * sin(3 * a + 1)) : 0;
    const bend = (1 + .18 * cos(3 * a)) * tip;
    const angle = a + 12 * tip + .078 * sin(2 * a);
    const span = Math.hypot(p.getX(i), p.getZ(i)) * (.89 + .09 * fold) + .67 * bend;
    p.setXYZ(i, sin(angle) * span, p.getY(i) + tip, cos(angle) * span + .2 * tip);
    return new THREE.Color(v > .55 ? 0x662a19 : 0xb64f23).multiplyScalar(.51 + 68 * tip + .16 * fold);
  });
  petals.deleteAttribute('normal');
  petals.attributes.uv.array.fill(0);
  const crown = mergeVertices(petals, .000001);
  crown.computeVertexNormals();
  return crown;
}

function stalk() {
  const twig = paint(lathe([[.005, .06], [.0032, .106], [0, .106]], 8),
    () => new THREE.Color(0x68462a));
  const blade = paint(new THREE.PlaneGeometry(1, 1, 3, 8), (p, i, a, t) => {
    const side = (a / PI - 1);
    const span = .018 * sin(PI * t) ** .73;
    p.setXYZ(i, t * .061, .096 + .019 * sin(t * 3.5) - .014 * t + .31 * span * Math.abs(side),
      span * side + .01 * t * t);
    return new THREE.Color(Math.abs(side) < .6 ? 0x73862b : 0x415326);
  });
  blade.computeVertexNormals();
  return [twig, blade];
}

function fruit(red) {
  const dark = new THREE.Color(red ? 0x961921 : 0xb68329);
  const ripe = new THREE.Color(red ? 0xd44a30 : 0xebc658);
  const fruitSkin = new THREE.SphereGeometry(1, 24, 16);
  fruitSkin.attributes.uv.array.fill(0);
  const globe = paint(mergeVertices(fruitSkin), (p, i) => {
    const y = p.getY(i);
    const a = Math.atan2(p.getX(i), p.getZ(i));
    const ridge = cos(5 * a + .33 * y);
    const shoulder = .064 * y * y - .033 * y + .015 * sin(2 * a + y) - .014;
    const lobes = 1 + (red ? shoulder + .028 * ridge : .019 * cos(5 * a)) * (1 - y * y);
    const rise = height * y - (red ? .007 : .013) * Math.max(0, y) ** 20;
    const skew = red ? .0045 * y : 0;
    p.setXYZ(i, p.getX(i) * radius * lobes + skew * (1 - y * y),
      rise, p.getZ(i) * radius * lobes);
    const tone = dark.clone().lerp(ripe, .47 + .25 * y + .24 * sin(a + 2.3 * y));
    return red ? tone.multiplyScalar(1 - .76 * Math.max(y, 0) ** 31) : tone;
  });
  globe.computeVertexNormals();
  const pieces = mergeGeometries([globe, ...(red ? [calyx()] : stalk())]);
  pieces.userData.detailDistance = 48;
  return pieces;
}

// 果萼朝外，找出傾斜後最低的果皮頂點，避免圓球近似讓果底陷入盤面。
function restHeight(shape, tilt) {
  const { position } = shape.attributes;
  const c = cos(tilt);
  const s = sin(tilt);
  let level = 0;
  for (let i = 0; i < position.count; i += 1) {
    level = Math.max(level, s * position.getZ(i) - c * position.getY(i));
  }
  return level;
}

export default function raceProvisions(b) {
  const jars = [0, 1, 2, 3].map((row) => ({ body: jar(row), handle: ear(row) }));
  const plate = platter();
  const ware = b.mats.slipware;
  const dish = ware.clone();
  dish.onBeforeCompile = ware.onBeforeCompile;
  dish.customProgramCacheKey = ware.customProgramCacheKey;
  dish.vertexColors = true;
  b.mats.racePlate = dish;
  const pomegranate = fruit(true);
  const quince = fruit(false);
  const skin = rind(b.mats.plaster.map);
  b.mats.raceFruit = skin;

  function amphora(x, y, z, size, row = 0) {
    const { body, handle } = jars[row];
    const mat = row === 3 ? b.mats.bronze : b.mats.glaze;
    const yaw = .52 * sin(x * 19 + z + size * 13);
    for (const [part, angle] of [[body, yaw], [handle, yaw], [handle, yaw + PI]]) {
      b.add(mat, part, x, y, z, angle, 0, 0, size, .75 * size, size);
    }
  }

  function serve(x, y, z, red, angle) {
    // 七顆外圈剛好相切。上層落在底層相鄰兩顆與中央那一顆的交點。
    const inner = ring / (2 * cos(PI / 7));
    const lift = height * Math.sqrt(4 - (inner / radius) ** 2);
    const shape = red ? pomegranate : quince;
    b.add(dish, plate, x, y, z, angle);
    for (let j = 0; j < 11; j += 1) {
      const a = angle + (j < 8 ? j : 2 * (j - 8) + .5) * turn / 7;
      const r = j === 7 ? 0 : (j < 7 ? ring : inner);
      const tilt = j === 7 ? 0 : .59 + .52 * cos(2.39 * j + angle * 17);
      const level = y + base + (j < 8 ? restHeight(shape, tilt) : height + lift);
      b.add(skin, shape, x + r * sin(a), level, z + r * cos(a),
        a + .57 * sin(3.3 * j + angle), tilt);
    }
  }
  return { amphora, serve };
}
