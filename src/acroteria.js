import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { PI, sin, cos } = Math;
const tau = 2 * PI;

// 沿海神殿的長邊安裝十三瓣棕櫚葉瓦當。每片葉子有自己的縱脊和外翻的葉緣。
function anthemion() {
  const vertices = [];
  const colours = [];
  const faces = [];
  for (let k = -6; k <= 6; k += 1) {
    const dir = k * .263;
    const start = vertices.length / 3;
    for (let i = 0; i <= 9; i += 1) {
      const t = .5 - .5 * cos(PI * i / 9);
      const a = dir * (1.21 - .21 * t);
      const radius = .132 + t * (1.004 - .421 * (k / 6) ** 2);
      const open = sin(PI * t) ** .61;
      for (let j = -3; j <= 3; j += 1) {
        const v = j / 3;
        const width = v * (.027 + .089 * t ** .65) * (.18 + open);
        const fold = (1 - v * v) * open;
        vertices.push(radius * sin(a) + width * cos(a), .197 + radius * cos(a) - width * sin(a),
          .036 + .09 * fold + .026 * cos(2 * PI * v) * open);
        const shade = .41 + .56 * fold + .14 * t;
        colours.push(shade, shade, shade * .92);
        if (i > 0 && j > -3) {
          const c = start + 7 * i + j + 3;
          faces.push(c, c - 1, c - 8, c - 8, c - 7, c);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  geo.userData.detailDistance = 215;
  return geo;
}

function ornaments() {
  const egg = new THREE.SphereGeometry(1, 10, 8);
  const p = egg.attributes.position;
  for (let i = 0; i < p.count; i += 1) {
    const width = .81 + .25 * p.getY(i);
    p.setXYZ(i, p.getX(i) * width * .173, .21 * p.getY(i), p.getZ(i) * .123);
  }
  egg.computeVertexNormals();
  const dart = new THREE.OctahedronGeometry(1).scale(.049, .217, .098).translate(.194, .002, -.037);
  dart.deleteAttribute('uv');
  const round = egg.toNonIndexed();
  round.deleteAttribute('uv');
  const geo = mergeGeometries([round, dart]);
  geo.userData.detailDistance = 109;
  return geo;
}

// 入口的鼓形三槽板、釘頭和蛋鏢飾，底部與上層出挑各有不同深度。
export function entablature(b) {
  const egg = ornaments();
  return (w, bays) => {
    const pitch = w / bays;
    b.box('bronze', 0, 21.175, 2.66, w + .41, .447, .123);
    b.box('gold', 0, 21.413, 2.711, w + .43, .072, .134);
    b.box('gold', 0, 20.944, 2.684, w + .56, .08, .129);
    for (let i = 0; i < bays; i += 1) {
      const x = (i + .5) * pitch - w / 2;
      for (let k = 0; k < 8; k += 1) {
        b.add('silver', egg, x + (k - 3.5) * pitch / 8, 21.169, 2.728);
      }
      b.box('gold', x, 18.81, 2.199, 1.19, .104, .222);
      for (const s of [-1, 1]) {
        b.box('oceanBlue', x + s * .198, 19.932, 2.249, .109, 1.451, .096);
        b.box('bronze', x + s * .348, 19.932, 2.237, .046, 1.59, .104);
      }
      for (let k = 0; k < 6; k += 1) b.cyl('gold', x + .188 * (k - 2.5), 18.672, 2.209, .059, .082, .183, 9);
    }
  };
}

export function ridge(b, z) {
  const palm = anthemion();
  const petals = b.mats.gold.clone();
  petals.vertexColors = true;
  petals.side = THREE.DoubleSide;
  petals.onBeforeCompile = b.mats.gold.onBeforeCompile;
  petals.name = '棕櫚葉瓦當';
  const cover = new THREE.CylinderGeometry(.127, .127, 26.55, 8, 1, true, 0, PI);
  cover.userData.detailDistance = 244;
  for (const s of [-1, 1]) {
    for (let i = -30; i <= 30; i += 1) {
      const offset = z + 1.642 * i;
      b.group(26.14 * s, 73.27, offset, s * PI / 2, () => {
        b.add(petals, palm, 0, 0, 0);
        b.cyl('gold', 0, .256, .108, .16, .19, .124, 14, 0, PI / 2);
        b.box('silver', 0, .052, 0, 1.529, .198, .42);
      });
      b.add('silver', cover, 13.11 * s, 76.871, offset, 0, 0, s * Math.atan2(26, 6.8) + (s < 0 ? PI : 0));
    }
    for (const tip of [-1, 1]) {
      b.group(24.86 * s, 73.97, z + 49.776 * tip, tip < 0 ? PI : 0, () => {
        b.add(petals, palm, 0, 0, 0, 0, 0, 0, 1.69, 1.21, 1.5);
        b.cyl('bronze', 0, .264, .014, .317, .346, .22, 18, 0, PI / 2);
        b.cyl('gold', 0, .268, .139, .254, .276, .084, 18, 0, PI / 2);
      });
    }
  }
}

// 藻井底板有象牙色分塊、凹入的藍色菱格與錘揲金星。星角的中脊保留高光。
export function inlay(b) {
  const starVertices = [];
  const indices = [];
  for (let i = 0; i < 8; i += 1) {
    const a = tau * i / 8;
    const r = i % 2 ? 1.087 : 1.389;
    const start = starVertices.length / 3;
    for (const [d, offset, h] of [[.272, -.28, .039], [r, 0, .059], [.272, .28, .039], [.43, 0, -.056]]) {
      starVertices.push(d * sin(a + offset), h, d * cos(a + offset));
    }
    indices.push(start, start + 3, start + 1, start + 1, start + 3, start + 2);
  }
  const star = new THREE.BufferGeometry();
  star.setAttribute('position', new THREE.Float32BufferAttribute(starVertices, 3));
  star.setIndex(indices);
  star.computeVertexNormals();
  star.userData.detailDistance = 104;
  const rays = b.mats.gold.clone();
  rays.onBeforeCompile = b.mats.gold.onBeforeCompile;
  rays.side = THREE.DoubleSide;
  return (x, y, z) => {
    b.box('ivory', x, y + .231, z, 3.518, .084, 3.518);
    b.box('silver', x, y + .164, z, 2.354, .046, 2.354, PI / 4);
    b.box('oceanBlue', x, y + .14, z, 2.184, .052, 2.184, PI / 4);
    b.add(rays, star, x, y + .044, z);
    for (const u of [-1, 1]) {
      for (const v of [-1, 1]) {
        b.cyl('bronze', x + u * 1.254, y + .16, z + v * 1.254, .183, .154, .09, 12);
        b.cyl('gold', x + u * 1.254, y + .103, z + v * 1.254, .112, .071, .064, 12);
      }
    }
  };
}
