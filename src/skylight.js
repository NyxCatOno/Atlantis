import * as THREE from 'three';

// 低成本的天光遮蔽圖。以俯視相機記錄屋頂及立面的高度，讓深廊和殿內
// 的間接光隨著開口面積衰減，不受主相機是否看得見屋頂影響。
export default function skylight(renderer, scene, mobile) {
  const span = 384;
  const size = mobile ? 1024 : 2048;
  const surface = new THREE.WebGLRenderTarget(size, size, {
    format: THREE.RedFormat,
    minFilter: THREE.LinearMipMapLinearFilter,
    generateMipmaps: true,
  });
  const camera = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, .1, 110);
  camera.up.set(0, 0, -1);
  const top = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `
      varying float level;
      void main() {
        vec4 point = vec4(position, 1.);
        #ifdef USE_INSTANCING
          point = instanceMatrix * point;
        #endif
        level = point.y * .01;
        gl_Position = projectionMatrix * modelViewMatrix * point;
      }
    `,
    fragmentShader: `
      varying float level;
      void main() { gl_FragColor = vec4(level, 0., 0., 1.); }
    `,
  });
  const area = new THREE.Vector3(0, 0, 0);
  const uniforms = {
    roofAtlas: { value: surface.texture },
    roofGrid: { value: area },
  };
  function refresh(eye) {
    if (eye.y > 145) return;
    const x = Math.round(eye.x / 96) * 96;
    const z = Math.round(eye.z / 96) * 96;
    if (area.x === x && area.y === z && area.z > 0) return;
    area.set(x, z, 1 / span);
    camera.position.set(x, 105, z);
    camera.lookAt(x, 0, z);
    const hidden = [];
    const background = scene.background;
    const old = renderer.getRenderTarget();
    const clear = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    scene.children.forEach((obj) => {
      if (obj.visible && (obj.userData.dynamic || (obj.isMesh && (obj.userData.suburb || !obj.isInstancedMesh || obj.material.transparent
        || obj.material.alphaTest > 0 || !obj.castShadow)))) {
        obj.visible = false;
        hidden.push(obj);
      }
    });
    const pending = renderer.shadowMap.needsUpdate;
    const material = scene.overrideMaterial;
    try {
      // 屋頂圖會暫時藏起樹木與行人。保留日月陰影更新給完整場景。
      renderer.shadowMap.needsUpdate = false;
      scene.background = null;
      scene.overrideMaterial = top;
      renderer.setClearColor(0x000000);
      renderer.setRenderTarget(surface);
      renderer.render(scene, camera);
    } finally {
      renderer.shadowMap.needsUpdate = pending;
      renderer.setRenderTarget(old);
      renderer.setClearColor(clear, alpha);
      scene.overrideMaterial = material;
      scene.background = background;
      hidden.forEach((obj) => { obj.visible = true; });
    }
  }
  return { uniforms, refresh };
}

export const ambientGLSL = `
uniform sampler2D roofAtlas;
uniform vec3 roofGrid;
float canopy(vec2 uv, float y, float lod, float dist) {
  float dz = textureLod(roofAtlas,uv,lod).r * 100. - y;
  return smoothstep(.28 + .15*dist, .61 + 1.13*dist, dz);
}
float skyBlock(vec3 point, vec3 n) {
  vec2 rel = (point.xz - roofGrid.xy) * roofGrid.z;
  float limit = 1. - smoothstep(.30,.445,max(abs(rel.x),abs(rel.y)));
  limit *= 1.-smoothstep(86.,142.,cameraPosition.y);
  if (limit < .001 || roofGrid.z == 0.) return 0.;
  vec2 origin = .5 + (rel + n.xz*.38*roofGrid.z)*vec2(1.,-1.);
  float a = .22 * canopy(origin,point.y,0.,.38);
  const vec2 dirs[4] = vec2[4](
    vec2(.9460423,.3240430), vec2(-.3240430,.9460423),
    vec2(-.9460423,-.3240430), vec2(.3240430,-.9460423)
  );
  for (int i=0;i<4;i++) {
    vec2 dir = dirs[i];
    float weight = 1. + dot(n.xz,dir);
    if (weight <= .001) continue;
    vec2 uv = dir * vec2(1.,-1.) * roofGrid.z;
    a += weight * (.064*canopy(origin + uv*.89,point.y,1.35,.89)
                + .077*canopy(origin + uv*3.1,point.y,2.3,3.1)
                + .054*canopy(origin + uv*8.4,point.y,3.8,8.4));
    if (a >= 1.) break;
  }
  return min(a,1.) * limit;
}
`;
