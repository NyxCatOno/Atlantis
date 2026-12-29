import * as THREE from 'three';
import { bark, blade, branchingTree } from './botany.js';
import { canopy, leafLight, sprayMap } from './innerCanopy.js';

// 枝條漸次分岔，葉片尖端較亮。外圍的疏葉在斜照時讓日光透入樹冠。
function leaves(random) {
  const canvas = document.createElement('canvas');
  const size = 1024;
  canvas.width = size;
  canvas.height = size;
  const pen = canvas.getContext('2d');
  pen.translate(size / 2, size / 2);
  pen.scale(2, 2);
  function branch(length, depth, draw) {
    const bend = length * .126 * Math.sin(length * 2.89);
    if (draw) {
      pen.beginPath();
      pen.strokeStyle = '#74613a';
      pen.lineWidth = 0.64 + depth * 0.81;
      pen.moveTo(0, 0);
      pen.quadraticCurveTo(0, length * .5, bend, length);
      pen.stroke();
    }
    for (let i = 0; i < 8; i += 1) {
      const t = (i + .5) / 8;
      pen.save();
      pen.translate(bend * t * t, t * length);
      pen.rotate((i % 2 ? 1 : -1) * random(.42, 1.11));
      if (depth > 0) {
        branch(length * random(.39, .73), depth - 1, draw);
      } else {
        const light = random(.62, 1.1) * (.89 + t * .31);
        const width = random(2.1, 4.6);
        const height = random(10, 18);
        const yaw = random(-0.41, 0.41);
        if (draw && i % 3 !== 2) {
          pen.fillStyle = `rgb(${(97 - 38 * yaw) * light},${133 * light},${(62 + 45 * yaw) * light})`;
          blade(pen, width, height, yaw, 'grove');
        }
      }
      pen.restore();
    }
  }
  for (let i = 0; i < 15; i += 1) {
    pen.rotate(2.4);
    // 留出穿透整簇的窗隙，保留種子序列以免改動沿街植穴。
    branch(random(91, 134), 2, i % 3 === 0);
  }
  // 由外向內淡掉邊界，避免枝端在貼圖邊緣整排截斷。
  const taper = pen.createRadialGradient(0, 0, 121, 0, 0, 253);
  taper.addColorStop(0, '#ffffffff');
  taper.addColorStop(0.56, '#ffffffcb');
  taper.addColorStop(1, '#ffffff00');
  pen.globalCompositeOperation = 'destination-in';
  pen.fillStyle = taper;
  pen.fillRect(-257, -257, 514, 514);
  return sprayMap(pen, size, 'grove');
}

// 每條主枝各有朝天與朝外的兩束嫩枝。長短依採光面起伏，保留側面與下方的空隙。
function crowns(random) {
  const sprays = [];
  for (let layer = 0; layer < 4; layer += 1) {
    const t = layer / 3;
    const spread = .242 * (1 - .54 * t * t);
    for (let leaf = 0; leaf < 8; leaf += 1) {
      const bearing = (leaf + layer * .38) * Math.PI / 4;
      const base = .525 + .342 * t + random(-.092, .085);
      const width = random(.268, .438);
      const height = random(.263, .424);
      const tilt = random(-.47, .59);
      const variation = Array.from({ length: 4 }, () => random(0.75, 1.19));
      for (let tip = 0; tip < 2; tip += 1) {
        const y = base + tip * 0.051;
        const angle = bearing + tilt * 0.42 + tip * 0.39;
        const x = Math.sin(angle);
        const z = Math.cos(angle);
        const reach = spread * (0.74 + tilt * 0.25 + 0.31 * tip + 0.22 * variation[2]);
        const sprig = new THREE.PlaneGeometry(width, height, 2, 2);
        const { position, uv, normal } = sprig.attributes;
        const tint = [];
        for (let k = 0; k < position.count; k += 1) {
          const u = uv.getX(k) - 0.5;
          const v = uv.getY(k) - 0.5;
          const sag = .036 * Math.sin(leaf * 1.76 + k * 2.315 + layer);
          position.setZ(k, .044 - .244 * (u * u + v * v) + sag);
        }
        sprig.rotateZ(tilt * 1.52 + tip * 0.92);
        sprig.rotateX(-t * .71 + tilt - (1 - tip) * .78 + .19 * Math.sin(leaf * 4));
        sprig.rotateY(angle + 0.61 * tip);
        sprig.translate(x * reach + tilt * 0.046, y, z * reach + t * 0.043);
        for (let k = 0; k < position.count; k += 1) {
          const p = new THREE.Vector3().fromBufferAttribute(position, k);
          const n = new THREE.Vector3(p.x, p.y - 0.47, p.z).normalize();
          normal.setXYZ(k, n.x, n.y, n.z);
          const light = variation[k % 4] * (.71 + .29 * t + .14 * tip);
          tint.push(light, light, light * variation[0]);
        }
        sprig.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
        sprays.push(sprig);
      }
    }
  }
  return canopy(sprays, 'grove');
}

export default function groves(b, random) {
  const leaf = new THREE.MeshLambertMaterial({
    name: 'grove', vertexColors: true, map: leaves(random), side: THREE.DoubleSide, alphaTest: .38,
  });
  leafLight(leaf);
  const trunks = [branchingTree(-1), branchingTree(1)];
  const trees = [crowns(random), crowns(random)];
  return (x, z, size) => {
    const w = size * random(0.97, 1.51);
    const variety = Number(random(0, 1) > .5);
    const yaw = random(0, 6.28);
    // 小樹分枝跟著冠徑縮短，避免細枝穿出樹冠或探入走道。
    const radius = Math.min(0.38, 0.033 * w);
    b.add(bark, trunks[variety], x, size * .286, z, yaw, 0, 0, radius, size * .58, radius);
    const height = size * (1.08 + 0.172 * Math.sin(31 * yaw));
    b.add(leaf, trees[variety], x, 0, z, yaw, 0, 0, w, height, w * (0.91 + 0.19 * Math.sin(yaw)));
  };
}
