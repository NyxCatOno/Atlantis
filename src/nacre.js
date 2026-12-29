import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 扇貝放射肋、捲邊與嵌珠。大小兩級共用，沒有為每個龕位另開繪製批次。
function palmette(wSeg = 10, hSeg = 10) {
  const parts = [];
  for (let i = -5; i <= 5; i += 1) {
    const t = i / 5;
    const petal = new THREE.SphereGeometry(1, wSeg, hSeg);
    petal.scale(.0155, .101 - .029 * t * t, .018);
    petal.translate(0,.067-.03*t*t,0);
    petal.rotateZ(t*1.26);
    parts.push(petal);
  }
  const result = mergeGeometries(parts);
  if (wSeg > 5) {
    result.userData.distant = palmette(5, 4);
    result.userData.nearDistance = 6.5;
  }
  result.userData.detailDistance = 26;
  return result;
}

export default function nacre(b) {
  const fan = palmette();
  const rim = new THREE.TorusGeometry(.103,.008,7,32);
  rim.userData.detailDistance = 24;
  const chain = [];
  for (let i = 0; i < 16; i += 1) {
    const t = Math.PI * i / 8;
    chain.push(new THREE.SphereGeometry(.009, 6, 4).translate(.085*Math.cos(t),.085*Math.sin(t),0));
  }
  const drops = mergeGeometries(chain);
  drops.userData.detailDistance = 22;
  return (y) => {
    b.add('bronze', rim, 0, y+.43, .708);
    b.add('gold', drops, 0, y+.43, .711);
    b.add('gold', fan, 0, y+.411, .736, 0, 0, 0, .305,.39,.44);
    for (const s of [-1, 1]) {
      b.add('gold', fan, s * .901, y + .382, .631, 0, 0, s * -.42, .78, .93, .92);
      b.box('bronze', s*.521, y+.43, .612, .579,.012,.019);
      b.box('gold', s*.52, y+.454, .615, .582,.008,.014);
      b.add('bronze', fan, s * 1.014, y + 2.675, -.446, 0, 0, Math.PI, .96, 1.53, 1.62);
    }
  };
}
