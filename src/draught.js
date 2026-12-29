import * as THREE from 'three';

// 甲板和索具不可能浸水。保留浪尖、橫搖和縱搖的餘量，只另建索引，
// 主船體、漆色變化的各艘船和水下影像共用原始頂點。
export function wettedHull(source) {
  const geometry = new THREE.BufferGeometry();
  const { position, normal, color } = source.attributes;
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setAttribute('color', color);
  const { array } = source.index;
  const wet = [];
  for (let i = 0; i < array.length; i += 3) {
    const a = array[i];
    const b = array[i + 1];
    const c = array[i + 2];
    if (Math.min(position.getY(a), position.getY(b), position.getY(c)) < .46) wet.push(a, b, c);
  }
  geometry.setIndex(wet);
  return geometry;
}

// 只在透過水面看海床時呼叫。鏡頭潛入水下後，改由原船模型負責。
export default function draught(fleet, parent, layer, material) {
  const shapes = new WeakMap();
  const copies = [];
  return (eye) => {
    let used = 0;
    for (const boat of eye ? fleet.children : []) {
      if (!boat.isGroup || !boat.visible || boat.position.distanceToSquared(eye) > 45 ** 2) continue;
      const hull = boat.children.find((object) => object.geometry?.attributes.boatFinish);
      if (!hull) continue;
      const key = hull.geometry.attributes.position;
      if (!shapes.has(key)) shapes.set(key, wettedHull(hull.geometry));
      const shape = shapes.get(key);
      if (!copies[used]) {
        const part = new THREE.Mesh(shape, material);
        part.layers.set(layer);
        part.frustumCulled = false;
        part.matrixAutoUpdate = false;
        parent.add(part);
        copies.push(part);
      }
      const part = copies[used];
      part.visible = true;
      part.geometry = shape;
      boat.updateMatrix();
      part.matrix.copy(boat.matrix);
      part.matrixWorldNeedsUpdate = true;
      used += 1;
    }
    for (let i = used; i < copies.length; i += 1) copies[i].visible = false;
  };
}
