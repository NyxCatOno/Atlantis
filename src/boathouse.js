import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import blockLibrary from './chamfer.js';

const sides = [-1, 1];
const { PI, cos, sin } = Math;
const block = blockLibrary();
const brass = 'bronze';
const oak = 'dockwood';

// 同一件五金或索具只按材料分批，船塢在遠景時不畫。座標原點取吊梁或後門中線。
function assembly(distance, build) {
  const groups = new Map();
  function add(name, g, x = 0, y = 0, z = 0) {
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(g.translate(x, y, z));
  }
  function plate(name, x, y, z, w, h, d, bevel = .009, angle = 0) {
    const panel = block(w, h, d, bevel).clone();
    add(name, panel.scale(w, h, d).rotateZ(angle), x, y, z);
  }
  function boss(x, y, z, r, h = r * .65, name = brass) {
    add(name, new THREE.CylinderGeometry(.79 * r, r, h, 10).rotateX(PI / 2), x, y, z);
  }
  function line(points, radius, steps, name = 'hemp') {
    const curve = new THREE.CatmullRomCurve3(points.map((v) => new THREE.Vector3(...v)));
    const tube = new THREE.TubeGeometry(curve, steps, radius, 7);
    const { uv } = tube.attributes;
    const length = curve.getLength();
    for (let i = 0; i < uv.count; i += 1) uv.setX(i, uv.getX(i) * length);
    add(name, tube);
  }
  build({ add, plate, boss, line });
  return Array.from(groups, ([name, list]) => {
    const mesh = mergeGeometries(list);
    mesh.userData.detailDistance = distance;
    return [name, mesh];
  });
}

const gear = assembly(68, ({ add, line, plate }) => {
  // 包梁銅箍從梁頂繞到梁底。兩塊木頰板間留槽，繩輪套在中間的銅銷上。
  plate(brass, 0, .134, 0, .111, .022, .417, .004);
  for (const s of sides) {
    plate(brass, 0, -.025, s * .194, .111, .33, .024, .004);
    line([[0, -.176, s * .194], [0, -.211, s * .151],
      [0, -.245, s * .081], [0, -.253, 0]], .024, 8, brass);
  }
  const high = -.503;
  const low = -1.694;
  const radius = .142;
  function drum(name, y, x, r, h) {
    add(name, new THREE.CylinderGeometry(r, r, h, 20).rotateZ(PI / 2), x, y, 0);
  }
  for (const y of [high, low]) {
    drum(oak, y, 0, .121, .077);
    drum(brass, y, 0, .035, .276);
    for (const s of sides) {
      drum(brass, y, s * .04, .143, .016);
      const cheek = new THREE.SphereGeometry(1, 12, 12).scale(.042, .237, .172);
      add(oak, cheek, s * .09, y, 0);
      drum(brass, y, .129 * s, .069, .018);
      drum(brass, y, .147 * s, .037, .025);
      for (const dy of [-.161, .161]) drum(brass, y + dy, s * .119, .016, .017);
    }
    for (const d of [-.184, .184]) {
      plate(oak, 0, y + d, 0, .158, .063, .093);
      plate(brass, 0, y + d, 0, .099, .073, .109);
    }
  }
  plate(brass, 0, -.257, 0, .066, .106, .062);
  // 固定端向下繞過動滑輪的下半周，經過定滑輪上半周，由另一側放出繩尾。
  const fall = [[0, high - .184, -.042], [0, high - .218, -.111],
    [0, high - .289, -radius], [0, low + .13, -radius]];
  const arc = (y, start) => {
    for (let i = 0; i <= 14; i += 1) {
      const a = start + i * PI / 14;
      fall.push([0, y + radius * sin(a), radius * cos(a)]);
    }
  };
  arc(low, PI);
  fall.push([0, low + .13, radius], [0, high - .13, radius]);
  arc(high, 0);
  fall.push([0, high - .134, -.167], [0, high - .33, -.24],
    [.026, -1.18, -.315], [.081, -1.607, -.328], [.132, -1.946, -.318],
    [.156, -2.091, -.301]);
  line(fall, .021, 138);
  for (const y of [-2.058, -2.038, -2.018]) {
    add('hemp', new THREE.TorusGeometry(.022, .006, 5, 13).rotateX(PI / 2), .148, y, -.308);
  }
  line([[0, low - .212, 0], [0, low - .291, 0], [0, low - .342, -.064],
    [0, low - .413, -.057], [0, low - .444, 0], [0, low - .423, .07],
    [0, low - .358, .105]], .023, 24, brass);
});

