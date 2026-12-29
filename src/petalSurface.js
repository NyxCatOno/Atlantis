import * as THREE from 'three';

const varyings = `
  varying vec3 petalCoords;
  varying vec2 petalTint;
`;

// 每片花瓣沿根尖座標逐漸變薄，主脈和分岔脈以不同曲率向外展開。
// 以螢幕像素涵蓋的寬度濾掉遠景細脈，避免細節在移動時閃爍。
const cells = `
  float epidermis(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f*f*(3.-2.*f);
    vec4 h = fract(dot(i,vec2(.1031,.11369))+vec4(0.,.1031,.11369,.21679));
    h = fract((h + 23.81)*h*81.);
    return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
  }
`;

const tissue = `
  float s = clamp(petalCoords.x,-1.,1.);
  float t = clamp(petalCoords.y,0.,1.);
  float kind = petalCoords.z;
  float cultivar = petalTint.x;
  float phase = petalTint.y * 6.2831853;
  float footprint = max(fwidth(s), fwidth(t) * 1.7);
  float detail = 1. - smoothstep(.043,.21,footprint);
  float fine = 1. - smoothstep(.012,.063,footprint);
  float thin = .048;
  float tissueHeight = 0.;
  float petalRoughness = .84;
  vec3 scatterTint = vec3(.84,1.04,.48);
  float cell = .5;
  float stainMask = .5;
  if (fine > .001) {
    vec2 grain = vec2(s, t) * vec2(74.,162.) + phase * 29.;
    cell = mix(.5,epidermis(grain),fine);
    stainMask = mix(.5,epidermis(grain*.192),fine);
  }
  if (kind > 3.5) {
    float pollen = fract(52.982 * fract(dot(vec2(s,t),vec2(11.07,17.93))));
    diffuseColor.rgb *= .77 + .33 * t + .57 * (pollen - .5) * detail;
    tissueHeight = .000066 * pollen * detail;
    petalRoughness = .96;
  } else if (kind > 2.5) {
    float crocusBlade = step(3.5,cultivar);
    float dry = smoothstep(.64,.96,t + .14 * sin(phase));
    float straw = sin(23. * s + .75 * sin(t * 8. + phase));
    float crease = 1. - smoothstep(.02,.16 + .085 * crocusBlade,abs(s));
    dry *= 1. - .82 * crocusBlade;
    diffuseColor.rgb *= mix(vec3(.94,1.,.89),vec3(1.54,.96,.61),dry);
    diffuseColor.rgb *= 1. + detail * (.13 * straw + .38 * crease);
    // A pale channel runs down the inward fold of a crocus blade.
    float stripe = crocusBlade * crease * detail * smoothstep(.06,.36,t);
    diffuseColor.rgb += vec3(.12,.14,.089) * stripe;
    tissueHeight = (.00029 * crease + .000065 * straw) * detail - .00045 * stripe;
    petalRoughness = .69 + .21 * dry - .13 * crocusBlade;
    thin = .37 * (1. - .42 * crease * detail);
  } else if (kind > 1.5) {
    float lavender = step(3.5,cultivar);
    float crocus = step(2.5,cultivar) - lavender;
    float anemone = step(1.5,cultivar) - step(2.5,cultivar);
    float root = smoothstep(.035,.53,t);
    float edge = smoothstep(.74,.99,max(abs(s),t));
    float stain = 0.;
    float fold = 0.;
    if (detail > .0) {
      float u = s * (.67 + .38 * t) + .036 * sin(5. * t + phase) * t;
      float drift = u + .025 * sin(8. * t + u * 9. + phase) * t;
      float stem = 1. - smoothstep(.012,.07,abs(u));
      float vein = 1. - smoothstep(.018,.138,abs(fract(drift * (3.54 + .66 * sin(phase)) + .5) - .5));
      float fork = 1. - smoothstep(.0,.13,abs(fract(u * 7. + .63 * t + .16 * sin(phase)) - .5));
      float fibre = sin(113. * drift + 8. * cos(7. * u + 2.5 * t + phase) + 1.48*stainMask);
      float pleat = sin(35.*drift + phase + 3.7*sin(6.*s + 1.13*t) + .58*cell);
      fold += fine*(.039*pleat + .092*(cell-.5) + .065*(stainMask-.5));
      stain = (stem * .51 + vein * .51 + fork * .16 * t) * detail * (1. - .27 * t);
      fold += .109 * sin(16. * u + phase) + .067 * sin(37. * drift) + .056 * fibre * fine;
      tissueHeight = (.00119 * fold + .00009 * stain) * detail;
    }
    // The dark basal blotch follows the veins and has an uneven border.
    float eye = anemone * (1. - smoothstep(.198,.37,t + .059*s*s - .085*stain + .038*sin(phase)));
    vec3 throat = mix(vec3(.59,.27,.148),vec3(.98,.47,.076),crocus);
    throat = mix(throat,vec3(.45,.44,.72),lavender);
    diffuseColor.rgb *= mix(throat, vec3(.94,.92,.98),root);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.036,.009,.028), .94 * eye);
    diffuseColor.rgb *= 1. + vec3(.042,.11,.16) * sin(phase) * root;
    diffuseColor.rgb *= 1. + fold * detail + .12 * edge;
    diffuseColor.rgb *= 1. - stain * mix(vec3(.17,.25,.26),vec3(.46,.6,.19),crocus);
    thin = (.29 + .27 * root + .16 * edge) * (1. - .52 * stain) * (1. - .75 * eye);
    scatterTint = mix(vec3(1.07,.91,.73),vec3(1.05,.83,1.),crocus);
    float pigment = smoothstep(.3,.8,stainMask + (cell-.5)*.27);
    float whiteSpot = max(0.,pigment-.6)*edge*(1.-crocus);
    vec3 pollen = vec3(.13,.066,.023)*smoothstep(.68,.92,cell)*(1.-root);
    float bruise = 1.-smoothstep(.06,.22,stainMask);
    diffuseColor.rgb *= 1.+.086*(pigment-.5)-.14*bruise;
    diffuseColor.rgb += pollen + .13*whiteSpot;
    petalRoughness = .704 + .1 * (1. - root) + .08*stainMask;
  } else if (kind > .5) {
    float margin = smoothstep(.83,.998,abs(s));
    float vein = 0.;
    if (detail > .0) {
      float rib = 1. - smoothstep(.0,.092 - .049 * t,abs(s));
      float branch = t * (6.8 + sin(phase)) - .87 * pow(abs(s),1.4)
        + .097 * sin(11. * t + phase) + .08 * s;
      float fork = 1. - smoothstep(.0,.094,abs(fract(branch) - .5));
      float mottling = sin(13. * s + 3. * sin(17. * t + phase)) * sin(29. * t - 8. * s);
      vein = (.72 * rib * (1. - .62 * t) + .35 * fork * (1. - abs(s))) * detail;
      diffuseColor.rgb *= 1. + vein + .117 * mottling * detail;
      float edge = abs(s) + .123*stainMask;
      float damage = smoothstep(.888,1.1,edge)*smoothstep(.34,.84,cell)*fine;
      float dry = smoothstep(.82,1.,t + .17*(stainMask-.5) - .2*abs(sin(phase*.5)));
      vec3 h = vec3(.126,.063,.021);
      diffuseColor.rgb = mix(diffuseColor.rgb,h,(.35*damage+.28*dry)*detail);
      diffuseColor.rgb *= 1.+.31*(stainMask-.5)+.19*(cell-.5);
      tissueHeight = .00045 * vein + .000082 * mottling * fine
        + .000186*(cell-.5) - .0002*damage;
    }
    diffuseColor.rgb *= mix(vec3(.93,1.,.98),vec3(1.37,1.15,.76),margin * detail);
    thin = (.31 + .09 * t + .19 * margin * detail) * (1. - .67 * vein);
    petalRoughness = .57 + .14 * petalTint.y + .13 * vein;
  } else {
    float fibre = sin(28.*s + 2.*sin(t*7.+phase));
    diffuseColor.rgb *= 1.+fine*(.13*fibre+.32*(cell-.5));
    tissueHeight = .000074*fibre*fine;
    thin = .165;
  }
`;

