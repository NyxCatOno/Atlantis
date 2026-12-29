import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import blockLibrary from './chamfer.js';

const tau = Math.PI * 2;
const sides = [-1, 1];
const { sin, cos } = Math;
const smooth = THREE.MathUtils.smoothstep;
function close(geometry, distance) {
  geometry.userData.detailDistance = distance;
  return geometry;
}

// 各段繩索都用實際弧長，扣結和袋口不會因線段長短改變纖維粗細。
function cord(points, radius, detail, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed);
  const mesh = new THREE.TubeGeometry(curve, detail, radius, 8, closed);
  const { uv } = mesh.attributes;
  const length = curve.getLength();
  for (let i = 0; i < uv.count; i += 1) uv.setX(i, length * uv.getX(i));
  return mesh;
}

function neck() {
  const loops = [];
  const ends = [];
  for (const s of sides) {
    ends.push(cord([[.073,.536,.111], [.087,.526,.118+.003*s],
      [.097+.004*s,.516+.006*s,.132]], .0031, 4));
    ends.push(cord([[.137,.513,.064], [.152,.505,.073+.004*s],
      [.158+.006*s,.492,.082]], .0031, 4));
  }
  for (let i = 0; i <= 102; i += 1) {
    const t = i / 32;
    const a = tau * t;
    loops.push([.055 * sin(a) + .006, .599 + .014 * t, .051 * cos(a) - .007]);
  }
  return close(mergeGeometries([
    ...ends,
    cord(loops, .0075, 116),
    cord([[0,.607,.043], [.024,.607,.059], [.057,.627,.038], [.051,.646,.036],
      [.037,.64,.051], [.03,.597,.069], [.038,.568,.094], [.08,.531,.114]], .007, 24),
    cord([[.055,.64,.012], [.083,.64,.034], [.077,.605,.028], [.087,.563,.048],
      [.136,.513,.063], [.141,.51,.07]], .007, 19),
  ]), 37);
}

// 袋底被穀物壓寬，兩邊的接縫拉緊，皺褶集中在束口，留出內側反折。
function sacking(rings) {
  const profile = [[0,0], [.153,0], [.197,.012], [.231,.045], [.24,.083],
    [.233,.119], [.242,.153], [.246,.212], [.238,.278], [.232,.341],
    [.209,.409], [.196,.445], [.18,.478], [.156,.506], [.124,.531],
    [.095,.557], [.061,.588], [.049,.604], [.047,.629], [.061,.651],
    [.079,.675], [.093,.701], [.103,.723], [.097,.726], [.067,.68], [.05,.646], [0,.636]];
  const path = profile.map(([r,h]) => new THREE.Vector2(r,h));
  if (rings > 14) {
    const belly = new THREE.SplineCurve(path.splice(2)).getPoints(48);
    path.push(...belly);
  }
  const shape = new THREE.LatheGeometry(path, rings);
  const { position, uv } = shape.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const a = uv.getX(i) * tau;
    const h = position.getY(i);
    const shift = smooth(h, .034, .27);
    const necking = smooth(h, .33, .566);
    const collar = smooth(h, .649, .726);
    const fullness = .052 * cos(a * 4 + .41) + .028 * sin(3*a - 4.2*h);
    const wrinkle = sin(8*a + 3.78*h + sin(a*4.)) + .58*cos(17*a - h*6.41);
    const folds = sin(a*5 + 9.77*h)*.024 + sin(4*a - h*33.72)*.019;
    const ridge = (1 - smooth(Math.abs(cos(a)), .0, .1)) * .034;
    const swell = 1 + (fullness + folds + ridge)*(1-necking)
      + (.016 + necking*.094 + collar*.049) * wrinkle;
    const crease = .012 * cos(3*a + h * 14.2) + .005 * sin(7*a-10.*h);
    const x = position.getX(i)*swell + shift*(.006+.026*(1-necking));
    const z = position.getZ(i)*swell*(.85+.15*necking) - .007*shift;
    position.setXYZ(i, x + .024*collar, h + shift*crease*(1-necking+.85*collar), z);
    uv.setY(i, h+.19*crease*shift);
  }
  shape.computeVertexNormals();
  return shape;
}

