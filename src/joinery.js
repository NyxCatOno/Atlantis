import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 立面以一組木作和一組石作共用同一個實例矩陣，凹凸深度保留公尺。
// 小構件與窗洞依照同一個立面座標製作。框料按街屋的標準開間定寬。
function parts() {
  const shapes = [];
  const add = (geometry, x, y, z) => {
    geometry.translate(x, y, z);
    shapes.push(geometry);
  };
  const box = (x, y, z, width, height, depth, tilt = 0, yaw = 0) => {
    const geometry = new THREE.BoxGeometry(width, height, depth);
    geometry.rotateX(tilt);
    geometry.rotateY(yaw);
    add(geometry, x, y, z);
  };
  const finish = (range = 52) => {
    const geometry = mergeGeometries(shapes);
    geometry.userData.detailDistance = range;
    geometry.computeBoundingSphere();
    return geometry;
  };
  return { box, add, finish };
}

// 固定在實木雙扇門上的門鈸與扣環，圓環下緣稍微離開門面。
function knockers() {
  const metal = parts();
  for (const side of [-1, 1]) {
    const x = side * .161;
    metal.box(x, .045, .01, .159, .34, .022);
    metal.add(new THREE.CylinderGeometry(.104,.12,.025,16).rotateX(Math.PI / 2), x,.045,.016);
    metal.add(new THREE.TorusGeometry(.091,.009,5,16), x,.045,.034);
    metal.add(new THREE.SphereGeometry(.029,8,6), x,.065,.052);
    metal.add(new THREE.TorusGeometry(.088,.014,6,18).rotateX(-.14), x,-.021,.074);
    for (const sign of [-1,1]) {
      metal.add(new THREE.CylinderGeometry(.009,.013,.013,6).rotateX(Math.PI / 2),
        x + sign * .066,.049,.032);
      metal.add(new THREE.CylinderGeometry(.011,.018,.019,7).rotateX(Math.PI / 2),
        x, .045 + sign * .138, .032);
    }
  }
  return metal.finish(31);
}

const fittings = knockers();
const porch = parts();
for (let j = 0; j < 3; j += 1) {
  const run = .39 + .254 * (2 - j);
  porch.box(0, (.62 / 3) * (j + .5), run / 2, 1.27 - .07 * j, .62 / 3, run);
}
const steps = porch.finish(55);

function streetFace(front) {
  const { openings } = front.userData;
  const timber = parts();
  const stone = parts();
  const door = openings.find((bay) => bay.door);
  const floor = door.h / (.82 * 344 / 384);
  const dy = floor / 5;
  const dx = 1 / 18;
  for (const bay of openings) {
    const { x, y, w, h } = bay;
    const top = y + h;
    const mid = y + h * .5;
    if (bay.galleryColumn === 0) {
      timber.box(0, top + .063 * dy, .112, 1, .16 * dy, .246);
      timber.box(0, top + .15 * dy, .126, 1, .042 * dy, .31);
    } else if (bay.galleryColumn == null) {
      timber.box(x, top + .063 * dy, .112, w + .64 * dx, .16 * dy, .246);
      timber.box(x, top + .15 * dy, .126, w + .72 * dx, .042 * dy, .31);
    }
    for (const side of [-1,1]) {
      timber.box(x + side * (w * .5 + .036 * dx), mid,.051,.094 * dx,h,.138);
    }
    if (bay.door) {
      for (const side of [-1,1]) {
        stone.box(x + side * (.5 * w + .121 * dx),mid,.043,.115 * dx,h,.173);
        for (let i = 0; i < 4; i += 1) {
          const plank = w * (.064 + i * .125);
          timber.box(x + side * plank,mid,.031 + .007 * Math.cos(i*4 + x),w * .119,h,.065);
        }
        for (const v of [.31,.81]) {
          timber.box(x + side * w * .25,h * v,.102,w * .466,dy * .15,.083);
          for (const pin of [.056,.435]) {
            timber.add(new THREE.CylinderGeometry(.038, .058, .023, 7)
              .rotateX(Math.PI / 2).scale(dx, dy, 1), x + side * w * pin, h * v, .151);
          }
        }
      }
    } else {
      stone.box(x, y - .055 * dy,.098,w + .37 * dx,.119 * dy,.274);
      stone.box(x, y - .127 * dy,.073,w + .251 * dx,.042 * dy,.197);
      if (bay.mullion || !bay.shutter) timber.box(x,mid,.037,.061*dx,h,.079);
      const rail = bay.shutter ? .79 : .6;
      timber.box(x,y + rail*h,.051,w,.049 * dy,.051);
      if (bay.shutter) {
        const left = x - w * .5 + 2 / 768;
        const width = w * bay.shutter - 2 / 768;
        const pitch = (h - 11 / 384) / 8;
        for (let j = 0; j < 8; j += 1) {
          timber.box(left + width*.5,top - 4/384 - pitch*(j+.5),.048,width,pitch*.88,.038,-.12);
        }
        timber.box(left + width - .026 * dx,mid,.077,.052 * dx,h*.91,.043);
      } else {
        // 頂部小格柵讓開窗仍保有遮陽的深度，視線下緣維持通透。
        for (const sign of [-1,1]) {
          timber.box(x + w * sign * .24,top - h*.2,.045,.036 * dx,h*.4,.061);
        }
      }
    }
  }
  return { wood: timber.finish(57), sill: stone.finish(60), door };
}

