import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { sin, cos, PI } = Math;

// 甕肩和口沿有薄釉，腹部仍是多孔的紅陶。沿用攤位的陶衣、泥粒和陶輪紋。
function kiln(glaze) {
  const material = glaze.clone();
  const prepare = glaze.onBeforeCompile;
  const key = glaze.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '/storage';
  material.onBeforeCompile = (shader, renderer) => {
    prepare(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `
      float plain = step(.72,vMapUv.y);
      float turn = latheY+.0014*(pores-.31)+.00063*sin(6.2831853*vMapUv.x*3.+vShop.x);
      float edge = smoothstep(.636,.647,turn);
      float shoulder = plain*(1.-edge);
      vec3 earth = mix(vec3(.206,.064,.029),vec3(.498,.21,.092),vShop.y);
      float rib = sin(1413.*turn+.9*sin(102.*turn)+1.36*fleck);
      float dust = smoothstep(.28,.61,pores+.21*fleck);
      float chalk = smoothstep(.54,.57,turn)*(1.-smoothstep(.58,.62,turn));
      float patina = (.63+.34*pores+.69*fleck+.13*dust+.042*fine*rib);
      vec3 turned = earth*patina*(.63+.37*smoothstep(.0,.18,latheY));
      float oxides = (.14+.47*chalk)*(1.-dust);
      diffuseColor.rgb = mix(diffuseColor.rgb,turned,shoulder*(.91-oxides));
      float cove = length(vVessel.xz);
      float foot = smoothstep(.0,.049,latheY);
      float hollow = 1.-smoothstep(.125,.164,cove);
      float seam = 1.-smoothstep(.018,.06,abs(latheY-.927));
      diffuseColor.rgb *= (.57+.43*foot)*(1.-.42*hollow)*(1.-.26*seam);
      diffuseColor.rgb *= vec3(.84,.78,.69)*(.84+.41*pores+.22*(fleck-.3));
      roughnessFactor = mix(roughnessFactor+.123,.73+.13*dust,shoulder*.94);
      #include <lights_physical_fragment>
    `);
  };
  return material;
}

// 共用東市陶衣。第三欄是陶衣圖集每列的縱向座標，讓素甕僅在肩、足留彩帶。
const base = [
  [0, 0, .95], [.186, 0, .934], [.204, .006, .931], [.21, .018, .919],
  [.21, .033, .91], [.201, .043, .887], [.202, .051, .873], [.217, .066, .859],
];
const storage = [
  [.25, .109, .851], [.303, .185, .845], [.361, .31, .832], [.398, .45, .823],
  [.41, .559, .814], [.406, .613, .805], [.397, .656, .793], [.383, .689, .782],
  [.374, .701, .773], [.36, .709, .77], [.355, .717, .767], [.354, .724, .761],
  [.344, .734, .751], [.31, .759, .734], [.223, .806, .728], [.189, .837, .743],
];
const painted = [
  [.29, .134, .816], [.351, .219, .772], [.386, .301, .738], [.41, .426, .69],
  [.409, .478, .667], [.402, .531, .631], [.373, .612, .557], [.313, .699, .464],
  [.239, .766, .392], [.189, .815, .352], [.177, .837, .336],
];
const mouth = [
  [.167, .867, .324], [.162, .906, .31], [.165, .932, .29], [.173, .942, .269],
  [.199, .946, .249], [.209, .953, .236], [.216, .969, .221], [.213, .986, .207],
  [.203, .996, .197], [.191, 1, .188], [.161, 1, .18], [.149, .994, .174],
  [.143, .979, .171], [.142, .927, .17], [.145, .859, .169],
];

function handle() {
  const path = new THREE.CatmullRomCurve3([
    [.149, .914, 0], [.235, .927, 0], [.308, .916, 0], [.376, .853, .006],
    [.376, .767, 0], [.36, .723, 0], [.332, .711, 0],
  ].map((v) => new THREE.Vector3(...v)));
  const grip = new THREE.TubeGeometry(path, 19, .026, 9);
  const { uv, position, normal } = grip.attributes;
  for (let i = 0; i < uv.count; i += 1) {
    const t = uv.getX(i);
    const rib = sin(2 * PI * uv.getY(i));
    const flare = .014 * (2 * t - 1) ** 6 - .002 * rib * rib;
    position.setXYZ(i, position.getX(i) + normal.getX(i) * flare,
      position.getY(i) + normal.getY(i) * flare, position.getZ(i) + normal.getZ(i) * (.009 + flare));
    uv.setXY(i, t * .32, 1 - (.178 + .024 * rib) / 4);
  }
  grip.computeVertexNormals();
  return grip;
}

export function jar(decorated, close) {
  const outside = [...base, ...(decorated ? painted : storage), ...mouth];
  const outline = decorated ? [1, 3, 5, 7, 9] : [1, 4, 7, 12, 15];
  const profile = close ? [
    ...outside,
    ...outside.slice(8, -15).reverse().map(([r, h]) => [r - .036, h, .171]),
    [.167, .089, .171], [0, .076, .171],
  ] : [base[1], base[7], ...outline.map((i) => outside[i + base.length]),
    mouth[1], mouth[6], mouth[10], mouth[13], [0, .74, .171]];
  const shell = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), close ? 52 : 12);
  const { position, uv } = shell.attributes;
  for (let i = 0; i < uv.count; i += 1) {
    const u = uv.getX(i);
    const a = u * 2 * PI;
    const [radius, h, slip] = profile[i % profile.length];
    const wheel = .005 * sin(3 * a + h * 3.6) + .004 * cos(2 * a - h * 4);
    const ridges = close ? .0011 * sin(103 * h + .31 * cos(5 * a)) : 0;
    const r = Math.min(.41, radius * (1 + wheel + ridges));
    position.setXYZ(i, r * sin(a), h * (1 + .0017 * sin(5 * a + 3 * h)), r * cos(a));
    uv.setY(i, 1 - ((decorated ? 3 : 0) + slip + .00063 * sin(a * 5 + 6 * h)) / 4);
  }
  if (close && !decorated) {
    const ear = handle();
    const body = mergeGeometries([shell, ear, ear.clone().rotateY(PI)]);
    // 沿用旋製幾何與原剖面，步行碰撞範圍不受提耳影響。
    shell.setIndex(body.index);
    Object.entries(body.attributes).forEach(([name, data]) => shell.setAttribute(name, data));
  }
  if (close) shell.userData.distant = jar(decorated, false);
  shell.userData.footRadius = base[1][0];
  return shell;
}

export default function streetJars(b, glaze) {
  const finish = kiln(glaze);
  b.mats.streetware = finish;
  const amphora = jar(false, true);
  const vessel = jar(true, true);
  return (x, z, size, decorated = false) => {
    const yaw = 2.7 * sin(12.3 * size + z * .91 + x);
    b.add(finish, decorated ? vessel : amphora, x, 0, z, yaw, 0, 0, size, 1.16 * size, size);
  };
}
