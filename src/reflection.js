import * as THREE from 'three';
import floorBehindWall from './templeFloorView.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

// 取腳下主要水平面作鏡像，依石材法線與磨損程度讀不同的模糊層。
// 這張圖供表面著色取樣，場景裡不放置鏡子。
export default function reflection(renderer, scene, mobile) {
  const plane = new Reflector(new THREE.PlaneGeometry(), {
    textureWidth: mobile ? 384 : 768,
    textureHeight: mobile ? 256 : 512,
    multisample: 0,
  });
  plane.rotation.x = -Math.PI / 2;
  const texture = plane.getRenderTarget().texture;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  const projection = new THREE.Matrix4();
  const inverse = new THREE.Matrix4();
  const uniforms = {
    polishedMap: { value: null },
    polishedMatrix: { value: projection },
    polishedY: { value: -200 },
  };
  // Observe the built pools before the visibility pass repacks their instances.
  const pools = [];
  function prepare() {
    const model = new THREE.Matrix4();
    scene.children.forEach((mesh) => {
      if (mesh.name !== 'spring' || mesh.geometry.type !== 'BoxGeometry') return;
      for (let i = 0; i < mesh.count; i += 1) {
        mesh.getMatrixAt(i, model);
        const m = model.elements;
        pools.push({
          x: m[12], z: m[14], y: m[13] + .5 * m[5],
          dx: (Math.abs(m[0]) + Math.abs(m[8])) / 2,
          dz: (Math.abs(m[2]) + Math.abs(m[10])) / 2,
        });
      }
    });
  }
  let pose = '';
  const corner = new THREE.Vector3();
  const invProj = new THREE.Matrix4();
  const target = plane.getRenderTarget();
  const hallW = mobile ? 384 : 768;
  const hallH = mobile ? 256 : 512;
  const streetW = mobile ? 256 : 384;
  const streetH = mobile ? 176 : 256;
  function seesFloor(camera, dy) {
    // floorLight 在 range >= 48m 衰減為零。若視錐下緣所有射線都無法在 48.5m 內觸及地面，直接略過鏡面。
    const threshold = -dy / 48.5;
    invProj.copy(camera.projectionMatrix).invert();
    for (const nx of [-1, 0, 1]) {
      corner.set(nx, -1, 0.5).applyMatrix4(invProj).transformDirection(camera.matrixWorld);
      if (corner.y < threshold) return true;
    }
    return false;
  }
  function refresh(camera, key, still = false) {
    const { quality, settingsRevision } = camera.userData;
    const level = quality?.planar;
    // Presets historically only scaled the ocean, not the polished stone.
    if (level === 0) {
      uniforms.polishedY.value = -200;
      uniforms.polishedMap.value = null;
      if (target.width > 1) target.setSize(1, 1);
      pose = '';
      return;
    }
    const { x, y, z } = camera.position;
    const upper = Math.abs(x) < 39 && Math.abs(z + 21) < 65 && y > 51.05;
    let floor = upper ? 51 : 12;
    let nearest = 15;
    pools.forEach((p) => {
      if (y <= p.y + .06 || y - p.y > 13) return;
      const distance = Math.hypot(Math.max(0, Math.abs(x - p.x) - p.dx),
        Math.max(0, Math.abs(z - p.z) - p.dz), y - p.y);
      if (distance >= nearest) return;
      nearest = distance;
      floor = p.y;
    });
    const dy = y - floor;
    if (dy < .06 || dy > 13 || camera.rotation.x > .62 || !seesFloor(camera, dy)) {
      uniforms.polishedY.value = -200;
      pose = '';
      return;
    }
    // 固定日夜時鐘只鎖定日照，殿裡移動的行人與火光仍需更新倒影。
    const hall = upper && Math.abs(x) < 16 && Math.abs(z + 21) < 38;
    // 鏡頭完全被門牆封住，且沒有其他探針需要此貼圖。下一幀若
    // 露出地板，清空的鍵值會立即觸發完整重繪，不會沿用失效倒影。
    if (!still && hall && floor === 51 && scene.userData.hasHallMap?.() && floorBehindWall(camera)) {
      uniforms.polishedY.value = floor;
      pose = '';
      return;
    }
    const tick = Math.floor((scene.userData.lampTime?.value ?? 0) * 12);
    const scale = level === 50 ? .5 : 1;
    const mirrorKey = `${key}/${settingsRevision}/${scale}/${hall ? tick : ''}`;
    if (pose === mirrorKey) return;
    pose = mirrorKey;
    const w = (hall ? hallW : streetW) * scale;
    const h = (hall ? hallH : streetH) * scale;
    if (target.width !== w || target.height !== h) target.setSize(w, h);
    plane.position.y = floor;
    plane.updateMatrixWorld();
    camera.updateMatrixWorld();
    const hidden = [];
    const maxDist = 82;
    scene.children.forEach((object) => {
      if (!object.visible || (!object.isMesh && !object.userData.dynamic)) return;
      if (hall && object.name === '行人') {
        for (const child of object.children) {
          if (child.visible && (child.position.y < 50 || Math.abs(child.position.x) > 15)) {
            hidden.push(child);
            child.visible = false;
          }
        }
        return;
      }
      if (hall && object.name === '夜間燈火') {
        for (const child of object.children) {
          if (child.visible && child.name === '窗後油燈') {
            hidden.push(child);
            child.visible = false;
          }
        }
        return;
      }
      const skipSuburb = object.userData.suburb && (!object.geometry?.attributes.roofJoints
        || !object.castShadow || !object.boundingSphere);
      if (object.name === 'spring' || skipSuburb || !object.isInstancedMesh) {
        hidden.push(object);
        object.visible = false;
        return;
      }
      const sphere = object.boundingSphere;
      if (sphere) {
        // 完全位於鏡面水平以下的物件會被斜裁面丟棄，提早略過避免白做頂點著色。
        if (sphere.center.y + sphere.radius <= floor + .05) {
          hidden.push(object);
          object.visible = false;
          return;
        }
        if (sphere.distanceToPoint(camera.position) > maxDist) {
          hidden.push(object);
          object.visible = false;
          return;
        }
        if (hall) {
          // 殿內反射僅需神殿建築與廳內陳設，略過牆外遠處的街屋、樹幹與圍牆。
          const { center, radius } = sphere;
          if (Math.abs(center.x) - radius > 28 || center.z + radius < -76 || center.z - radius > 30) {
            hidden.push(object);
            object.visible = false;
            return;
          }
        }
      }
    });
    uniforms.polishedMap.value = null;
    uniforms.polishedY.value = -200;
    const update = renderer.shadowMap.needsUpdate;
    try {
      const draw = () => plane.onBeforeRender(renderer, scene, camera);
      const { hiZ } = scene.userData;
      const trim = !still && hall && floor === 51 && hiZ?.floorDraw;
      scene.userData.withSilhouettes(trim ? () => hiZ.floorDraw(draw) : draw, 'floor');
    } finally {
      renderer.shadowMap.needsUpdate = update;
      hidden.forEach((object) => { object.visible = true; });
    }
    projection.copy(plane.material.uniforms.textureMatrix.value)
      .multiply(inverse.copy(plane.matrixWorld).invert());
    uniforms.polishedMap.value = texture;
    uniforms.polishedY.value = floor;
  }
  return { uniforms, refresh, prepare };
}

