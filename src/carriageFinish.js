import * as THREE from 'three';

// 毛流、皮具、車枋、麻繩、織物和陶罐的局部座標都隨形體移動，明暗與粗糙度共用圓滑的層級取樣。
const surface = `
  vec4 grain = texture2D(map,vMapUv)-.5;
  vec4 wear = texture2D(map,vMapUv*.217+vec2(.616,.074))-.5;
  float kind = vCraft.z;
  float relief = 0.;
  float rough = vCraft.x;
  float polish = vCraft.y;
  float hair = 0.;
  if (kind>.5 && kind<1.5) {
    vec3 p = vTack;
    vec4 soft = texture2D(map,1.64*vec2(p.x+.19*p.z,p.y-.38*p.z))-.5;
    float face = smoothstep(.8,1.13,p.z)*smoothstep(1.48,1.64,p.y);
    float flank = mix(grain.x,soft.x,.61*face)*.45 + wear.x*.21 + wear.w*.21;
    float hairs = clamp(.947+flank,.46,1.57);
    float neck = smoothstep(.21,.77,p.z)*smoothstep(1.36,1.86,p.y);
    float warmth = smoothstep(.66,1.42,p.y);
    diffuseColor.rgb *= mix(vec3(.66,.65,.64),vec3(.93,.93,.984),warmth)*hairs;
    float orbit = length((p.yz-vec2(1.934,1.106))*vec2(15.,12.));
    float lip = length((p.yz-vec2(1.655,1.369))*vec2(14.,18.));
    float socket = (1.-smoothstep(.18,1.2,min(orbit,lip))) * smoothstep(.042,.102,abs(p.x));
    diffuseColor.rgb *= 1.-neck*.121+.086*grain.b-.5*socket;
    rough = clamp(.605+.083*wear.w+.12*grain.r-.043*neck+.07*face-.08*socket,.49,.81);
    hair = 1.;
    relief = (.51*mix(grain.x,soft.x,face*.68)+.21*grain.z)*.00079;
  } else if (kind>1.5 && kind<2.5) {
    float cut = clamp(1.09+1.05*grain.y+.388*wear.y+.138*grain.b,.44,1.61);
    float rubbed = smoothstep(.14,.48,wear.w+.33*grain.b);
    diffuseColor.rgb *= mix(vec3(.92,.835,.738),vec3(1.28,1.21,1.013),rubbed)*cut;
    rough += .14*grain.y+.08*wear.w;
    relief = .00123*grain.y+.00073*grain.b;
  } else if (kind>2.5 && kind<3.5) {
    float scars = .72*grain.b+.36*wear.b+.33*wear.w;
    float crease = abs(fract(vMapUv.y*2.)-.5);
    float groove = 1.-smoothstep(.014,.046+fwidth(vMapUv.y),abs(crease-.337));
    float stitches = 1.-smoothstep(.26,.455,abs(fract(vMapUv.x*35.)-.5));
    float fine = 1.-smoothstep(.011,.046,fwidth(vMapUv.x));
    diffuseColor.rgb *= 1.13+scars+.43*groove;
    diffuseColor.rgb += vec3(.198,.105,.042)*groove*stitches*fine;
    rough += .172*scars;
    relief = .00061*scars+.00042*groove*stitches;
  } else if (kind>3.5 && kind<5.5) {
    vec2 rows = vMapUv * vec2(91.,101.);
    float visible = 1.-smoothstep(.21,.82,max(fwidth(rows.x),fwidth(rows.y)));
    float thread = sin(6.2832*rows.x)*sin(6.2832*rows.y);
    if (kind<4.5) {
      float twist = vMapUv.x*43.+vMapUv.y*3.;
      visible = 1.-smoothstep(.12,.79,fwidth(twist));
      thread = cos(6.2832*twist);
    }
    float yarn = .19*thread*visible+.43*grain.z+.23*wear.w;
    diffuseColor.rgb *= 1.+yarn;
    relief = yarn*.0022;
    rough += .077*grain.z;
  } else if (kind>5.5 && kind<6.5) {
    float throwing = .46*grain.y+.33*grain.b+.23*wear.w;
    diffuseColor.rgb *= vec3(1.09,1.,.94)*(1.+throwing);
    relief = throwing*.00098;
    rough += .117*wear.b;
  } else if (kind>7.5) {
    float ridges = .53*grain.y+.31*grain.b+.42*wear.w;
    diffuseColor.rgb *= .84+ridges;
    rough = .59+.197*ridges;
    relief = .0011*ridges;
  } else if (kind>6.5) {
    hair = .76;
    float braid = cos(vMapUv.x*125.664+3.*wear.w);
    float lock = braid*(1.-smoothstep(.009,.04,fwidth(vMapUv.x)));
    diffuseColor.rgb *= 1.12+.74*grain.x+.57*wear.x+.23*lock;
    rough = .54+.148*grain.x+.055*lock;
    relief = .00065*grain.x+.00034*lock;
  } else if (vCraft.y>.32) {
    float oxide = smoothstep(.11,.45,wear.w+.55*grain.b);
    diffuseColor.rgb *= mix(vec3(1.11,1.04,.99),vec3(.41,.548,.57),oxide);
    rough = clamp(rough+.178*oxide+.138*grain.b,.21,.79);
    polish *= 1.-.51*oxide;
    relief = .00041*grain.b;
  }
`;