// 門板前表面 z=0。橫閂壓在門面外，鐵扣與立柱分開，中央留下開合縫。
const latch = assembly(94, ({ add, plate, boss }) => {
  for (const s of sides) {
    plate(oak, s * .128, 4.529, .024, .21, 8.744, .095, .016);
    for (const y of [1.03, 3.5, 6.3]) {
      plate(oak, 2.98 * s, y, .075, 5.44, .339, .176, .019);
      plate(brass, 4.679 * s, y, .184, 2.279, .14, .055, .008);
      const pin = new THREE.CylinderGeometry(.088, .087, .429, 12);
      add(brass, pin, 5.717 * s, y, .233);
      for (const u of [.35, 1.7, 2.97, 3.64, 4.19, 4.82, 5.46]) {
        boss(u * s, y, u < 3.5 ? .167 : .219, .054);
      }
      for (const h of [-.14, .14]) boss(5.717 * s, y + h, .307, .047);
    }
    for (const [y, rise] of [[2.265, 2.05], [4.9, 2.38]]) {
      plate(oak, s * 2.98, y, .064, Math.hypot(5.22, rise), .214, .135, .021,
        -s * Math.atan2(rise, 5.22));
    }
    const x = s * .451;
    const y = 2.372;
    plate(brass, x, y, .069, .583, .581, .059, .021, PI / 4);
    plate('dark', x, y, .106, .457, .457, .047, .014, PI / 4);
    boss(x, y, .146, .207, .059);
    add(brass, new THREE.TorusGeometry(.171, .016, 7, 34), x, y, .178);
    for (let j = 0; j < 12; j += 1) {
      const a = j * PI / 6;
      boss(x + .127 * cos(a), y + .127 * sin(a), .178, .021);
    }
    boss(x, y, .205, .081, .117);
    add(brass, new THREE.TorusGeometry(.184, .034, 10, 40), x, y - .177, .259);
    add(brass, new THREE.TorusGeometry(.054, .019, 7, 18).rotateY(PI / 2), x, y, .262);
    plate(brass, s * .72, 3.019, .322, .166, .578, .071, .011);
    for (const dy of [-1, 1]) {
      plate(brass, s * .72, 3.019 + dy * .238, .159, .166, .124, .297);
      boss(s * .72, 3.019 + dy * .238, .358, .041);
    }
  }
  plate(oak, -.063, 3.014, .204, 2.62, .273, .146, .018);
  for (const x of [-1.235, 1.1]) plate(brass, x, 3.014, .205, .078, .288, .162);
});

// 槳柄以圓截面起，進入槳葉後逐漸壓薄。色帶沿葉緣延伸，不以平面貼花取代側面。
const rack = assembly(57, ({ add, plate }) => {
  for (const side of sides) {
    const z = side * 1.198;
    plate(oak, .148, .03, z, .293, 1.361, .153, .017);
    for (const y of [-.433, 0, .433]) {
      plate(oak, -.112, y - .078, z, .304, .072, .091);
      plate(brass, -.247, y - .009, z, .043, .13, .093);
      const peg = new THREE.CylinderGeometry(.039, .044, .062, 12).rotateZ(PI / 2);
      add(brass, peg, -.02, y + .139, z);
    }
  }
  const blade = [[-2.52, .001, .001], [-2.511, .069, .009], [-2.477, .11, .013],
    [-2.412, .129, .016], [-2.276, .137, .019], [-2.12, .137, .022], [-2, .135, .023],
    [-1.86, .13, .024], [-1.65, .108, .028], [-1.55, .084, .033], [-1.45, .057, .039],
    [-1.349, .045, .045], [-1.2, .042, .042], [1.28, .043, .043], [1.68, .047, .047],
    [1.898, .047, .047], [1.94, .032, .032], [1.96, .026, .026], [2.26, .026, .026],
    [2.288, .038, .038], [2.313, .036, .036], [2.326, .001, .001]];
  for (const row of [-1, 0, 1]) {
    function turn(name, shape, trim = 0) {
      const geo = new THREE.LatheGeometry(shape.map(([z, r]) => new THREE.Vector2(r + trim, z)), 16);
      const { position } = geo.attributes;
      for (let i = 0; i < position.count; i += 1) {
        const [, r, d] = shape[i % shape.length];
        position.setX(i, position.getX(i) * (d + trim) / (r + trim));
      }
      geo.computeVertexNormals();
      geo.rotateX(PI / 2).rotateZ(row * .132);
      if (row === 0) geo.rotateY(PI);
      add(name, geo, -.119, row * .433, .061 * row);
    }
    turn(oak, blade);
    turn('paint', blade.slice(4, 7), .002);
    turn(brass, blade.slice(6, 8), .001);
    for (let i = 0; i < 10; i += 1) {
      const wrap = new THREE.TorusGeometry(.045, .006, 5, 14);
      add('hemp', wrap, -.119, row * .433, (row ? 1 : -1) * (.86 + i * .012) + .061 * row);
    }
  }
});

export function hoist(b, x, y, z, yaw = 0) {
  for (const [material, geo] of gear) b.add(material, geo, x, y, z, yaw);
}

export function boatHardware(b, x, length) {
  for (const [material, geo] of latch) b.add(material, geo, x, 0, 2.321 - length);
  const s = Math.sign(x);
  for (const [material, geo] of rack) {
    b.add(material, geo, x + 5.919, 2.571, -.275 * length);
    if (length > 24) b.add(material, geo, x - 5.919, 2.438, -.595 * length, PI);
  }
  hoist(b, x + 4.69 * s, 4.436, -.12 * length, s === 1 ? 0 : PI);
}