export const reflectionGLSL = `
uniform mat4 polishedMatrix;
uniform sampler2D polishedMap;
uniform float polishedY;
`;

export const floorLight = `
if ((surface.z < -.5 || surface.x > 0.) && w.y > .95
    && abs(vStone.y-polishedY)<.09 && range < 48.) {
  vec4 coord = polishedMatrix*vec4(vStone,1.);
  vec2 targetUv = coord.xy/max(.0001,coord.w);
  // Reflect the *same* incident ray about the plane and the worn facet.
  // Project their difference through the virtual camera, so grooves
  // stay attached to the slab as the viewer turns or changes FOV.
  vec3 facet = inverseTransformDirection(normal,viewMatrix);
  vec3 incident = -normalize(toEye);
  vec3 flatRay = reflect(incident,vec3(0.,1.,0.));
  vec3 deflection = reflect(incident,facet)-flatRay;
  vec4 shiftUV = polishedMatrix*vec4(deflection,0.);
  vec2 distortion = (shiftUV.xy-targetUv*shiftUV.w)*(.095/(1.+.085*range));
  distortion /= 1.+36.*length(distortion);
  float gloss = surface.z < -.5 ? .60 : .36;
  float grazed = 1.-max(0.,dot(normal,normalize(vViewPosition)));
  float amount = (.07+pow(grazed,3.5)*.77) * gloss * (.66 + .46*salt) * (1.-seam);
  float reach = (1.-smoothstep(24.,48.,range))*(1.-smoothstep(5.,13.,cameraPosition.y-polishedY));
  float softness = clamp((roughnessFactor-.18)*5.+log2(.72+range*.37),1.,5.);
  // 殿內銅地反照正面的祭壇和吊燈。腳步磨亮的中線比接縫與側板更清楚。
  float hallFloor = inHall*(1.-smoothstep(4.5,5.2,abs(vStone.x)));
  float worn = hallFloor*(1.-smoothstep(.9,3.8,abs(vStone.x)));
  amount = mix(amount,(.12+.31*grazed+.092*worn)*(.82+.34*salt)*(1.-seam),hallFloor);
  softness = mix(softness,clamp(.72+3.47*roughnessFactor+.047*range-.38*worn,.92,4.4),hallFloor);
  vec2 sampleUV = targetUv + distortion*(1.+.54*hallFloor);
  vec2 available = min(sampleUV,1.-sampleUV);
  float margin = min(available.x,available.y);
  float feather = max(.027,exp2(softness)/float(textureSize(polishedMap,0).y));
  float valid = reach*smoothstep(.0,feather,margin)*step(.0,coord.w);
  amount *= valid*(1.-.49*smoothstep(.62,.98,roughnessFactor));
  vec3 reflection = textureLod(polishedMap,sampleUV,softness).rgb;
  reflection *= mix(vec3(1.),vec3(.94,.84,.76),hallFloor);
  reflectedLight.directDiffuse *= 1.-hallFloor*.29*valid;
  reflectedLight.indirectSpecular *= 1.-.53*valid;
  reflectedLight.indirectSpecular += min(reflection,vec3(2.6))*amount;
  reflectedLight.indirectDiffuse *= 1.-amount*.78;
}
`;