// 馬頭的白斑和四肢襪紋沿用綁定前的座標，按毛色調整形狀，不會在抬腿時滑動。
const markings = `
  #include <color_fragment>
  if (kind>.5 && kind<1.5) {
    float variation = fract(dot(pigment,vec3(43.141,75.52,31.112)));
    float edge = .0019*grain.r+.0041*wear.w;
    float band = abs(vTack.x+.005*sin(vTack.y*28.+variation*7.)+edge);
    float width = .013+.024*variation+.026*smoothstep(1.901,2.,vTack.y);
    float blaze = smoothstep(1.62,1.731,vTack.y)*smoothstep(2.235,2.28,vTack.z+.56*vTack.y)
      *(1.-smoothstep(width*.48,width,band))*smoothstep(.21,.55,variation);
    float side = step(.0,vTack.x);
    float front = step(.0,vTack.z);
    float socks = fract(variation*1.67 + .51*side+.347*front);
    float level = .161+.17*socks+.026*sin(vTack.z*46.)+.01*cos(vTack.x*67.)+edge;
    float sock = step(.51,socks)*(1.-smoothstep(level-.021,level+.021,vTack.y));
    vec3 white = mix(vec3(.37,.311,.233),vec3(.681,.587,.471),blaze);
    diffuseColor.rgb = mix(diffuseColor.rgb,white*(.98+.39*grain.r+.21*wear.r),max(blaze,sock));
  }
`;

const normals = `
  #include <normal_fragment_maps>
  vec3 gradX = dFdx(-vViewPosition);
  vec3 gradY = dFdy(-vViewPosition);
  vec3 aT = cross(gradY,normal);
  vec3 aB = cross(normal,gradX);
  float detT = dot(gradX,aT);
  vec3 perturb = (dFdx(relief)*aT+dFdy(relief)*aB)*sign(detT)/max(1.e-10,abs(detT));
  normal = normalize(normal-perturb*min(1.,.38/max(.001,length(perturb))));
`;

export function surfaceShader(shader, coat) {
  const vary = 'varying vec4 vCraft; varying vec3 vTack; uniform vec3 pigment;\n';
  shader.uniforms.pigment = { value: new THREE.Color(coat) };
  shader.vertexShader = vary + 'attribute vec4 craft;\n' + shader.vertexShader.replace(
    '#include <color_vertex>', `
      #include <color_vertex>
      vCraft = craft;
      vTack = position;
      vColor.rgb *= mix(vec3(1.),pigment,craft.w);
    `,
  );
  shader.fragmentShader = vary + shader.fragmentShader
    .replace('#include <map_fragment>', surface)
    .replace('#include <color_fragment>', markings)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough,.09,.986);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = polish;')
    .replace('#include <normal_fragment_maps>', normals)
    .replace('#include <opaque_fragment>', `
      float velvet = 1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      outgoingLight += reflectedLight.directDiffuse * vec3(.31,.27,.2)*hair*velvet*velvet;
      #include <opaque_fragment>
    `);
}

export function reinLeather() {
  const leather = new THREE.MeshStandardMaterial({ color: 0x4c2a18, roughness: .654 });
  leather.onBeforeCompile = (shader) => {
    const vary = 'varying vec2 vPlait;\n';
    shader.vertexShader = vary + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvPlait = uv;');
    shader.fragmentShader = vary + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float edge = abs(sin(vPlait.y * 6.2832));
      float groove = 1.-smoothstep(.025,.11,abs(edge-.77));
      float stitch = smoothstep(.14,.46,cos(vPlait.x*2200.))*(1.-smoothstep(.06,.43,fwidth(vPlait.x*350.)));
      float worn = .074*sin(117.*vPlait.x)*cos(43.*vPlait.y+71.*vPlait.x);
      diffuseColor.rgb *= 1.17+worn+.33*smoothstep(.83,.98,edge)+groove*(2.91*stitch-.47);
    `);
  };
  return leather;
}
