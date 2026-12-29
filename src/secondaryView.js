// 投影與模糊倒影共用原人物的骨架、姿勢和衣襬，略過分不出來的五官細節。
// 水面看不見殿內壁龕或屋頂下的藻井。地板內的細節在石材反光中也會被磨散。
export default function secondaryView(scene) {
  const people = scene.getObjectByName('行人');
  const distant = [];
  const interior = [];
  const seaSkip = [];
  const names = new Set(['織錦', '殿內雕飾', '石嵌飾', '殿內拼石', '門檻銅板']);
  const seaSkipNames = new Set([
    '御苑與港岸花草', '樹下短草', '水下世界', 'slipware', 'wicker', 'terracotta bowls',
    'chryselephantine', 'nereid', '主殿銅燈', 'footings', 'Leaf tips',
  ]);
  const dynamicMirrorSkip = new Set(['Unfolded leaves', 'Mid canopy', 'Leaf tips']);
  for (const obj of scene.children) {
    if (seaSkipNames.has(obj.name)) {
      seaSkip.push(obj);
      continue;
    }
    if (!obj.isInstancedMesh) continue;
    const { userData } = obj.geometry;
    if (names.has(obj.name)) interior.push(obj);
    else if (userData.distant) distant.push(obj);
    if (userData.detailDistance && userData.detailDistance <= 95) seaSkip.push(obj);
  }
  scene.userData.withSilhouettes = (render, mirror) => {
    const saved = [];
    const omit = [];
    function simplify(mesh, geometry) {
      if (!geometry || mesh.geometry === geometry) return;
      saved.push([mesh, mesh.geometry]);
      mesh.geometry = geometry;
    }
    if (people?.visible) {
      for (const mesh of people.children) {
        if (mesh.visible) simplify(mesh, mesh.userData.silhouette);
      }
    }
    if (mirror) {
      for (const mesh of distant) {
        if (mesh.visible) simplify(mesh, mesh.geometry.userData.distant);
      }
      for (const mesh of interior) {
        if (!mesh.visible) continue;
        omit.push(mesh);
        mesh.visible = false;
      }
      // 動態展開的近距離單片樹葉在模糊倒影中由樹冠批次完整取代，無須重複繪製。
      for (const obj of scene.children) {
        if (obj.visible && dynamicMirrorSkip.has(obj.name)) {
          omit.push(obj);
          obj.visible = false;
        }
      }
      if (mirror === 'sea') {
        for (const obj of seaSkip) {
          if (!obj.visible) continue;
          omit.push(obj);
          obj.visible = false;
        }
      }
    }
    try {
      render();
    } finally {
      for (const [mesh, geometry] of saved) mesh.geometry = geometry;
      for (const mesh of omit) mesh.visible = true;
    }
  };
}
