import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import blockLibrary from './chamfer.js';

// 原點為燈盞底面，正 Z 指向柱外。銅背板嵌進柱槽，以兩道卷草承接圓托。
// 開口留在兩卷之間，從階下仰視可以看到鏤空和承盤下的邊線。
export function corbel() {
  const block = blockLibrary();
  const bronze = [];
  const brass = [];
  const plate = (w,h,d,y,z) => block(w,h,d,.013).clone().scale(w,h,d).translate(0,y,z);
  const spin = (profile) => new THREE.LatheGeometry(
    profile.map(([r,y]) => new THREE.Vector2(r,y)), 40,
  );
  bronze.push(
    plate(.452,.598,.24,-.287,-.238),
    plate(.509,.092,.484,-.064,-.174),
    spin([[0,-.152],[.142,-.152],[.187,-.127],[.291,-.078],[.313,-.067],
      [.313,-.036],[.32,-.025],[.32,-.011],[.307,.004],[0,.004]]),
  );
  brass.push(
    spin([[.308,-.064],[.317,-.06],[.317,-.051],[.308,-.048]]),
    spin([[.205,-.12],[.212,-.121],[.228,-.111],[.225,-.106]]),
  );
  for (const side of [-1,1]) {
    const x = side*.104;
    const joint = [[-.536,-.143],[-.482,-.076],[-.362,-.034],[-.286,.064],
      [-.264,.179],[-.176,.214],[-.135,.138],[-.185,.093],[-.221,.139]];
    const path = new THREE.CatmullRomCurve3(joint.map(([y,z]) => new THREE.Vector3(x,y,z)));
    bronze.push(new THREE.TubeGeometry(path,32,.034,8));
    brass.push(new THREE.SphereGeometry(.036,10,7).translate(x,-.221,.139));
    const tab = new THREE.CylinderGeometry(.042,.055,.019,12).rotateX(Math.PI/2);
    const bolt = new THREE.SphereGeometry(.029,9,6).scale(1,1,.56);
    for (const y of [-.207,-.491]) {
      bronze.push(tab.clone().translate(side*.165,y,-.112));
      brass.push(bolt.clone().translate(side*.165,y,-.098));
    }
  }
  return [mergeGeometries(bronze), mergeGeometries(brass)];
}

export function supportMatrix(matrix, lamp) {
  const { x, y, z } = lamp;
  const side = Math.abs(x) > 24;
  const facing = side ? Math.sign(x)*Math.PI/2 : z < -21 ? Math.PI : 0;
  matrix.makeRotationY(facing);
  if (side) matrix.scale(new THREE.Vector3(.92, .92, .92));
  return matrix.setPosition(x, y, z);
}
