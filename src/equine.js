import * as THREE from 'three';

// 單一鑄體由不同深度的肌群建立。用緊包圍盒寫入距離場，僅在曲面穿過的
// 格子建立頂點。頸背、肩胛至前臂及後腿的肌理連續，不必用球體掩蓋關節。
function mould() {
  const step = 0.019;
  const width = 52;
  const height = 164;
  const depth = 174;
  const plane = width * height;
  const grid = new Float32Array(plane * depth).fill(1);
  const origin = [-0.49, -0.14, -1.46];
  const limit = [width - 1, height - 1, depth - 1];
  const strides = [1, width, plane];
  // 橢圓斷面的漸縮曲軸，負數混合半徑刻出眼窩和鼻孔。
  function draw(a, b, ra, rb, scaleX, ease) {
    const [x0, y0, z0] = a;
    const dx = (b[0] - x0) / scaleX;
    const dy = b[1] - y0;
    const dz = b[2] - z0;
    const length = Math.max(0.00001, dx * dx + dy * dy + dz * dz);
    const blend = Math.abs(ease);
    const pad = Math.max(ra, rb) + blend + step * 2;
    const low = a.map((v, i) => Math.max(1,
      Math.floor((Math.min(v, b[i]) - pad - origin[i]) / step)));
    const high = a.map((v, i) => Math.min(limit[i] - 1,
      Math.ceil((Math.max(v, b[i]) + pad - origin[i]) / step)));
    for (let z = low[2]; z <= high[2]; z += 1) {
      const w = z * step + origin[2] - z0;
      for (let y = low[1]; y <= high[1]; y += 1) {
        const v = y * step + origin[1] - y0;
        const base = z * plane + y * width;
        const dot = dy * v + dz * w;
        for (let x = low[0]; x <= high[0]; x += 1) {
          const id = base + x;
          const u = (x * step + origin[0] - x0) / scaleX;
          const t = Math.max(0, Math.min(1, (u * dx + dot) / length));
          const ax = u - dx * t;
          const ay = v - dy * t;
          const az = w - dz * t;
          const d = Math.sqrt(ax * ax + ay * ay + az * az) - (ra + (rb - ra) * t);
          const current = ease < 0 ? -grid[id] : grid[id];
          const h = Math.max(0, blend - Math.abs(current - d));
          const dist = Math.min(current, d) - 0.25 * h * h / blend;
          grid[id] = ease < 0 ? -dist : dist;
        }
      }
    }
  }

  function surface() {
    const index = new Int32Array(grid.length).fill(-1);
    const pos = [];
    const faces = [];
    const edges = [];
    for (let corner = 0; corner < 8; corner += 1) {
      strides.forEach((stride, axis) => {
        if (corner & (1 << axis)) return;
        const x = corner & 1;
        const y = (corner >> 1) & 1;
        const z = corner >> 2;
        const delta = x + y * width + z * plane;
        edges.push([delta, delta + stride, x, y, z, axis]);
      });
    }
    for (let z = 0; z < depth - 1; z += 1) {
      for (let y = 0; y < height - 1; y += 1) {
        for (let x = 0; x < width - 1; x += 1) {
          const i = z * plane + y * width + x;
          if (Math.abs(grid[i]) > step * 3) continue;
          let cx = 0;
          let cy = 0;
          let cz = 0;
          let hits = 0;
          for (let e = 0; e < 12; e += 1) {
            const edge = edges[e];
            const a = grid[i + edge[0]];
            const b = grid[i + edge[1]];
            if ((a < 0) === (b < 0)) continue;
            const offset = a / (a - b);
            const axis = edge[5];
            cx += edge[2] + (axis === 0 ? offset : 0);
            cy += edge[3] + (axis === 1 ? offset : 0);
            cz += edge[4] + (axis === 2 ? offset : 0);
            hits += 1;
          }
          if (hits === 0) continue;
          const current = pos.length / 3;
          index[i] = current;
          pos.push((x + cx / hits) * step + origin[0],
            (y + cy / hits) * step + origin[1], (z + cz / hits) * step + origin[2]);
          for (let axis = 0; axis < 3; axis += 1) {
            if ((grid[i] < 0) === (grid[i + strides[axis]] < 0)) continue;
            const a = strides[(axis + 1) % 3];
            const b = strides[(axis + 2) % 3];
            const p = index[i - a];
            const q = index[i - a - b];
            const r = index[i - b];
            if (p < 0 || q < 0 || r < 0) continue;
            if (grid[i] < 0) faces.push(current, p, q, current, q, r);
            else faces.push(current, r, q, current, q, p);
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setIndex(faces);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    return geo;
  }
  return { draw, surface };
}

const sides = [-1, 1];

// 馬身以鬐甲高 1.62 為基準，軀幹繞髖部旋轉。三組前肢分別伸展、屈膝和騰起。
// 同組的左右馬交換領先腳，頸部另作微小轉向。
export default function equine(pose, standing = false) {
  const { draw, surface } = mould();
  const pitch = standing ? 0 : [0.012, 0.104, 0.298][pose];
  const bend = standing ? 0 : [-0.038, 0.038, 0.014][pose];
  const rise = (x, y, z) => [
    x,
    1.29 + (y - 1.29) * Math.cos(pitch) + (z + 0.54) * Math.sin(pitch),
    -0.54 + (z + 0.54) * Math.cos(pitch) - (y - 1.29) * Math.sin(pitch),
  ];
  const neck = (x, y, z) => rise(x + bend * Math.max(0, z - 0.45) ** 2, y, z);
  const muscle = (a, b, r, s, w, e) => draw(rise(...a), rise(...b), r, s, w, e);
  const line = (a, b, r, s, w, e) => draw(neck(...a), neck(...b), r, s, w, e);
  const feet = [];
  // 胸腹、腰、臀、肩峰和胸骨。
  muscle([0, 1.264, -0.316], [0, 1.235, 0.233], 0.285, 0.346, 0.85, 0.094);
  muscle([0, 1.325, -0.592], [0, 1.359, -0.39], 0.267, 0.231, 0.95, 0.075);
  muscle([0, 1.28, 0.29], [0, 1.255, 0.528], 0.331, 0.235, 0.813, 0.08);
  muscle([0, 1.523, 0.17], [0, 1.535, 0.407], 0.078, 0.099, 0.81, 0.079);
  muscle([0, 1.219, 0.492], [0, 1.062, 0.583], 0.235, 0.148, 0.91, 0.054);
  // 弓頸由項韌帶與下頜兩條輪廓夾成，喉下留出凹口。
  line([0, 1.379, 0.445], [0, 1.829, 0.728], 0.261, 0.174, 0.597, 0.077);
  line([0, 1.56, 0.43], [0, 1.91, 0.708], 0.135, 0.143, 0.578, 0.065);
  line([0, 1.904, 0.711], [0, 1.999, 0.951], 0.147, 0.117, 0.586, 0.062);
  line([0, 1.29, 0.643], [0, 1.863, 0.856], 0.132, 0.099, 0.733, 0.063);
  // 頭頂、顴弓、鼻梁和上下唇。
  line([0, 1.996, 0.941], [0, 1.928, 1.084], 0.123, 0.134, 0.883, 0.053);
  line([0, 1.928, 1.111], [0, 1.658, 1.329], 0.113, 0.069, 0.834, 0.038);
  line([0, 1.932, 0.978], [0, 1.841, 1.028], 0.153, 0.142, 0.678, 0.036);
  line([0, 1.801, 1.086], [0, 1.601, 1.289], 0.091, 0.053, 0.786, 0.036);
  line([0, 1.655, 1.296], [0, 1.611, 1.361], 0.083, 0.073, 1, 0.023);
  line([0, 1.595, 1.267], [0, 1.556, 1.32], 0.044, 0.044, 0.972, 0.013);
  sides.forEach((s) => {
    line([s * 0.078, 1.489, 0.54], [s * 0.086, 1.852, 0.885], 0.099, 0.032, 0.62, 0.025);
    line([s * 0.066, 1.927, 0.976], [s * 0.082, 1.832, 1.058], 0.099, 0.071, 0.579, 0.023);
    line([s * 0.104, 1.962, 1.065], [s * 0.101, 1.97, 1.113], 0.041, 0.026, 0.69, 0.017);
    line([s * 0.078, 1.888, 1.11], [s * 0.064, 1.769, 1.203], 0.036, 0.018, 0.636, 0.016);
    line([s * 0.134, 1.927, 1.095], [s * 0.128, 1.942, 1.101], 0.038, 0.033, 1, -0.013);
    line([s * 0.049, 1.674, 1.342], [s * 0.069, 1.642, 1.35], 0.039, 0.03, 0.95, 0.02);
    if (standing) {
      line([s * .071, 1.667, 1.385], [s * .084, 1.634, 1.37], .037, .029, 1, -.01);
    } else {
      line([s * 0.088, 1.665, 1.375], [s * 0.078, 1.641, 1.386], 0.027, 0.025, 1, -0.01);
    }

    // 後腿的脛部向後折至飛節，再由蹠骨向下延伸。
    const rear = s < 0;
    const hip = rise(s * 0.156, 1.334, -0.585);
    const stifle = [s * 0.158, 0.894, rear ? -0.48 : -0.286];
    const hock = [s * 0.142, 0.557, rear ? -0.918 : -0.634];
    const rearPastern = [s * 0.155, 0.16, rear ? -0.943 : -0.53];
    const hind = [s * 0.156, 0.069, rear ? -0.883 : -0.448];
    // 牽引馬以對稱站姿綁定骨架，神殿的鑄像仍保留三組騰躍姿勢。
    if (standing) {
      stifle[2] = -0.356;
      hock[2] = -0.748;
      rearPastern[2] = -0.704;
      hind[2] = -0.644;
    }
    draw(hip, stifle, 0.242, 0.143, 0.631, 0.07);
    draw(rise(s * 0.13, 1.29, -0.725), hock, 0.178, 0.035, 0.693, 0.036);
    draw(stifle, hock, 0.118, 0.06, 0.744, 0.039);
    if (standing) {
      draw([s * 0.154, 1.104, -0.587], hock, 0.192, 0.062, 0.639, 0.054);
      draw([s * 0.156, 0.851, -0.555], hock, 0.144, 0.052, 0.66, 0.036);
    }
    draw(hock, rearPastern, 0.051, 0.032, 0.805, 0.019);
    draw(rearPastern, hind, 0.051, 0.043, 0.888, 0.011);
    feet.push({ anchor: hind, tilt: 0 });

    const leading = s === 1;
    const wristPositions = leading
      ? [[0.764, 0.917], [0.99, 1.003], [1.351, 1.02]]
      : [[0.794, 0.707], [0.84, 0.579], [1.09, 0.805]];
    const fetlocks = leading
      ? [[0.526, 1.204], [0.687, 0.772], [1.201, 0.692]]
      : [[0.44, 0.545], [0.486, 0.583], [0.76, 0.652]];
    const hooves = leading
      ? [[0.49, 1.306, -1.16], [0.565, 0.733, 0.37], [1.084, 0.625, 0.55]]
      : [[0.313, 0.521, 0.17], [0.36, 0.582, 0.08], [0.63, 0.624, 0.21]];
    const shoulder = rise(s * 0.158, 1.271, 0.585);
    const elbow = rise(s * 0.165, 0.958, leading ? 0.573 : 0.437);
    const wrist = [s * 0.165, ...wristPositions[pose]];
    const frontPastern = [s * 0.141, ...fetlocks[pose]];
    const [y, z, tilt] = standing ? [0.069, 0.631, 0] : hooves[pose];
    const toe = [s * 0.145, y, z];
    if (standing) {
      elbow[2] = 0.49;
      wrist.splice(1, 2, 0.555, 0.584);
      frontPastern.splice(1, 2, 0.16, 0.571);
    }
    draw(rise(s * 0.143, 1.452, 0.338), shoulder, 0.142, 0.152, 0.756, 0.046);
    draw(shoulder, elbow, 0.155, 0.093, 0.73, 0.052);
    draw(elbow, wrist, 0.098, 0.046, 0.806, 0.021);
    draw(wrist, frontPastern, 0.05, 0.032, 0.85, 0.017);
    draw(frontPastern, toe, 0.048, 0.045, 0.917, 0.015);
    feet.push({ anchor: toe, tilt });
  });
  return { body: surface(), feet, neck, rise };
}