// 以公尺表示脈紋的凸起。按表面梯度擾動受光法線，葉緣側視時限制斜率。
const relief = `
  vec3 dx = dFdx(-vViewPosition);
  vec3 dy = dFdy(-vViewPosition);
  vec3 across = cross(dy,normal);
  vec3 along = cross(normal,dx);
  float area = dot(dx,across) * faceDirection;
  vec3 slope = dFdx(tissueHeight) * across + dFdy(tissueHeight) * along;
  normal = normalize(normal - sign(area) * slope / max(abs(area) + 2. * length(slope),1.e-10));
`;

// 城內只有一盞日月方向光。沿用 Three 已套用投影的入射光，樹蔭下不會額外發光。
const backlight = `
  #if NUM_DIR_LIGHTS > 0 && defined(RE_Direct)
    float through = max(0., -dot(normal, directLight.direction));
    float angle = max(0., -dot(directLight.direction, normalize(vViewPosition)));
    float halo = angle * angle * angle * angle;
    vec3 transmitted = diffuseColor.rgb * scatterTint * thin * RECIPROCAL_PI;
    outgoingLight += transmitted * directLight.color * through * (.74 + .68 * halo);
    float grazing = 1.-abs(dot(normal,normalize(vViewPosition)));
    outgoingLight += diffuseColor.rgb * directLight.color * thin * (.02 + .03*pow(grazing,3.));
    // Broad skylight also passes through thin tissue in the shade. Reuse
    // irradiance from the scene so the effect follows dusk and moonlight.
    float silk = thin * (.42 + .29 * grazing) * (1. - .62 * through);
    outgoingLight += reflectedLight.indirectDiffuse * scatterTint * silk;
  #endif
`;

export default function petals() {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: .8,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = varyings + 'attribute vec3 ribs; attribute vec2 pigment;\n'
      + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        petalCoords = ribs;
        petalTint = vec2(pigment.x, fract(pigment.y / 256. + dot(instanceMatrix[3].xz,vec2(.37,.13))));
      `);
    shader.fragmentShader = varyings + cells + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n${tissue}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = petalRoughness;')
      .replace('#include <normal_fragment_maps>', relief)
      .replace('#include <opaque_fragment>', `${backlight}\n#include <opaque_fragment>`);
  };
  return material;
}
