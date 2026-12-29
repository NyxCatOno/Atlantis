import * as THREE from 'three';

// 全部近景表面按橋孔或橋墩合併。面與倒角各有獨立法線，銅片折角不會像圓柱反光。
function facing() {
  const xyz = [];
  const rgb = [];
  const uv = [];
  const index = [];
  function quad(a, b, c, d, color, bottom = color) {
    const n = xyz.length / 3;
    for (const p of [a, b, c, d]) xyz.push(p.x, p.y, p.z);
    rgb.push(...bottom, ...bottom, ...color, ...color);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  function panel(point, u, v, end, top, du, dv, height, color, lower = color) {
    const corners = (x, y, h) => [
      point(u + x, v + y, h), point(end - x, v + y, h),
      point(end - x, top - y, h), point(u + x, top - y, h),
    ];
    const rim = corners(0, 0, 0);
    const front = corners(du, dv, height);
    quad(...front, color, lower);
    const shade = color.map((c) => c * .18);
    for (let i = 0; i < 4; i += 1) {
      const j = (i + 1) % 4;
      quad(rim[i], rim[j], front[j], front[i], color, shade);
    }
  }
  function geometry(distance) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    geo.userData.detailDistance = distance;
    return geo;
  }
  return { panel, quad, geometry };
}

// 兩側拱腹的楔石沿外立面延伸。中央淺拱腳高於側拱頂，不侵入船桅原有淨空。
// 保留原橋面與石拱本體，內襯只在靠近橋下時繪製。
export function soffit() {
  const { panel, geometry } = facing();
  const crossing = (x, z, h) => new THREE.Vector3(x, 10.41 - .034 * x * x - h, z);
  const stone = (i) => {
    const c = .76 + .117 * Math.sin(1.28 * i + 4.17 * Math.sin(1.9 * i));
    return [c, c * .982, c * .93];
  };
  const spring = 5.66;
  const pitch = 2 * spring / 17;
  for (let i = 0; i < 17; i += 1) {
    const x = i * pitch - spring;
    let z = -9.61;
    const depth = 19.22 / 13;
    // 同一排下方的倒角深淺略有不同，交錯的短邊靠近橫肋收尾。
    const count = 13 + (i % 2);
    for (let j = 0; j < count; j += 1) {
      const end = j === count - 1 ? 9.61
        : -9.61 + depth * (j + 1 - .5 * (i % 2)) + .109 * Math.sin(4.37 * i + 1.96 * j);
      panel(crossing, x, z, x + pitch, end, .019, .017, .026 + .007 * Math.sin(i * 4 + j * 9),
        stone(i * 13 + j));
      z = end;
    }
    for (const s of [-1, 1]) {
      const mid = s * 9.805;
      panel(crossing, x, mid - .195, x + pitch, mid + .195, .027, .055, .139, stone(i));
    }
  }
  for (const s of [-1, 1]) {
    // 內襯和拱腹切分角度不同，預留弦高，讓砂漿面也完全蓋住舊拱腹。
    const wing = (a, x, h) => new THREE.Vector3(x, 3.55 + (1.004 * 5.49 - h) * Math.sin(a),
      (1.004 * 8.48 - h) * Math.cos(a));
    for (let i = 0; i < 19; i += 1) {
      const a = i * Math.PI / 19;
      const joint = 6.79 + .229 * Math.sin(i * 1.85);
      const cuts = s > 0 ? [5.604, joint, 7.925] : [-7.925, -joint, -5.604];
      for (let k = 0; k < 2; k += 1) {
        panel(wing, a, cuts[k], a + Math.PI / 19, cuts[k + 1], .0037, .029,
          .052 + .014 * Math.cos(i * 7 + k), stone(i * 2 + k));
      }
    }
  }
  return geometry(155);
}

// 分水尖墩兩面沿原有錐度包銅，靠近水面的板緣銅綠更厚，扣釘沿該面法線釘入。
export function cutwater() {
  const { panel, quad, geometry } = facing();
  const taper = (1.65 - 1.26) / 3.44;
  for (const side of [-1, 1]) {
    const normal = new THREE.Vector3(1, taper, side).normalize();
    const along = new THREE.Vector3(side, 0, -1).normalize();
    const across = new THREE.Vector3().crossVectors(normal, along);
    const skin = (u, y, h) => {
      const radius = 1.65 - taper * (y + .32) + .012 + h;
      const x = THREE.MathUtils.lerp(.116, radius, side > 0 ? u : 1 - u);
      return new THREE.Vector3(x, y, side * (radius - x));
    };
    function rivet(u, y) {
      const seat = skin(u + .004 * Math.cos(37 * y + 91 * u), y + .006 * Math.sin(81 * u), .018);
      const ring = (i, r, h) => seat.clone()
        .addScaledVector(along, r * Math.cos(i * Math.PI / 4))
        .addScaledVector(across, r * Math.sin(i * Math.PI / 4))
        .addScaledVector(normal, h);
      for (let i = 0; i < 8; i += 1) {
        const a = ring(i, .029, .006);
        const b = ring(i + 1, .029, .006);
        quad(ring(i, .044, -.002), ring(i + 1, .044, -.002), b, a,
          [.46, .47, .42], [.18, .21, .2]);
        quad(a, b, ring(i + 1, .012, .021), ring(i, .012, .021),
          [1.49, 1.34, 1.11], [.69, .76, .71]);
      }
      for (let i = 0; i < 3; i += 1) {
        quad(ring(0, .012, .021), ring(i * 2 + 1, .012, .021),
          ring(i * 2 + 2, .012, .021), ring(i * 2 + 3, .012, .021), [1.18, 1.08, .98]);
      }
    }
    for (let i = 0; i < 4; i += 1) {
      const y = .654 + i * .602;
      const seam = i % 2 ? .428 : .604;
      for (const [lo, hi] of [[0, seam], [seam, 1]]) {
        const tone = .79 + .113 * Math.cos(i * 4 + lo * 9 + side);
        const color = [tone * (.49 + .153 * i), tone, tone * (1.77 - .21 * i)];
        const lower = [color[0] * (.61 + .085 * i), color[1] * .85, color[2]];
        panel(skin, lo, y, hi, y + .602, .006, .012, .018, color, lower);
        for (const u of [lo + .049, hi - .049]) {
          rivet(u, y + .084);
          rivet(u, y + .516);
        }
      }
    }
  }
  return geometry(78);
}

export function facingMaterial(base) {
  const mat = base.clone();
  mat.vertexColors = true;
  mat.onBeforeCompile = base.onBeforeCompile;
  return mat;
}
