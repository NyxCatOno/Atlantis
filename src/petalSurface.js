import * as THREE from 'three';
import plantSun from './plantSun.js';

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
  float detail = 1. - smoothstep(.05,.23,footprint);
  float fine = 1. - smoothstep(.009,.054,footprint);
  float thin = .048;
  float tissueHeight = 0.;
  float petalRoughness = .84;
  vec3 scatterTint = vec3(.84,1.04,.48);
  float cell = .5;
  float stainMask = .5;
  if (fine > .001) {
    vec2 grain = vec2(s, t) * vec2(39.,95.) + phase * 29.;
    cell = mix(.5,epidermis(grain),fine);
    stainMask = mix(.5,epidermis(grain*.192),fine);
  }
  if (kind > 3.5) {
    float pollen = epidermis(vec2(s*19.,t*16.) + phase);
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
    float stripe = crocusBlade * crease * smoothstep(.06,.36,t)
      * (1. - smoothstep(.15,.56,footprint));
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
      fold += .071 * sin(16. * u + phase) + .047 * sin(37. * drift) + .04 * fibre * fine;
      // Fine white rays open out from the throat, purple pigment gathers
      // beside the central veins and thins towards the rolled translucent lip.
      float ray = crocus * exp(-abs(u) * 4.2) * (1.-smoothstep(.14,.88,t));
      float channel = max(0.,1. - abs(abs(drift)-.39+.22*(1.-t)) * 11.);
      diffuseColor.rgb *= 1. + ray * vec3(.41,.43,.21);
      diffuseColor.rgb *= 1. - channel * crocus * vec3(.24,.36,.095) * detail;
      tissueHeight = (.00089 * fold + .000081 * stain) * detail;
    }
    // The dark basal blotch follows the veins and has an uneven border.
    float eye = anemone * (1. - smoothstep(.198,.37,t + .059*s*s - .085*stain + .038*sin(phase)));
    vec3 throat = mix(vec3(.59,.27,.148),vec3(.98,.47,.076),crocus);
    throat = mix(throat,vec3(.45,.44,.72),lavender);
    diffuseColor.rgb *= mix(throat, vec3(.94,.92,.98),root);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.036,.009,.028), .94 * eye);
    diffuseColor.rgb *= 1. + vec3(.042,.11,.16) * sin(phase) * root;
    diffuseColor.rgb *= 1. + fold * detail + .19 * edge;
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
    float margin = smoothstep(.80,.998,abs(s));
    float vein = 0.;
    if (detail > .0) {
      float offset = s + .016 * sin(10. * t + phase) * t;
      float rib = 1. - smoothstep(.007,.11 - .064 * t,abs(offset));
      float run = abs(offset);
      float bend = .11 * sin(19. * t + 1.7 * phase + 3.1 * s);
      float branch = t * (6.4 + 1.29 * sin(phase)) - run * (.72 + .53 * run + bend)
        + .098 * sin(11. * t + phase) + .14 * s;
      float fork = 1. - smoothstep(.009,.103,abs(fract(branch) - .5));
      // Secondary veins arc towards the tip and their smaller side loops
      // meet just inside the margin. Fade loops before they undersample.
      float loop = run * 6.6 + .39 * cos(branch * 6.283) + .24 * sin(18.*t + phase);
      float minor = 1. - smoothstep(.01,.125,abs(fract(loop) - .5));
      minor *= fine * (1.-margin) * smoothstep(.045,.28,run);
      float mottling = sin(13. * s + 3. * sin(17. * t + phase)) * sin(29. * t - 8. * s);
      vein = (.92 * rib * (1. - .56 * t) + .46 * fork * (1. - .71 * run) + .19 * minor) * detail;
      diffuseColor.rgb *= 1. + vein * vec3(1.28,.91,.66) + .092 * mottling * detail;
      float edge = abs(s) + .123*stainMask;
      float senile = smoothstep(.58,.94,petalTint.y);
      float damage = smoothstep(.83,1.13,edge)*smoothstep(.42,.78,stainMask)*detail;
      float dry = smoothstep(.82,1.,t + .17*(stainMask-.5) - .2*abs(sin(phase*.5)));
      vec3 h = vec3(.126,.063,.021);
      float spot = smoothstep(.68,.81,stainMask + .117 * (cell-.5)) * (1. - rib) * fine;
      float worn = (.62*damage + .31*dry + .48*spot) * (.33 + .67*senile);
      diffuseColor.rgb = mix(diffuseColor.rgb,h,clamp(worn * detail,0.,1.));
      diffuseColor.rgb *= 1.+.44*(stainMask-.5)+.14*(cell-.5);
      tissueHeight = .00055 * vein + .00014 * mottling * fine
        + .000083*(cell-.5) - .00019*damage;
    }
    vec3 freshness = mix(vec3(.77,.89,1.09),vec3(1.42,1.17,.74),petalTint.y);
    diffuseColor.rgb *= freshness * mix(vec3(.95,1.,.98),vec3(1.37,1.15,.76),margin * detail);
    if (!gl_FrontFacing) diffuseColor.rgb *= vec3(1.05,1.11,1.24);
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
    vec3 petalEye = normalize(vViewPosition);
    float facing = dot(normal,petalEye);
    float through = max(0., -dot(normal, directLight.direction)*sign(facing));
    float angle = max(0., -dot(directLight.direction, petalEye));
    float halo = angle * angle * angle * angle;
    vec3 transmitted = diffuseColor.rgb * scatterTint * thin * RECIPROCAL_PI;
    outgoingLight += transmitted * directLight.color * through * (.74 + .68 * halo);
    float grazing = saturate(1.-abs(facing));
    // The outer lamina is thinner than its root or veins. Do not light
    // stems and pollen with the transparent petal response.
    float rim = plantRim(facing,through,angle,directLight.color);
    float petalTip = smoothstep(.19,.97,max(t,abs(s)*.84));
    float laminate = step(.5,kind)*(1.-step(3.5,kind)) * (.54+.91*petalTip);
    outgoingLight += transmitted * directLight.color * vec3(1.26,1.09,.83)
      * rim * laminate * min(1.,thin*1.84);
    // Broad skylight also passes through thin tissue in the shade. Reuse
    // irradiance from the scene so the effect follows dusk and moonlight.
    float silk = thin * (.38 + .26 * grazing) * (1. - .62 * through);
    outgoingLight += reflectedLight.indirectDiffuse * scatterTint * silk;
  #endif
  #if NUM_HEMI_LIGHTS > 0
    // Back faces receive the hemisphere seen from the other side of the
    // tissue. Keep the veins darker and preserve the hue of the night sky.
    vec3 reverseSky = getHemisphereLightIrradiance(hemisphereLights[0], -normal);
    float underside = smoothstep(-.42,.63,-dot(hemisphereLights[0].direction, normal));
    outgoingLight += diffuseColor.rgb * reverseSky * scatterTint * RECIPROCAL_PI
      * thin * (.17 + .56 * underside);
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
    shader.fragmentShader = plantSun + varyings + cells + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n${tissue}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = petalRoughness;')
      .replace('#include <normal_fragment_maps>', relief)
      .replace('#include <opaque_fragment>', `${backlight}\n#include <opaque_fragment>`);
  };
  return material;
}
