import * as THREE from 'three';

// 第一圈埋在肩披內，末端轉入下頜。頸根的兩側以胸鎖乳突肌的斜線提起。
export default function collar(p, pivot, rotation, detail) {
  const n = detail ? 48 : 18;
  const rows = [
    [-.132,.082,.066], [-.093,.118,.088], [-.072,.111,.081],
    [-.057,.094,.075], [-.046,.081,.071], [-.041,.084,.075],
    [-.032,.082,.072], [-.03,.076,.068], [-.02,.069,.062],
    [.005,.061,.059], [.026,.059,.062], [.048,.064,.065],
    [.066,.069,.069], [.086,.063,.051],
  ];
  const points = [];
  const tint = [];
  const indices = [];
  const v = new THREE.Vector3();
  const q = new THREE.Quaternion().setFromEuler(rotation);
  const turn = new THREE.Quaternion();
  rows.forEach(([y, a, b], j) => {
    const portion = THREE.MathUtils.smoothstep(y, -.065, .07);
    turn.identity().slerp(q, portion * .91);
    const metal = j === 5 || j === 6;
    for (let i = 0; i < n; i += 1) {
      const t = Math.PI * 2 * i / n;
      const { sin, cos } = Math;
      const bead = metal ? .002 * cos(2 * t * (6 + p.head % 3)) : 0;
      const lift = cos(2 * t) * .005 * (1 - portion);
      v.set((a + bead) * sin(t), y - lift, (b + bead) * cos(t) - .006 * portion);
      v.applyQuaternion(turn).add(pivot);
      points.push(...v.toArray());
      const value = Math.floor(218 - 68 * Math.max(0, cos(t)) * portion);
      if (metal) tint.push(249,189,109,255);
      else tint.push(value, value, value, 255);
      if (j > 0) {
        const u = i + j * n;
        const w = (i + 1) % n + j * n;
        indices.push(u - n, w - n, w, u - n, w, u);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('color', new THREE.Uint8BufferAttribute(tint, 4, true));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
