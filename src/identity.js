import * as THREE from 'three';
import { sequence } from './peopleMesh.js';

const dye = [
  0xc0ab89, 0x964730, 0xb0734c, 0xe1d5bc, 0x786450, 0xd7b781, 0xcbb593, 0xb1864f,
  0x6c6251, 0xa99879, 0x4f685d, 0xcb9d5d, 0x617786, 0x824939, 0xd3b68f, 0x734748,
  0xaca58e, 0xd4caac, 0x986652, 0xb8b6a7, 0x826351, 0x3f6271, 0x904340, 0x93876a,
];
const border = [0x67423a, 0x97513b, 0xb88a53, 0x473634, 0x355561, 0x534041,
  0x414941, 0x833738, 0x7b5c37, 0x475875, 0x833c28, 0x757361, 0x9b7b54];
const roots = [0x2b211b, 0x231a15, 0x502f20, 0x34201a, 0x472c21, 0x201816, 0x6a4733];
const aged = [0x534537, 0x928475, 0x594b3c, 0x6b6057, 0x433026, 0xa19b8c];
const eyes = [0x4b3123, 0x5c3e29, 0x422f22, 0x514a39, 0x352115, 0x654521, 0x34403a];

function ratio(target, source) {
  return new THREE.Vector3(target.r / source.r, target.g / source.g, target.b / source.b);
}

// 以造型控制鬍鬚輪廓，再由個人參數變化濃淡及顏色。
export function beardStyle(style) {
  if (style.female) return 0;
  const index = style.passenger ? style.seed : style.seed / 2;
  return [0, 1, 0.32, 0.74, 0.13, 0.52, 0.92, 0.46, 0, 0.21, 0.81][index % 11];
}

function clothDye(style, random) {
  random();
  random();
  random();
  const paint = new THREE.Color(dye[Math.floor(random() * dye.length)]).lerp(style.base, .23);
  return paint.offsetHSL((random() * 2 - 1) * .018, (random() * 2 - 1) * .07, (random() * 2 - 1) * .058);
}

export function streetDye(serial, style) {
  return clothDye(style, sequence(Math.imul(serial + 91, 0x9e3779b1)));
}

// 網格共用，染色、衣長、眉骨、鼻樑、下顎和髮色各自取樣。亂數不依鏡頭或時間變動。
export function identity(serial, style, seated = false) {
  const random = sequence(Math.imul(serial + 91, 0x9e3779b1));
  const paint = clothDye(style, random);
  const centered = () => random() * 2 - 1;
  const pick = (array) => new THREE.Color(array[Math.floor(random() * array.length)]);
  const hem = pick(border).offsetHSL(centered() * 0.014, 0.012, centered() * 0.051);
  const silver = (style.type === 2 && random() > 0.17) || random() < 0.086;
  const locks = pick(silver ? aged : roots);
  const shade = 0.97 + centered() * 0.242;
  const warm = centered() * 0.062;
  const body = new THREE.Vector4(centered(), centered(), centered(), centered());
  const profile = new THREE.Vector4(centered(), centered(), centered(), centered());
  const shape = new THREE.Vector4(style.length, seated ? 0.4 : 0, random(), random());
  return {
    profile, body, shape,
    base: ratio(paint, style.base),
    trim: ratio(hem, style.border),
    hair: ratio(locks, style.hair),
    skin: new THREE.Vector3(shade + warm, shade, shade - warm),
    iris: ratio(pick(eyes), new THREE.Color(0x513826)),
    fold: new THREE.Vector2(),
    gaze: new THREE.Vector2(),
    expression: new THREE.Vector3(),
    articulation: new THREE.Vector4(),
    diction: new THREE.Vector4(),
    beardTone: locks,
    traits: new THREE.Vector4(
      (silver ? 0.71 : 0.07) + random() * 0.26, beardStyle(style) * (0.91 + 0.09 * random()),
      random() * 239.5, style.female ? 0.02914 : 0.02961,
    ),
  };
}

const proportions = `
  float tag = surface;
  if (tag == 1.) vColor.rgb *= dyeMain;
  if (tag == 5.) vColor.rgb *= dyeHem;
  if (tag == 2.) vColor.rgb *= dyeHair;
  if (tag == 3. || tag == 4.) vColor.rgb *= skinTone;
  if (tag == 6.) vColor.rgb *= eyeTone;
`;