function flax(b) {
  if (b.mats.bale) return b.mats.bale;
  const source = b.mats.cloth;
  const base = source.onBeforeCompile;
  const mat = source.clone();
  mat.name = '碼頭粗麻布';
  mat.color.setHex(0xcda879);
  mat.customProgramCacheKey = () => 'dock-sacking';
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(source, shader, renderer);
    const vary = 'varying vec2 bagUv;\n';
    shader.vertexShader = vary + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbagUv=uv;');
    shader.fragmentShader = vary + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float heightOnSack=bagUv.y;
      vec2 weaveUV=bagUv*vec2(472.,334.);
      weaveUV+=vec2(.27*sin(36.*bagUv.y+vSalt.x),.29*sin(69.115*bagUv.x))+pores*.23;
      vec2 fadeYarn=1.-smoothstep(vec2(.094),vec2(.55),fwidth(weaveUV));
      vec2 yarn=cos(6.283185*weaveUV)*fadeYarn;
      float yarnTop=.5+.49*sin(3.14159*(weaveUV.x+weaveUV.y))*fadeYarn.x*fadeYarn.y;
      float flaxFibre=mix(yarn.x,yarn.y,yarnTop);
      float junction=fract(bagUv.x*2.)-.5;
      float seamMask=abs(junction);
      float seamAA=min(.04,fwidth(seamMask));
      float stripe=abs(seamMask-.075);
      float brand=(1.-smoothstep(.011,.014+seamAA,stripe))
        + (1.-smoothstep(.0018,.0049+seamAA,abs(stripe-.021)));
      // 折邊兩道壓線，短斜針跨過接縫，退遠後不再畫出單一針腳。
      float thread=1.-smoothstep(.002,.006+seamAA,seamMask);
      float running=heightOnSack*81.+.24*sin(35.*heightOnSack)+pores*.13;
      float twist=abs(fract(running-junction*22.)-.5);
      float fineStitch=1.-smoothstep(.13,.68,fwidth(running));
      float knot=(1.-smoothstep(.062,.14,twist))*fineStitch*
        (1.-smoothstep(.009,.014+seamAA,seamMask));
      float fold=1.-smoothstep(.001,.004+seamAA,abs(seamMask-.011));
      float hem=(1.-smoothstep(.001,.005,abs(heightOnSack-.711)));
      float pressed=1.-smoothstep(.014,.046,abs(heightOnSack-.621));
      float stain=smoothstep(.026,.23,heightOnSack+.09*pores);
      diffuseColor.rgb*=mix(vec3(.41,.294,.21),vec3(1.),stain);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.59,.196,.087),
        clamp(brand*(.68-.47*pores),0.,1.));
      diffuseColor.rgb*=1.+.26*flaxFibre+.19*pores-.52*thread-.22*fold-.27*hem-.52*pressed;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.281,.132,.069),knot*.74);
      finishHeight+=.00047*flaxFibre+.00135*knot-.0011*thread-.00053*fold-.00067*hem;
      finishRoughness+=.11-.036*flaxFibre;
    `);
  };
  // 跟現有建材一起掛接火盆照明。
  b.mats.bale = mat;
  return mat;
}

const sack = close(sacking(64), 106);
sack.userData.distant = sacking(14);
const binding = neck();
const plank = close(blockLibrary()(.212,.178,.52,.004), 121);
const rivet = close(new THREE.SphereGeometry(1, 8, 5), 31);
// 麻繩繞過枕木之間的空隙，箱蓋上方收結。
const lash = close(mergeGeometries([
  cord([[.248,.041,0], [.266,.052,0], [.267,.075,0], [.267,.256,.002],
    [.267,.463,.001], [.266,.485,0], [.25,.497,0], [.205,.497,0], [0,.497,0],
    [-.205,.497,0], [-.25,.497,0], [-.266,.485,0], [-.267,.46,0],
    [-.267,.267,-.004], [-.267,.075,0], [-.266,.052,0], [-.248,.041,0],
    [-.202,.041,0], [0,.041,0], [.202,.041,0]], .0094, 88, true),
  cord([[-.158,.498,0], [-.183,.501,.017], [-.19,.513,0], [-.184,.5,-.017],
    [-.167,.499,-.009], [-.179,.513,.011], [-.199,.503,.02], [-.234,.496,.033]], .0089, 19),
  new THREE.SphereGeometry(.00895, 9, 6).translate(-.234,.496,.033),
  cord([[-.104,.39,.182],[-.104,.383,.209],[-.096,.363,.224],[-.054,.321,.231],
    [.013,.307,.233],[.077,.338,.225],[.102,.376,.214],[.104,.391,.184]],.012,23),
  ...sides.map((side) => new THREE.TorusGeometry(.012,.004,5,11)
    .rotateX(.47).translate(side*.104,.384,.207)),
]), 43);

// 木箱靠兩根枕木落地，短邊的端板嵌在縱板內，橫箍用圓頭釘壓住。
function casework(b, tied) {
  function piece(material, x,y,z,w,h,d) {
    b.add(material, plank, x,y,z, 0,0,0, w,h,d);
  }
  for (const s of sides) {
    piece('dockwood', 0,.025,s*.258,.524,.05,.054);
    for (let i = 0; i < 4; i += 1) {
      const y = .129+.099*i;
      piece('wood', s*.245,y,0,.027,.095,.732);
      piece('dockwood', 0,y,s*.351,.465,.095,.031);
    }
    for (const end of sides) {
      piece('dockwood', .272*s,.274,.301*end,.028,.454,.062);
      for (const y of [.111,.215,.413,.476]) {
        b.add('bronze', rivet, s*.287,y,.301*end,0,0,0,.005,.009,.009);
      }
    }
    piece('wood', .213*s,.269,0,.027,.39,.66);
    piece('dockwood', 0,.394,s*.383,.311,.045,.04);
    for (const x of [-.135,.135]) {
      b.add('bronze',rivet,x,.394,.404*s,0,0,0,.008,.008,.004);
    }
    if (tied) b.add('hemp', lash, 0,0,.199*s,s > 0 ? 0 : Math.PI);
  }
  piece('wood', 0,.064,0,.52,.029,.732);
  for (let i = 0; i < 5; i += 1) {
    piece('dockwood', (i-2)*.104,.474,0,.1,.028,.724);
  }
}

export default function pontoonGoods(b, seed) {
  const material = flax(b);
  const offset = sin(seed)*.092;
  b.group(1.12+offset,.73,2.56+offset,-.113+offset, () => casework(b, seed % 3 !== 0));
  for (const [x,z,w,h,turn] of [
    [-1.166,6.22,1.13,1.07,.83],[-1.148,6.867,.954,.864,2.47],
  ]) {
    const yaw = turn + offset*4.03;
    b.add(material,sack,x+offset,.73,z,yaw,0,0,w,h,w);
    b.add('hemp',binding,x+offset,.73,z,yaw,0,0,w,h,w);
  }
}