const cache = new WeakMap();

export function streetJoinery(b, front, w, h, d, close) {
  if (!cache.has(front)) cache.set(front, streetFace(front));
  const { wood, sill, door } = cache.get(front);
  for (let face = close ? 1 : 0; face < 4; face += 1) {
    const width = face % 2 ? d : w;
    const depth = face % 2 ? w : d;
    b.group(0, 0, 0, face * Math.PI / 2, () => {
      b.add('wood', wood, 0, 0, depth / 2, 0, 0, 0, width, h, 1);
      b.add('limestone', sill, 0, 0, depth / 2, 0, 0, 0, width, h, 1);
      // 三階踏石正好銜接原有的 62 公分高石腳。
      b.add('limestone', steps, width * door.x, 0, depth / 2, 0, 0, 0, width * door.w, 1, 1);
      const grip = Math.min(1.78, h * door.h * .542);
      b.add('bronze', fittings, width * door.x, grip, depth / 2 + .07);
    });
  }
}

// 北庭等宮舍採用實際寬高。每棟都可混用半開的板扇與有上櫺的通風窗。
function palaceCasement(code) {
  const frame = parts();
  for (const side of [-1, 1]) {
    frame.box(side * .844,0,.245,.091,2.24,.145);
    frame.box(side * .438,.86,.232,.047,.52,.063);
    const angle = (code === 0 || code === 3) ? 0 : side * (code === 1 ? .53 : 1.04);
    if ((code === 2 && side === 1) || code === 3) continue;
    const width = .694;
    const x = side * (.8 - Math.cos(angle) * width / 2);
    const z = .249 + Math.abs(Math.sin(angle)) * width / 2;
    for (let j = 0; j < 7; j += 1) {
      frame.box(x,-.992 + .238*j,z,width,.211,.052,-.075,angle);
    }
    for (const edge of [-1,1]) {
      frame.box(x + edge*.315*Math.cos(angle),-.268,z - edge*.315*Math.sin(angle) + .022,
        .057,1.68,.09,0,angle);
    }
  }
  frame.box(0,.616,.259,1.66,.084,.101);
  frame.box(0,-1.054,.244,1.66,.083,.094);
  return frame.finish(72);
}

const palacePanels = [0,1,2,3].map(palaceCasement);
export function palaceJoinery(b, center, bottom, high, door, variant) {
  if (door) {
    b.add('bronze', fittings, center, 1.55, .173);
    return;
  }
  const code = Math.abs(variant) % 4;
  b.add(code === 1 ? 'teal' : 'wood', palacePanels[code], center, bottom + high * .5, 0);
}
