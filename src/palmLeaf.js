import * as THREE from 'three';

// 葉脈沿羽片生長，主脈兩側的斜面分開受光。細紋小於像素時逐漸消失。
export default function palmLeaf() {
  const mat = new THREE.MeshStandardMaterial({
    name: 'date palm', vertexColors: true, side: THREE.DoubleSide, roughness: .78,
  });
  mat.onBeforeCompile = (shader) => {
    const vary = 'varying vec3 vPinna;\n';
    shader.vertexShader = vary + 'attribute vec3 pinna;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvPinna = pinna;',
    );
    shader.fragmentShader = vary + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        float unit = vPinna.x;
        float tip = vPinna.y;
        float dry = max(0.,vPinna.z);
        float thinLeaf = step(0.,vPinna.z);
        float footprint = fwidth(unit);
        float fold = thinLeaf*(1.-smoothstep(.41,1.44,footprint));
        float fine = thinLeaf*(1.-smoothstep(.035,.21,footprint));
        float rib = 1.-smoothstep(.018,.069+footprint*.41,abs(unit));
        float haloWidth = smoothstep(.64,.98,abs(unit));
        float stripes = sin(unit*47.+.74*sin(tip*6.+unit*3.));
        float stain = smoothstep(.19,.97,dry)*smoothstep(.46,.99,tip+.04*stripes*fine);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.31,.156,.049),stain*.81);
        diffuseColor.rgb *= 1.+(.38*rib+.17*haloWidth)*fold + stripes*fine*.086;
        diffuseColor.rgb *= gl_FrontFacing ? vec3(1.) : vec3(1.045,1.065,1.19);
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = .69+.17*dry+.07*stain-.11*rib*fold;
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec3 lateral = dFdy(vViewPosition)*dFdx(tip)-dFdx(vViewPosition)*dFdy(tip);
        lateral *= inversesqrt(max(1.e-15,dot(lateral,lateral)));
        float tilt = (.225*sign(unit)+.11*unit)*fold+.041*stripes*fine;
        normal = normalize(normal+lateral*tilt);
      `)
      .replace('#include <opaque_fragment>', `
        #if NUM_DIR_LIGHTS > 0 && defined(RE_Direct)
          vec3 ray = directLight.direction;
          float grazing = max(0.,-dot(ray,normalize(vViewPosition)));
          float rear = max(0.,-dot(normal,ray));
          float film = thinLeaf * (1.-.38*dry) * (1.-.37*rib*fold);
          float through = (.067 + rear*(.4 + grazing*grazing*.6)) * film;
          vec3 light = directLight.color * RECIPROCAL_PI;
          outgoingLight += diffuseColor.rgb * vec3(1.31,1.13,.59) * through * light;
        #endif
        #include <opaque_fragment>
      `);
  };
  return mat;
}
