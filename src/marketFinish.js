import * as THREE from 'three';

const varyings = `
  varying vec3 vVessel;
  varying vec2 vShop;
  varying float vPaint;
`;

// 將陶輪、篾條與織線的高度換成表面法線。近距離保留纖維，紋理小於像素時漸隱。
const relief = `
  vec3 dx = dFdx(-vViewPosition);
  vec3 dy = dFdy(-vViewPosition);
  vec3 a = cross(dy,normal);
  vec3 b = cross(normal,dx);
  float area = dot(dx,a) * faceDirection;
  vec3 slope = dFdx(heightField) * a + dFdy(heightField) * b;
  normal = normalize(normal - sign(area)*slope / max(abs(area)+1.49*length(slope),1.e-10));
`;

function finish(mat, mode, pattern, stock) {
  const material = mat;
  material.customProgramCacheKey = () => `market/${mode}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.clayDust = { value: stock };
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vVessel = position;
      vShop = fract(instanceMatrix[3].xz * vec2(.1371,.3964) + abs(instanceMatrix[0].xz));
      vPaint = mod(floor(dot(instanceMatrix[3].xz,vec2(2.48,2.47))),8.);
    `);
    shader.fragmentShader = varyings + 'uniform sampler2D clayDust;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', pattern)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = marketRough;')
      .replace('#include <normal_fragment_maps>', relief);
  };
  return material;
}

export function burnish(map, stock) {
  return finish(new THREE.MeshStandardMaterial({ name: 'slipware', map }), 'clay', `
    float latheY = vVessel.y;
    vec2 clayUv = vec2(vMapUv.x * 2.,latheY) + vShop;
    float pores = texture2D(clayDust,clayUv).r;
    float fleck = texture2D(clayDust,clayUv*4.0).r;
    vec2 brush = vec2(.00079*sin(94.*latheY + vShop.x*20.)+.0012*(pores-.28),
      .00032*sin(50.26548*vMapUv.x + vShop.y*31.)+.00068*(fleck-.28));
    vec2 wheelUv = vMapUv+brush;
    float atlas = 4.*(1.-wheelUv.y);
    float row = mod(floor(atlas) + floor(.5*vPaint),4.);
    float tile = fract(atlas);
    float motif = row > 2.5 ? (tile-.4)/.294 : (tile-.46)/.195;
    float inset = step(.5,mod(vPaint,2.))*step(0.,motif)*step(motif,1.);
    float paintV = mix(tile,.004+.132*motif,inset);
    vec3 slip = textureGrad(map,vec2(wheelUv.x,1.-(row+paintV)*.25),
      dFdx(wheelUv),dFdy(wheelUv)).rgb;
    float coat = 1. - smoothstep(.025,.165,dot(slip,vec3(.32,.56,.12)));
    float fine = 1. - smoothstep(.004,.021,fwidth(latheY));
    float wheel = sin(latheY*311. + 1.43*sin(47.*latheY) + vShop.x*6.) * fine;
    float rim = smoothstep(.927,.985,latheY);
    float wear = smoothstep(.37,.56,fleck+.21*pores) * (.16 + .59*rim + .31*coat);
    vec3 ochre = vec3(.44,.19,.087);
    slip = mix(slip,ochre,wear*.58);
    float soot = 1. - smoothstep(.044,.24,latheY);
    vec3 kiln = mix(vec3(.83,.68,.57),vec3(1.085,1.02,.876),vShop.x);
    diffuseColor.rgb *= slip * kiln * clamp(.76+.71*pores+.16*fleck+.026*wheel,.69,1.22);
    diffuseColor.rgb *= (.63+.37*smoothstep(.0,.078,latheY)) * (1.-.26*soot);
    float sealed = max(coat,.93*rim) * (1.-wear);
    float marketRough = mix(.55,.245,sealed) + .092*(.28-fleck) + .104*wear;
    float heightField = (.00024*wheel + .00059*fleck + .00036*pores - .00024*wear) * fine;
  `, stock);
}

export function weave(map, stock) {
  return finish(new THREE.MeshStandardMaterial({ name: 'wicker', map }), 'willow', `
    #include <map_fragment>
    vec2 q = vMapUv * vec2(10.,30.);
    float detail = 1.-smoothstep(.19,.75,max(fwidth(q.x),fwidth(q.y)));
    float scratch = texture2D(clayDust,q*vec2(.024,.38)+vShop).r;
    float line = sin(23.*q.y+1.25*sin(1.5*q.x)) * detail;
    float reed = diffuseColor.r;
    diffuseColor.rgb *= (.83+.64*scratch+.063*line) * (.85+.26*vShop.y);
    diffuseColor.rgb *= .57+.43*smoothstep(-.02,.32,vVessel.y);
    float marketRough = .84 - .23*reed + .061*line;
    float heightField = (.0061*reed+.00031*line+.00048*scratch)*detail;
  `, stock);
}

