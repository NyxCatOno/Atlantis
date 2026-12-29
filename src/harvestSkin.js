import * as THREE from 'three';

// 果皮上的斑點沿著模型表面延伸，不隨鏡頭游動。所有果粒共用一批，毋須額外貼圖。
const peel = `
  varying vec3 vOrchard;
  varying float vRind;
  float fleck(vec3 p){
    vec3 q = fract(p*.1031);
    q += dot(q,q.yzx + 33.33);
    return fract((q.x+q.y)*q.z);
  }
  float bloomNoise(vec3 p) {
    vec3 v = floor(p);
    vec3 a = fract(p);
    a = a*a*(3.-2.*a);
    vec3 e = vec3(1.,0.,1.);
    return mix(mix(mix(fleck(v),fleck(v+e.xyy),a.x),
      mix(fleck(v+e.yxy),fleck(v+e.xxy),a.x),a.y),
      mix(mix(fleck(v+e.yyx),fleck(v+e.xyx),a.x),
      mix(fleck(v+e.yxx),fleck(v+e.xxx),a.x),a.y),a.z);
  }
`;

const flesh = `
  #include <color_fragment>
  float softPore = 0.;
  float matte = 0.;
  if (vRind>.1) {
    float tone = bloomNoise(vOrchard*vec3(137.,57.,144.));
    float speck = bloomNoise(vOrchard*486.);
    vec3 seed = vOrchard*757.;
    float resolved = 1.-smoothstep(.39,1.89,length(fwidth(seed)));
    float grain = fleck(floor(seed));
    softPore = resolved * (.27*(speck-.5)+.32*(grain-.5));
    if(vRind>.8) {
      float dotSkin = smoothstep(.89,.98,grain)*resolved;
      float bruise = smoothstep(.74,.971,tone*.63+speck*.37);
      diffuseColor.rgb *= vec3(.85+.37*tone,.68+.85*tone,.63+.83*tone)
        *(1.+softPore-.45*bruise);
      diffuseColor.rgb += vec3(.109,.043,.012)*dotSkin;
      matte = .038+.18*bruise;
    } else {
      float dust = smoothstep(.32,.81,.68*tone+.32*speck);
      diffuseColor.rgb *= 1.02+.18*(speck-.5)+.53*softPore;
      diffuseColor.rgb += vec3(.018,.023,.032)*dust;
      matte = .034+.22*dust;
    }
  }
`;

export default function harvestSkin() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .385 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute float rind; varying vec3 vOrchard; varying float vRind;\n'
      + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vOrchard = position;
        vRind = rind;
      `);
    shader.fragmentShader = peel + shader.fragmentShader
      .replace('#include <color_fragment>', flesh)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        roughnessFactor += matte;
        normal = normalize(normal-.115*vec3(dFdx(softPore),dFdy(softPore),0.));
      `);
  };
  return material;
}

// 杯口內壁的倒影沿弧形液面變窄，光色由既有環境照明提供。
export function libation() {
  const wine = new THREE.MeshStandardMaterial({ color: 0x430616, roughness: .105 });
  wine.onBeforeCompile = (shader) => {
    const vary = 'varying vec3 vLiquid;\n';
    shader.vertexShader = vary + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvLiquid = position;');
    shader.fragmentShader = vary + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      float radius = length(vLiquid.xz);
      float edge = smoothstep(.116,.139,radius);
      float line = 1.-smoothstep(.00081,.0031+fwidth(radius),abs(.135-radius));
      diffuseColor.rgb *= vec3(.69,.37,.24)+vec3(1.2,.71,.36)*edge;
      vec3 glance = reflect(-normalize(vViewPosition),normal);
      float contact = smoothstep(.52,.91,dot(glance,normalize(vec3(.86,.43,.1))));
      diffuseColor.rgb += vec3(.106,.039,.008)*(line*.84+edge*.37)*(.32+contact);
    `);
  };
  return wine;
}
