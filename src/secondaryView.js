// 投影與模糊倒影共用原人物的骨架、姿勢和衣襬，略過分不出來的五官細節。
// 水面看不見殿內壁龕或屋頂下的藻井。地板內的細節在石材反光中也會被磨散。
export default function secondaryView(scene) {
  const people = scene.getObjectByName('行人');
  const distant = [];
  const interior = [];
  const names = new Set(['織錦', '殿內雕飾', '石嵌飾', '殿內拼石', '門檻銅板']);
  for (const mesh of scene.children) {
    if (!mesh.isInstancedMesh) continue;
    const { userData } = mesh.geometry;
    if (names.has(mesh.name)) interior.push(mesh);
    else if (userData.distant) distant.push(mesh);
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
    }
    try {
      render();
    } finally {
      for (const [mesh, geometry] of saved) mesh.geometry = geometry;
      for (const mesh of omit) mesh.visible = true;
    }
  };
}