export function linen(map, stock) {
  return finish(new THREE.MeshStandardMaterial({
    name: 'linen', map, side: THREE.DoubleSide,
  }), 'loom', `
    vec2 q = vMapUv;
    float fuzz = texture2D(clayDust,q*vec2(2.5,1.75)+vShop).r;
    vec2 bend = vec2(.0038*sin(14.*q.y+vShop.x*29.),.0028*sin(21.*q.x+vShop.y*20.));
    q += bend + vec2(.0021,-.0013)*(fuzz-.27);
    vec3 dye = texture2D(map,q).rgb;
    vec2 stitch = q*vec2(174.,153.);
    vec2 fine = 1.-smoothstep(vec2(.14),vec2(.62),fwidth(stitch));
    float warp = sin(6.283185*stitch.x)*fine.x;
    float weft = sin(6.283185*stitch.y)*fine.y;
    float twill = cos(3.14159*(stitch.x+stitch.y))*min(fine.x,fine.y);
    float fibre = mix(warp,weft,.5+.47*twill);
    float nap = texture2D(clayDust,q*vec2(17.,6.)+vShop).r;
    diffuseColor.rgb *= dye*(.774+.52*fuzz+.29*nap+.083*fibre);
    float marketRough = .878 + .041*fibre - .09*nap;
    float heightField = .00026*fibre + .00034*nap + .00067*fuzz;
  `, stock);
}

// 豆粒和籽實各有一條淺溝。尖端和凹槽較乾，接近籃緣的籽實受到遮蔽。
export function seeds(color, kind, stock) {
  const material = new THREE.MeshStandardMaterial({
    color, map: stock, vertexColors: true, roughness: kind === 2 ? .47 : .8,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 kernel;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nkernel=uv;',
    );
    shader.fragmentShader = 'varying vec2 kernel;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      float aa = max(fwidth(kernel.x),fwidth(kernel.y));
      float cleft = (1.-smoothstep(.014,.2,abs(kernel.x))) * (1.-smoothstep(.6,.9,abs(kernel.y)));
      float pore = cos(22.*kernel.y + 4.*sin(16.*kernel.x));
      float peel = texture2D(map,kernel*.27).r;
      diffuseColor.rgb *= 1.+(.047*pore-.43*cleft+.46*(peel-.29))*(1.-smoothstep(.09,.57,aa));
    `);
  };
  return material;
}

// 淺碗的陶衣沿輪心分佈，刻痕和筆觸都使用實際半徑，不在碗底中央擠出接縫。
export function earthenware(stock) {
  return finish(new THREE.MeshStandardMaterial({ name: 'terracotta bowls', map: stock }), 'dish', `
    float height = vVessel.y;
    float radius = length(vVessel.xz);
    float rim = smoothstep(.131,.149,height);
    vec2 st = vVessel.xz + vec2(.39,-.26)*height;
    vec3 slip = texture2D(map,st*1.74+vShop).rgb;
    float grit = texture2D(map,st*11.37+vShop.yx).g;
    float dust = texture2D(map,st*36.14+vShop).r;
    float throwLine = height + .00051*(slip.g-.29) + .00014*sin(radius*883.);
    float contour = abs(throwLine-.124);
    float aa = min(.004,fwidth(contour));
    float ink = 1.-smoothstep(.004,.005+aa,contour);
    ink = max(ink,1.-smoothstep(.00084,.00119+aa,abs(contour-.0089)));
    ink = max(ink,1.-smoothstep(.039,.040+aa,height));
    ink = max(ink,smoothstep(.138,.143,height));
    float lip = 1.-smoothstep(.00089,.00127+aa,abs(throwLine-.145));
    float ring = abs(radius-.049+.0018*vVessel.x+.0017*(grit-.31));
    ink = max(ink,(1.-smoothstep(.0018,.00245+aa,ring))*smoothstep(.04,.05,height));
    float wheel = sin(1952.*(height+.23*radius)+grit)*(.5+.5*slip.g);
    float wear = smoothstep(.37,.56,dust+.31*grit)*(.19+.39*rim);
    float film = ink*(1.-wear);
    vec3 terracotta = mix(vec3(.42,.122,.056),vec3(.67,.31,.15),vShop.x);
    vec3 glaze = mix(vec3(.039,.017,.012),vec3(.14,.044,.023),vShop.y);
    vec3 pot = mix(terracotta,glaze,film);
    pot = mix(pot,vec3(.79,.48,.21),lip*(1.-wear)*.86);
    float cavity = 1.-.42*smoothstep(.045,.062,height)*(1.-smoothstep(.08,.156,radius));
    diffuseColor.rgb *= pot * cavity * (.54+.43*slip.r+.51*grit+.46*dust+.053*wheel);
    diffuseColor.rgb *= .55+.45*smoothstep(.0,.019,height);
    float marketRough = .586-.28*film+.26*(.29-grit)+.144*wear;
    float heightField = (.00019*wheel+.00034*grit+.00023*dust+.00017*ink)
      * (1.-smoothstep(.00061,.00288,aa));
  `, stock);
}
