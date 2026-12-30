import * as THREE from 'three';

// 黑曜石眼心、琥珀色眼圈都在同一塊弧面內。只靠殿內原有的光源反射。
export const gem = new THREE.MeshStandardMaterial({
  name: '海豚眼鑲石', metalness: .18, roughness: .129, envMapIntensity: 1.77,
});
gem.userData.fixedInlay = true;
gem.onBeforeCompile = (shader) => {
  const vary = 'varying vec2 vInlay; varying vec3 vCornea;\n';
  shader.vertexShader = 'attribute vec2 inlay;\n' + vary + shader.vertexShader
    .replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vInlay = inlay;
      vCornea = (modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
    `);
  shader.fragmentShader = vary + shader.fragmentShader
    .replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 p = vInlay*vec2(1.64,1.);
      float r = length(p);
      float a = atan(p.y,p.x+.00001);
      float grain = sin(46.*a+1.6*sin(13.*a)+4.*r)*sin(17.*a+1.2*r);
      float band = smoothstep(.48,.59,length(p*vec2(.9,1.29)))*(1.-smoothstep(.74,.86,r));
      float rim = 1.-smoothstep(.007,.034,abs(r-.795)+.009*sin(22.*a));
      float detail = 1.-smoothstep(.024,.25,fwidth(r));
      vec3 eye = mix(vec3(.007,.012,.016),vec3(.21,.094,.029)*(1.+.47*grain*detail),band);
      diffuseColor.rgb *= eye+vec3(.27,.129,.047)*rim*detail;
    `).replace('#include <opaque_fragment>', `
      // 殿內左右雙列銅盞與懸燈在凸弧面上的高光，位置隨觀者和海豚朝向變化。
      float nearWick = vCornea.z>-6.5 ? -1. : vCornea.z>-18.075 ? -12. : vCornea.z>-36.775 ? -24.15 : -49.4;
      vec3 ray = reflect(normalize(vCornea-cameraPosition),inverseTransformDirection(normal,viewMatrix));
      vec3 bulb = vec3(5.53*sign(vCornea.x),53.18,nearWick)-vCornea;
      float glint = pow(max(0.,dot(ray,normalize(bulb))),196.) * 17./(1.+dot(bulb,bulb));
      vec3 hanging = vec3(6.85*sign(vCornea.x),61.8,clamp(round(vCornea.z/13.5),-2.,2.)*13.5)-vCornea;
      glint += pow(max(0.,dot(ray,normalize(hanging))),142.)*45./dot(hanging,hanging);
      outgoingLight += vec3(1.,.64,.29)*(glint+.033*band);
      #include <opaque_fragment>
    `);
};

// 只在內殿海豚上加強拋光。沿背部與側腹的打磨方向保留亮暗差。
const metals = new WeakMap();
export function gilt(stock) {
  if (metals.has(stock)) return metals.get(stock);
  const metal = stock.clone();
  const compile = stock.onBeforeCompile;
  metal.onBeforeCompile = (shader, renderer) => {
    compile.call(metal, shader, renderer);
    if (!shader.uniforms.metalShape) return;
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `
      float backLine = vAlloy.y-.319*vAlloy.x-.655;
      float burnish = smoothstep(-.134,.124,backLine-.06*dent);
      float castLine = exp(-pow(abs(backLine+.042)*27.,2.));
      float dolphinPolish = closeUp*(.38+.45*burnish+.21*castLine);
      roughnessFactor = max(.159,roughnessFactor-.092*dolphinPolish);
      diffuseColor.rgb *= 1.+vec3(.076,.176,.19)*dolphinPolish;
      #include <lights_physical_fragment>
    `);
  };
  metals.set(stock, metal);
  return metal;
}

// 凹刻眼眶、眼瞼與呼吸孔的斷面。角向共用頂點，金屬亮邊在圓周上不斷裂。
function bezel(rows, shape, reverse = false, inset = false) {
  const n = 36;
  const points = [];
  const coordinates = [];
  const indices = [];
  let last;
  for (const [r, h] of rows) {
    const ring = [];
    const start = points.length / 3;
    for (let i = 0; i < n; i += 1) {
      ring.push(r ? points.length / 3 : start);
      if (r || !i) {
        const a = 2 * Math.PI * i / n;
        const u = r * Math.cos(a);
        const v = r * Math.sin(a);
        points.push(...shape(u, v, h));
        if (inset) coordinates.push(u, v);
      }
    }
    if (last) {
      for (let i = 0; i < n; i += 1) {
        const j = (i + 1) % n;
        indices.push(last[i], ring[i], ring[j]);
        if (last[i] !== last[j]) indices.push(last[i], ring[j], last[j]);
      }
    }
    last = ring;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  if (inset) g.setAttribute('inlay', new THREE.Float32BufferAttribute(coordinates, 2));
  g.setIndex(reverse ? indices.reverse() : indices);
  g.computeVertexNormals();
  return g;
}

// 沿未扭轉的頭骨設置鑲口，完成後才將眼瞼和額隆一起偏轉。
export function dolphinFace(add, section, flex) {
  for (const s of [-1, 1]) {
    const lid = (u, v, h) => {
      const x = .599 + .024 * u;
      const y = .799 + .0026 * u + .0148 * v * (1 - .119 * u * u);
      const [, bottom, top, width] = section(x);
      const c = (2 * y - bottom - top) / (top - bottom);
      const z = width * Math.sqrt(1 - c * c);
      return flex(x, y, s * (z + h));
    };
    add(gem, bezel([[0,.0078],[.22,.0074],[.45,.0061],[.67,.0039],
      [.83,.0017],[.94,-.0006],[1.04,-.0036]], lid, s < 0, true));
    add('gold', bezel([[.958,-.005],[.972,-.0005],[1.027,.0017],[1.115,.0028],
      [1.26,.0011],[1.45,-.0012],[1.66,-.0038],[1.97,-.009]], lid, s < 0));
  }

  // 橫向的呼吸孔順著頭頂曲率彎成淺弧，前唇抬起，內槽下凹。
  const vent = (u, v, h) => {
    const x = .515 + .0106 * u + .004 * v * v;
    const z = .0271 * v;
    const [, bottom, top, width] = section(x);
    const c = Math.sqrt(1 - (z / width) ** 2);
    return flex(x, (bottom + top + c * (top - bottom)) * .5 + h, z);
  };
  add('bronze', bezel([[0,-.0062],[.78,-.0034],[1.08,-.0003]], vent, true));
  add('gold', bezel([[.909,-.005],[.97,-.001],[1.11,.001],[1.35,.0007],
    [1.63,-.0017],[1.91,-.0068]], vent, true));
}
