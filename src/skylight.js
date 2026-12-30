import * as THREE from 'three';

// 低成本的天光遮蔽圖。以俯視相機記錄屋頂及立面的高度，讓深廊和殿內
// 的間接光隨著開口面積衰減，不受主相機是否看得見屋頂影響。
export default function skylight(renderer, scene, mobile) {
  const span = 384;
  // A 1536² RGBA colour and depth pair stays within the old 2048² R8
  // plus depth budget. One ground texel covers 25 cm, versus 38 cm on touch.
  const size = mobile ? 1024 : 1536;
  const surface = new THREE.WebGLRenderTarget(size, size, {
    format: mobile ? THREE.RedFormat : THREE.RGBAFormat,
    minFilter: THREE.LinearMipMapLinearFilter,
    generateMipmaps: true,
  });
  const camera = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, .1, 132);
  camera.up.set(0, 0, -1);
  const pigment = new THREE.Color();
  const top = new THREE.ShaderMaterial({
    uniforms: { pigment: { value: pigment } },
    side: THREE.DoubleSide,
    vertexShader: `
      uniform vec3 pigment;
      varying vec4 roof;
      void main() {
        vec4 point = vec4(position, 1.);
        vec3 tint = pigment;
        #ifdef USE_INSTANCING_COLOR
          tint *= abs(instanceColor.rgb);
        #endif
        #ifdef USE_INSTANCING
          point = instanceMatrix * point;
        #endif
        float level = (modelMatrix * point).y;
        roof = vec4(level / 128., clamp(tint, 0., 1.));
        gl_Position = projectionMatrix * modelViewMatrix * point;
      }
    `,
    fragmentShader: `
      varying vec4 roof;
      void main() { gl_FragColor = roof; }
    `,
  });
  top.onBeforeRender = (gl, world, lens, geometry, object) => {
    // Colours in the stock material and instanced paint are linear RGB.
    if (object.material.color) pigment.copy(object.material.color);
    else pigment.setHex(0xd2ba95);
    top.uniformsNeedUpdate = true;
  };
  const area = new THREE.Vector3(0, 0, 0);
  const uniforms = {
    roofColor: { value: !mobile },
    roofAtlas: { value: surface.texture },
    roofGrid: { value: area },
  };
  function refresh(eye) {
    if (eye.y >= 180) return;
    const x = Math.round(eye.x / 96) * 96;
    const z = Math.round(eye.z / 96) * 96;
    if (area.x === x && area.y === z && area.z > 0) return;

    camera.position.set(x, 128, z);
    camera.lookAt(x, 0, z);
    const hidden = [];
    const background = scene.background;
    const old = renderer.getRenderTarget();
    const clear = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    scene.children.forEach((obj) => {
      if (obj.visible && (obj.userData.dynamic || (obj.isMesh && ((obj.userData.suburb && !obj.geometry.attributes.roofJoints) || !obj.isInstancedMesh || obj.material.transparent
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
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(surface);
      renderer.render(scene, camera);
      area.set(x, z, 1 / span);
    } catch (error) {
      area.z = 0;
      throw error;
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
uniform bool roofColor;

// X is the fraction of the visible hemisphere screened by masonry. YZW
// hold diffuse return from the sun-facing side of the opposite building.
// Fetch height and tint together. The sky above a lower roof remains open.
vec4 streetSky(vec3 point, vec3 n) {
  vec2 rel = (point.xz - roofGrid.xy) * roofGrid.z;
  float limit = (1.-smoothstep(.32,.463,max(abs(rel.x),abs(rel.y))))
      * (1.-smoothstep(104.,180.,cameraPosition.y));
  if (limit < .001 || roofGrid.z == 0.) return vec4(0.);
  vec2 scale = vec2(roofGrid.z,-roofGrid.z);
  vec2 origin = .5 + rel*vec2(1.,-1.) + n.xz*.46*scale;
  float over = smoothstep(.37,1.17,textureLod(roofAtlas,origin,0.).r*128.-point.y);
  vec4 sky = vec4(.18*over,0.,0.,0.);
  vec3 sun = vec3(0.);
  vec3 beam = vec3(0.);
  #if NUM_DIR_LIGHTS > 0
    sun = inverseTransformDirection(directionalLights[0].direction,viewMatrix);
    beam = directionalLights[0].color;
  #endif
  // Two staggered rings sample both the nearest eaves and the far edge
  // of the lane. A wall behind the receiver is outside its hemisphere.
  const vec2 dirs[6] = vec2[6](
    vec2(.978148,.207912), vec2(.309017,.951057), vec2(-.669131,.743145),
    vec2(-.978148,-.207912), vec2(-.309017,-.951057), vec2(.669131,-.743145)
  );
  for (int i=0;i<6;i++) {
    vec2 dir = dirs[i];
    float facing = dot(n.xz,dir);
    float weight = max(0.,1.+1.45*facing-.38*abs(facing));
    if (weight <= .0) continue;
    vec2 delta = dir*scale;
    vec4 low = textureLod(roofAtlas,origin+delta*1.54,1.5);
    vec4 high = textureLod(roofAtlas,origin+delta*8.9,2.95);
    float lip = smoothstep(.63,2.64,low.r*128.-point.y);
    float ridge = smoothstep(1.3,11.7,high.r*128.-point.y);
    float seen = ridge*(1.-lip);
    sky.x += weight*(.084*lip+.055*ridge+.023*seen);
    // A high eave masks distant walls. Low sunlight can enter across a
    // lane but is progressively lost at the base of narrow deep courts.
    float lit = max(.0,-dot(dir,sun.xz));
    vec3 tint = mix(high.gba,low.gba,lip);
    vec3 reflected = roofColor ? mix(vec3(.64,.53,.39),tint,.74) : vec3(.57,.46,.35);
    sky.yzw += reflected*weight*((.16+.84*lit)*seen+.23*lip*lit);
  }
  sky.x = min(sky.x,1.);
  sky.yzw *= beam*(.037*smoothstep(.009,.23,sun.y)*(1.-.71*sky.x));
  return sky*limit;
}
`;

// Keep the same roof atlas when an instanced street wall switches from
// its plaster material to one with recessed shutters and timber lintels.
const sources = new WeakMap();
export function shareSky(material, uniforms) {
  if (material && uniforms?.roofGrid) sources.set(material, uniforms);
}

// The height field used under the outer streets is also visible to the
// façades beyond the dynamic shadow camera. Alpha stores 5 steps/metre
// above local ground, so a ridge on a hill cannot overshadow the valley.
const neighbourhood = `
  #if NUM_DIR_LIGHTS > 0
  float aerial = smoothstep(156.,428.,length(vViewPosition));
  if (aerial > 0. && max(abs(wallPoint.x),abs(wallPoint.z)) < 6360.) {
    vec3 source = inverseTransformDirection(directionalLights[0].direction,viewMatrix);
    float pitch = source.y/max(.0001,length(source.xz));
    vec2 uvPlan = .5 + wallPoint.xz/12800.;
    // Small additions sit on the parent terrace, generally two storeys up.
    float sill = vHouse.y*vWall.z + (vBlock.w == 0. ? 7.1 : 0.);
    if (pitch < 2.44 && pitch > 0.) {
      vec2 ray = normalize(source.xz)/12800.;
      float shade = 0.;
      for (int j=0;j<5;++j) {
        float i = float(j);
        float run = 7.4+i*(4.9+1.28*i);
        float y = 51.*textureLod(districtPlan,uvPlan+run*ray,0.).a;
        float shadow = smoothstep(.62,3.2+.061*run,y-sill-run*pitch);
        shade = max(shade,shadow*(1.-.011*run));
      }
      reflectedLight.directDiffuse *= 1.-aerial*.73*shade*(1.-smoothstep(1.6,2.44,pitch));
    }
    if (wallSide.y < .4) {
      vec2 ahead = wallSide.xz*14./12800.;
      vec2 wing = vec2(-ahead.y,ahead.x)*.74;
      float left = textureLod(districtPlan,uvPlan+ahead-wing,.5).a*51.;
      float right = textureLod(districtPlan,uvPlan+ahead+wing,.5).a*51.;
      float alley = smoothstep(.2,8.,left-sill)+smoothstep(.2,8.,right-sill);
      reflectedLight.indirectDiffuse *= 1.-aerial*.21*alley;
    }
  }
  #endif
`;

export function lightFacade(shader, plaster, plan) {
  const source = sources.get(plaster);
  if (!source) return;
  const { roofGrid, roofAtlas, roofColor } = source;
  Object.assign(shader.uniforms, { roofGrid, roofAtlas, roofColor });
  let header = ambientGLSL;
  if (plan) {
    shader.uniforms.districtPlan = { value: plan };
    header += 'uniform sampler2D districtPlan;\n';
  }
  shader.fragmentShader = shader.fragmentShader.replace('void main() {', header + '\nvoid main() {')
    .replace('#include <aomap_fragment>', `
      #include <aomap_fragment>
      vec3 wallPoint = cameraPosition - (vec4(vViewPosition,0.) * viewMatrix).xyz;
      vec3 wallSide = inverseTransformDirection(normalize(vNormal),viewMatrix);
      vec4 windowSky = streetSky(wallPoint,wallSide);
      float shelter = windowSky.x * (.66+.34*windowSky.x);
      reflectedLight.indirectDiffuse *= vec3(1.)-shelter*vec3(.55,.62,.70);
      reflectedLight.indirectDiffuse += diffuseColor.rgb*windowSky.yzw;
      reflectedLight.indirectSpecular *= 1.-.79*shelter;
      ${plan ? neighbourhood : ''}
    `);
}