// 著色和投影共用體型、表情與衣襬形變。
export const silhouette = `
  float y = position.y + dress.y;
  vec3 p = position;
  if (y > 1.405) {
    // 同時移動眼球、眼瞼和髮際，保留五官接合。
    float head = smoothstep(1.405,1.53,y);
    float cheek = 1. - smoothstep(.013,.058,abs(y-1.58));
    float jaw = 1. - smoothstep(.001,.057,abs(y-1.54));
    float eye = 1. - smoothstep(.011,.04,abs(y-1.629));
    float front = smoothstep(.047,.09,p.z);
    float nose = (1. - smoothstep(.004,.026,abs(p.x))) * front
               * (1. - smoothstep(.007,.041,abs(y-1.595)));
    float mouthY = 1.5658 - .011 * step(.0294,living.w);
    float lips = (1. - smoothstep(.005,.032,abs(p.x))) * front
               * (1. - smoothstep(.001,.018,abs(y-mouthY)));
    p.x *= 1. + head * (.062 * features.x + .089 * cheek*features.y + .14 * jaw*features.z);
    p.x += .0022 * sign(p.x) * eye * features.w * front;
    p.z += head * (nose * .008 * habitus.z + jaw * .004 * features.z - eye*.002*features.w);
    p.x += head * front * (.0025 * jaw * habitus.y + .0018 * nose * features.w);
    p.y += head * front * p.x * (.036 * eye * habitus.w + .043 * lips * features.x);
    // 以連續權重分配左右表情，避免鼻樑與唇中央沿中線裂開。
    float side = smoothstep(-.014,.014,position.x)*2.-1.;
    float smile = expression.x + side*articulation.x;
    // 微笑達最大行程後減速，避免唇角突然拉成尖角。
    float excess = max(smile-.55,0.);
    smile += excess/(1.+3.1*excess) - excess;
    float lift = expression.y + side*articulation.y;
    // 六個原始頭型嘴角距中線約 20–27 mm。在原始座標上沿唇線漸增
    // 提拉，讓唇峰、嘴角與外側的皮膚連續，顴肌稍後向外隆起。
    float lateral = abs(position.x);
    float broad = step(.0294,living.w);
    float rim = .0215 + .004*broad;
    float corner = front*smoothstep(.004,rim,lateral)*(1.-smoothstep(rim,.053,lateral))
      * (1.-smoothstep(.004,.031,abs(y-mouthY)));
    float cheekLift = front*(1.-smoothstep(.011,.034,abs(y-1.591)))
      * smoothstep(.013,.036,lateral)*(1.-smoothstep(.044,.072,lateral));
    float hollow = front*(1.-smoothstep(.001,.008,abs(lateral-rim-.004+.32*(y-mouthY))))
      * (1.-smoothstep(.003,.016,abs(y-mouthY)));
    float brow = front*smoothstep(1.632,1.64,y)*(1.-smoothstep(1.648,1.668,y))
      * (1.-smoothstep(.038,.058,lateral));
    float joy = smoothstep(.08,.78,smile);
    float pull = .0052*smile + (.0039-.0018*broad)*joy;
    float cheekTone = .48*smile + .68*articulation.z + .15*diction.z;
    float arch = smoothstep(.016,.039,lateral);
    p.y += lips * abs(p.x) * .109 * habitus.y - .0025 * nose * features.y;
    p.y += brow*(.0048*lift + (.00145*arch-.00052)*joy);
    p.x += side*.0016*brow*lift;
    if (front > 0. && lateral < .075 && y > 1.52 && y < 1.626) {
      // 唇緣上下部位靜止時在高度上重疊，依下顎的蒙皮權重區分。
      // 口腔入口使用相同權重，牙齒則留在原本的上顎位置。
      float lowerLip = 1.-smoothstep(-.003,.003,y-mouthY);
      float tissue = 1.;
      #ifdef USE_SKINNING
        if (skinIndex.y == 14.) lowerLip = smoothstep(.12,.84,skinWeight.y);
        if (tag == 0. && skinIndex.x == 2. && skinIndex.y == 0.) tissue = 0.;
      #endif
      float closed = 1.-smoothstep(.035,.53,articulation.w);
      float seal = closed*(.23+.19*joy+.22*diction.x);
      float pucker = max(0.,expression.z);
      float spread = max(0.,-expression.z);
      float tucked = diction.y*lowerLip;
      float upper = diction.z*(1.-lowerLip);
      float openLip = smoothstep(.04,.59,articulation.w);
      // 唇輪匝肌向前收攏或向兩旁展開。唇齒音將下唇向齒緣內捲，
      // 發閉唇音則讓肌肉先壓合，維持嘴角和黏膜的連續。
      float seam = y-mouthY-.0009;
      float mouthRise = .00098*joy*closed + .00118*upper + .00039*tucked
        + .00121*diction.y*(1.-lowerLip)
        + .00057*diction.x*(lowerLip-.48) - .00089*lowerLip*openLip;
      // 圓唇把開口集中在正中，口角向內聚攏；展唇時則沿牙弓橫向拉開。
      float rimShape = smoothstep(.003,.015,lateral);
      mouthRise += pucker*openLip*(.48-lowerLip)*(.00352-.00634*rimShape);
      p.y += tissue*(lips*mouthRise + corner*(pull-seam*seal)
        + cheekLift*.0051*cheekTone);
      p.x += tissue*side*corner*(.0032*smile + .0028*joy + .0024*spread - .0046*pucker);
      p.x -= tissue*lips*p.x*(.14*expression.z+.082*pucker);
      p.z += tissue*(.0034*cheekLift*cheekTone - .00131*hollow*joy
        + lips*(.00372*pucker - .00117*spread - .00184*tucked
        + .00046*diction.x + .00087*lowerLip*openLip));
      // 從唇峰沿人中延伸到鼻翼。吸氣時鼻孔外擴，展唇時向上提拉；
      // 提拉的幅度沿鼻梁衰減，不讓整個鼻尖跟著下顎跳動。
      float ridge = front*(1.-smoothstep(.001,.006,abs(lateral-.004)))
        * smoothstep(.003,.012,seam)*(1.-smoothstep(.013,.025,seam));
      float wing = front*(1.-smoothstep(.0032,.0095,abs(lateral-.014)))
        * (1.-smoothstep(.003,.013,abs(y-1.584+.003*broad)));
      p.x += side*wing*(.00124*diction.w+.00052*diction.z);
      p.y += wing*(.00107*diction.z+.00074*joy)
        + ridge*(.00086*diction.z-.00031*diction.x);
      p.z += ridge*(.00111*pucker+.00052*diction.z)+.00053*wing*diction.w;
    }
    // 笑時顴部將下瞼推向上方，睫毛與淚線跟進，角膜保留原曲面。
    if (tag != 7. && y > 1.595 && y < 1.627) {
      float lid = front*(1.-smoothstep(.007,.023,abs(abs(position.x)-living.w)))
        * smoothstep(1.595,1.617,y)*(1.-smoothstep(1.623,1.627,y));
      p.y += (.00211-.0004*broad)*lid*articulation.z;
      p.z += .00064*lid*articulation.z;
    }
    p.y += head * ((y - 1.485) * .041 * features.w + .0015 * features.z);
  }
  float dressed = float(tag == 1. || tag == 5. || tag == 8.);
  float torso = smoothstep(.69,1.01,y) * (1. - smoothstep(1.36,1.518,y));
  float waist = 1. - smoothstep(.04,.279,abs(y-1.063));
  p.x *= 1. + habitus.x * (.042 * torso + .047*waist);
  p.z *= 1. + habitus.x * (.067 * torso + .064*waist) * (1. - smoothstep(.15,.31,abs(p.z)));
  if (dressed > .5 && dress.y == 0. && dress.x > 0.) {
    float skirt = 1. - smoothstep(dress.x,.983,y);
    float low = 1. - smoothstep(.0,.12,abs(y-dress.x));
    float ripples = sin(17.6 * y + 11. * p.x + drape.x) * cos(7. * p.z + drape.y);
    p.z += skirt * (ripples * .013 + sin(drape.x)*.009) * drape.y;
    p.x += low * (.011 * cos(drape.x) + .006 * ripples) * drape.y;
    p.y += skirt * ((dress.x > .34 ? .084 : .041) * habitus.w + ripples * .008 * drape.y);
  }
  transformed = p;
`;

