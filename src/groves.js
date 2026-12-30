import * as THREE from 'three';
import { bark, blade, branchingTree } from './botany.js';
import { canopy, leafLight, sprayMap } from './innerCanopy.js';
import { frondPattern } from './frondPattern.js';

// 枝條漸次分岔，葉片尖端較亮。外圍的疏葉在斜照時讓日光透入樹冠。
function leaves(random) {
  const canvas = document.createElement('canvas');
  const size = 1024;
  canvas.width = size;
  canvas.height = size;
  const pen = canvas.getContext('2d');
  pen.translate(size / 2, size / 2);
  pen.scale(2, 2);
  const pattern = frondPattern(pen, size, 'grove');
  function branch(length, depth, draw, base = 0) {
    const bend = length * .126 * Math.sin(length * 2.89);
    const rise = length * .39 * Math.sin(length * .73);
    if (draw) {
      pen.beginPath();
      pen.strokeStyle = '#74613a';
      pen.lineWidth = 0.64 + depth * 0.81;
      pen.moveTo(0, 0);
      pen.quadraticCurveTo(0, length * .5, bend, length);
      pen.stroke();
      pattern.twig(length, bend, pen.lineWidth, base, rise);
    }
    for (let i = 0; i < 8; i += 1) {
      const t = (i + .5) / 8;
      pen.save();
      pen.translate(bend * t * t, t * length);
      pen.rotate((i % 2 ? 1 : -1) * random(.42, 1.11));
      if (depth > 0) {
        // Leave the first fork bare where the five fans meet. Still sample
        // its full growth sequence, since the street layout shares this seed.
        const covered = depth === 2 && i === 0;
        branch(length * random(.39, .73), depth - 1, draw && !covered, base + rise * t);
      } else {
        const light = random(.62, 1.1) * (.89 + t * .31);
        const width = random(2.1, 4.6);
        const height = random(10, 18);
        const yaw = random(-0.41, 0.41);
        if (draw && i % 3 !== 2 && Math.abs(yaw) > .065) {
          pen.fillStyle = `rgb(${(97 - 38 * yaw) * light},${133 * light},${(62 + 45 * yaw) * light})`;
          pattern.blade(width * .79, height * .88, yaw, base + rise * t);
          blade(pen, width * .79, height * .88, yaw, 'grove');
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
  const map = sprayMap(pen, size, 'grove');
  pattern.attach(map);
  return map;
}

// Each woody fork carries a branching fan and a higher, off-centre flush.
// Use the existing planting RNG sequence so changes here never move other trees.
function crowns(random, tips) {
  const sprays = [];
  const p = new THREE.Vector3();
  tips.forEach(([x, y, z], index) => {
    const angle = Math.atan2(x, z);
    const sway = random(-.092, .085);
    const width = random(.268, .407);
    const height = random(.268, .391);
    const tilt = random(-.47, .59);
    const variation = Array.from({ length: 4 }, () => random(.75, 1.19));
    for (let tip = 0; tip < 2; tip += 1) {
      const bearing = angle + tilt + tip * (index % 2 ? .92 : -.92);
      const phase = index * 2.396 + tip * 4.17;
      const roll = .56 * Math.sin(phase + tilt) + tip * .36;
      const sprig = new THREE.PlaneGeometry(width, height, 2, 2);
      const { position, uv, normal } = sprig.attributes;
      const tint = [];
      for (let k = 0; k < position.count; k += 1) {
        const u = uv.getX(k) - .5;
        const v = uv.getY(k) - .5;
        // Stagger the five lateral forks in depth. The first rosette
        // bends back to the trunk while the upper flush turns skyward.
        // Keep the central node fixed on the original woody tip.
        const r = Math.hypot(u, v);
        const azimuth = Math.atan2(v, u);
        const swing = Math.sin(phase + 3 * azimuth);
        const lobe = Math.cos(phase * 3.7 + 5 * azimuth);
        const lean = .31 * swing + .18 * lobe + .19 * Math.cos(azimuth - roll);
        const depth = r * (lean - .42 * r - .12) + v * sway + u * v * roll;
        const span = 1.11 + .12 * swing + .09 * lobe - .17 * r;
        position.setXYZ(k, u * width * variation[0] * span + v * sway,
          v * height * variation[1] * span + u * tilt * .12, width * depth);
      }
      sprig.rotateZ(tilt * 1.24 + tip * .73);
      sprig.rotateX(-.24 - tip * .84 + .86 * tilt);
      sprig.rotateY(bearing);
      sprig.translate(x + tip * .073 * Math.sin(bearing), y + tip * (.094 + sway * .48),
        z + tip * .073 * Math.cos(bearing));
      for (let k = 0; k < position.count; k += 1) {
        p.fromBufferAttribute(position, k);
        const n = new THREE.Vector3(p.x, p.y - .54, p.z);
        n.x += (p.x - x) * 2.35;
        n.y += (p.y - y) * 2.03;
        n.z += (p.z - z) * 2.35;
        n.normalize();
        normal.setXYZ(k, n.x, n.y, n.z);
        const light = variation[k % 4] * (.64 + .32 * y + .09 * tip + .11 * n.y);
        tint.push(light, light, light * variation[0]);
      }
      sprig.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
      sprays.push(sprig);
    }
  });
  return canopy(sprays, 'grove');
}

export default function groves(b, random) {
  const leaf = new THREE.MeshLambertMaterial({
    name: 'grove', vertexColors: true, map: leaves(random), side: THREE.DoubleSide, alphaTest: .38,
  });
  leafLight(leaf);
  const trunks = [branchingTree(-1), branchingTree(1)];
  const trees = trunks.map(({ userData }) => crowns(random, userData.tips));
  return (x, z, size) => {
    const w = size * random(0.97, 1.51);
    const variety = Number(random(0, 1) > .5);
    const yaw = random(0, 6.28);
    // 小樹分枝跟著冠徑縮短，避免細枝穿出樹冠或探入走道。
    const radius = Math.min(0.38, 0.033 * w);
    b.add(bark, trunks[variety], x, size * .286, z, yaw, 0, 0, radius, size * .58, radius);
    // Undo the collision cylinder scaling applied by branchingTree.
    const spread = radius / .038;
    b.add(leaf, trees[variety], x, 0, z, yaw, 0, 0, spread, size, spread);
  };
}
