import * as THREE from 'three';

// 每個面只讀一次底色，保留實例色、雕像烘焙遮蔽、室內嵌飾與各屋頂的原有色差。
const vertexShader = `
  #include <common>
  #include <fog_pars_vertex>
  uniform vec3 tint, scan;
  varying vec3 vTint, vN, vPosition;
  varying vec2 vTile;
  void main() {
    #include <beginnormal_vertex>
    #include <defaultnormal_vertex>
    vec4 point = modelMatrix * instanceMatrix * vec4(position, 1.);
    vec4 mvPosition = viewMatrix * point;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
    vPosition = point.xyz;
    vN = inverseTransformDirection(transformedNormal, viewMatrix);
    vTint = tint;
    #ifdef USE_COLOR
      vTint *= color.rgb;
    #endif
    #ifdef USE_INSTANCING_COLOR
      vTint *= abs(instanceColor);
    #endif
    #if defined(HOUSE)
      // 遠景建築以立面尺寸決定窗距。露臺加蓋層的負色標記不影響屋頂。
      vec3 span = abs(normal.x) > .5 ? instanceMatrix[2].xyz : instanceMatrix[0].xyz;
      vec2 size = vec2(length(span), length(instanceMatrix[1].xyz));
      vec2 plane = vec2(abs(normal.x) > .5 ? position.z : position.x, position.y);
      vTile = (plane + vec2(.5,0.)) * max(vec2(1.),floor(size/vec2(4.6,5.3)+.5));
      if (normal.y < .01) {
        float seed = fract(dot(instanceMatrix[3].xz,vec2(.281,.713)));
        vTint = color.rgb * mix(vec3(.59,.475,.34),vec3(.34,.216,.13),seed);
      }
    #elif defined(INLAY)
      vTile = uv;
    #else
      vec3 f = abs(vN);
      vTile = f.y > max(f.x, f.z) ? point.xz : f.x > f.z ? point.zy : point.xy;
      vTile *= scan.x;
    #endif
  }
`;

const fragmentShader = `
  #include <fog_pars_fragment>
  uniform sampler2D albedo;
  uniform vec3 scan, lightDir, sunlight, sky, ground;
  uniform float night, metal;
  varying vec3 vTint, vN, vPosition;
  varying vec2 vTile;
  void main() {
    vec3 n = normalize(vN);
    #ifdef DOUBLE_SIDED
      if (!gl_FrontFacing) n = -n;
    #endif
    vec3 stone = vTint;
    vec3 glow = vec3(0.);
    #ifdef HOUSE
      vec2 hole = abs(fract(vTile)-.5);
      vec2 blur = clamp(fwidth(vTile),.005,.24);
      vec2 pane = 1.-smoothstep(vec2(.148,.192)-blur,vec2(.148,.192)+blur,hole);
      float windowMask = pane.x*pane.y*step(abs(n.y),.01);
      stone *= 1.-.90*windowMask;
      glow = night*windowMask*vec3(.33,.136,.041);
    #else
      vec3 texel = texture2D(albedo,vTile).rgb;
      #ifdef INLAY
        stone *= texel*1.25;
      #else
        float luma = dot(texel,vec3(.30,.54,.16));
        vec3 grain = mix(vec3(luma),texel,.23)*scan.y;
        stone *= mix(vec3(1.),clamp(grain,.065,2.24),scan.z);
      #endif
      stone *= mix(vec3(.32,.42,.39),vec3(1.),smoothstep(.12,2.3,vPosition.y));
    #endif
    vec3 ambient = mix(ground,sky,n.y*.5+.5);
    vec3 irradiance = ambient + sunlight*max(0.,dot(n,lightDir));
    #ifndef HOUSE
      // 內殿以門口天光和燈火近似間接光，不依賴反射探針與多光源的陰影圖。
      vec3 bounds = abs(vPosition-vec3(0.,59.,-21.));
      float hall = 1.-smoothstep(.9,1.08,max(max(bounds.x*.081,bounds.z*.029),bounds.y*.112));
      float opening = max(0.,dot(n,vec3(-.21,.42,.88)));
      vec3 lanterns = vec3(.34,.195,.106)*(.8+.52*night);
      vec3 doorway = vec3(.30,.36,.46)*opening*(1.-.84*night);
      irradiance = mix(irradiance,ambient*.48+lanterns+doorway,hall);
      if (metal > .1) {
        vec3 eye = normalize(cameraPosition-vPosition);
        vec3 key = mix(lightDir,vec3(-.62,.40,.68),hall);
        float glint = pow(max(0.,dot(n,normalize(key+eye))),28.);
        float edge = 1.-clamp(dot(eye,n),0.,1.);
        irradiance += metal*(edge*edge*.47+glint*2.35)*(ambient+sunlight*.6+hall*lanterns*2.);
      }
    #endif
    gl_FragColor = vec4(stone*irradiance+glow,1.);
    #include <fog_fragment>
  }
`;

function simplified(original, house, lights) {
  const { scan, inlayPattern } = original.userData;
  const defines = {};
  if (house) defines.HOUSE = 1;
  if (inlayPattern) defines.INLAY = 1;
  return new THREE.ShaderMaterial({
    name: original.name,
    side: original.side,
    vertexColors: original.vertexColors,
    fog: true,
    defines,
    vertexShader,
    fragmentShader,
    uniforms: {
      ...lights,
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      tint: { value: original.color },
      scan: { value: scan ? new THREE.Vector3(...scan) : new THREE.Vector3() },
      albedo: { value: inlayPattern || original.map },
      metal: { value: original.metalness || 0 },
    },
  });
}

// 留存原參照，切回時連同材質自訂編譯、場景探針與影圖設定一起恢復。
export default function performanceMaterials(scene, sun, skyLight, sunDirection, nightLight) {
  const lights = {
    lightDir: { value: sunDirection },
    night: nightLight,
    sunlight: { value: new THREE.Color() },
    sky: { value: new THREE.Color() },
    ground: { value: new THREE.Color() },
  };
  const variants = new Map();
  const batches = [];
  for (const mesh of scene.children) {
    if (!mesh.isInstancedMesh) continue;
    const { material, geometry, userData } = mesh;
    const house = userData.suburb && geometry.hasAttribute('roofJoints');
    if (!house && !(userData.staticBatch && material.userData?.scan)) continue;
    if (material.transparent || material.alphaTest || !material.depthWrite) continue;
    if (!variants.has(material)) variants.set(material, simplified(material, house, lights));
    batches.push({ mesh, original: material, variant: variants.get(material) });
  }
  let active = false;
  return (enabled) => {
    if (active !== enabled) {
      active = enabled;
      for (const { mesh, original, variant } of batches) mesh.material = active ? variant : original;
    }
    if (!enabled) return;
    lights.sunlight.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
    lights.sky.value.copy(skyLight.color).multiplyScalar(skyLight.intensity * .45);
    lights.ground.value.copy(skyLight.groundColor).multiplyScalar(skyLight.intensity * .32);
  };
}