// 毛尖在自然睜眼時向上捲，閉眼時沿眼瞼的轉軸向下掃。
// 根部固定，上瞼邊緣的連續暗線與毛根共用 13 號骨骼。
export const lashBend = `
  #ifdef USE_SKINNING
    if (skinIndex.x == 13. && skinIndex.y == 2. && tag == 0.) {
      float closure = dot(normalize(boneMatY[2].xyz),normalize(boneMatX[1].xyz));
      float sweep = smoothstep(.059,.42,closure) * uv.x;
      transformed.y -= sweep*(.54+.51*uv.y);
      transformed.z += sweep*(.56+.29*uv.y);
    }
  #endif
`;

export function characterMaterial(source, person) {
  const mat = source.clone();
  mat.userData.zPrepass = false;
  mat.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer);
    const attributes = {
      dyeMain: person.base, dyeHem: person.trim, dyeHair: person.hair,
      living: person.traits, expression: person.expression, articulation: person.articulation,
      diction: person.diction,
      gaze: person.gaze, beardTone: person.beardTone,
      eyeTone: person.iris, skinTone: person.skin,
      features: person.profile, habitus: person.body, dress: person.shape, drape: person.fold,
    };
    Object.entries(attributes).forEach(([name, value]) => {
      shader.uniforms[name] = { value };
    });
    shader.vertexShader = `
      uniform vec3 expression, dyeMain, dyeHem, dyeHair, skinTone, eyeTone;
      uniform vec4 features, habitus, dress, living, articulation, diction;
      uniform vec2 drape;
      ${shader.vertexShader.includes('attribute float surface;') ? '' : 'attribute float surface;'}
    ` + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + proportions + silhouette + lashBend);
  };
  mat.customProgramCacheKey = () => source.customProgramCacheKey() + '-person';
  profiles.set(mat, person);
  return mat;
}

const profiles = new WeakMap();
export const characterProfile = (material) => profiles.get(material);
