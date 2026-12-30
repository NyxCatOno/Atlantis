import { corbel, supportMatrix } from './lampBracket.js';
import windowLight from './windowLight.js';
import shoreLights from './shoreLights.js';
import * as THREE from 'three';
import { coalBed, fireField } from './brazier.js';
import { heatPatina, mounts } from './brazierMount.js';
import { illumination, windows } from './hearth.js';
import { cupDepths, templeShadows, votiveFixtures, votiveLamps } from './votiveLights.js';
import fireShadows from './fireShadows.js';

const sides = [-1, 1];

// 以現有銅盞、火盆和祭器的局部矩陣找出燃料表面。市場油燈與殿內燈芯各自保留原位置。
export function hearths(b) {
  const lamps = [];
  function add(x, y, z, size, strength, holder = 0) {
    lamps.push({ x, y, z, size, strength, holder });
  }
  for (const mesh of b.batches) {
    const { geometry, material, instanceMatrix, count } = mesh;
    const { points } = geometry.parameters || {};
    const market = material === b.mats.bronze && points?.length === 9
      && Math.abs(points[3].x - .149) < .0001 && Math.abs(points[3].y - .122) < .0001;
    const cup = geometry.type === 'CylinderGeometry' && material === b.mats.dark;
    const rail = geometry.type === 'CylinderGeometry' && material === b.mats.shadow;
    if (!market && !cup && !rail) continue;
    const m = instanceMatrix.array;
    for (let i = 0; i < count * 16; i += 16) {
      const x = m[i + 12];
      const y = m[i + 13];
      const z = m[i + 14];
      const r = Math.hypot(m[i], m[i + 2]);
      if (market) add(x, y + .176, z, .188, 2.84);
      if (rail && Math.abs(y - 13.82) < .005 && Math.abs(r - .41) < .005) {
        add(x, y + .012, z, .88, 8.7);
      }
      if (cup && Math.abs(m[i + 5] - .03) < .0001 && r > .42 && r < 1.08) {
        if (Math.abs(Math.abs(x) - 5.53) < .1 && y > 51) continue;
        add(x, y + .02, z, 1.97 * r, 17 * r);
      }
    }
  }
  for (const s of sides) {
    add(6.39 * s, 14.985, 247.57, 1.43, 21);
    for (const z of cupDepths) add(s * 5.53, 53.13, z, .4, 8.2);
    for (const [r, high, dir] of [[250, 20, 1], [350, 15, -1], [550, 13, 1],
      [750, 16, -1], [1050, 14, 1], [1350, 19, -1]]) {
      const z = r - dir * (r === 1350 ? 8.3 : 7.85);
      for (const q of sides) {
        add(s * 13.93 + 1.36 * q, 13.25 + high, z + 6.08 * dir, .79, 8.2, .84);
      }
    }
  }
  return lamps.concat(votiveLamps(), shoreLights());
}

const fields = `
  varying float phase;
  varying float scale;
  varying float distanceEye;
  varying float litWicks;
  varying vec2 q;
  varying vec3 eye;
  uniform float afterDark;
  uniform float flameTime;
`;
const vertex = fields + `
  void main(){
    vec3 base = instanceMatrix[3].xyz;
    scale = instanceMatrix[0].x;
    phase = dot(base.xz,vec2(73.14,19.77));
    // 內殿雙列銅盞各有七根實體燈芯，中央只保留光暈。
    litWicks = abs(abs(base.x)-5.53)<.01 && abs(base.y-53.13)<.01 ? 1. : 0.;
    eye = (cameraPosition-base)/scale;
    vec4 center = modelViewMatrix*vec4(base + vec3(0.,.56*scale,0.),1.);
    distanceEye = length(center.xyz);
    q = position.xy*3.82;
    center.xy += q*scale;
    gl_Position=projectionMatrix*center;
  }
`;

// 每盞燈以局部空間追蹤上升氣流，越接近鏡頭越能分辨不同燃燒位置。
// 按光學厚度由近向遠累積，避免火舌相疊使整片高光過曝。
const fragment = fields + `
  uniform highp sampler3D flowField;
  void main(){
    float seed = fract(phase*.19317);
    float light = smoothstep(seed*.29,.66+seed*.28,afterDark);
    light *= 1.-smoothstep(740.,1850.,distanceEye);
    if (light < .001) discard;
    float pulse = flameTime*9.42+phase;
    float speed = flameTime*(.95+seed*.29);
    float breeze = .083*sin(pulse)+.051*sin(pulse*1.724);
    float detail = 1.-smoothstep(12.,39.,distanceEye/scale);
    bool oil = scale < .5;
    mat3 view = mat3(viewMatrix);
    vec3 origin = transpose(view)*vec3(q,0.)+vec3(0.,.56,0.);
    vec3 ray = normalize(eye-origin);
    vec3 lightColor = vec3(0.);
    float clear = 1.;
    if(litWicks<.5 && dot(q,q)<1.24){
      int steps = 16+int(29.*detail);
      float span = 1.76/float(steps);
      vec3 p = origin + ray*(.88-.5*span);
      for(int i=0; i<steps; i++,p-=ray*span){
        float h = p.y;
        if(h<.0 || h>1.54)continue;
        vec2 center = p.xz-h*h*vec2(.093+breeze*.61,.037*cos(speed*6.+phase));
        if(dot(center,center)>.52) continue;
        vec3 coord = vec3(center.x, h*.51-speed*.61, center.y);
        vec4 wind = texture(flowField,coord*.153+seed)-.5;
        vec4 eddy = vec4(0.);
        if(detail>.001) eddy = detail*(texture(flowField,coord*.489+seed*1.81)-.5);
        vec2 bend = center-(wind.xy*.35+eddy.xy*.116)*(.42+.88*h);
        float heat;
        float density;
        if(oil){
          float edge = .106+.045*smoothstep(.0,.27,h)-.137*h-length(mix(center,bend,.14));
          density = smoothstep(-.032,.036,edge);
          heat = smoothstep(-.031,.085,edge);
        } else {
          // 燃料不同位置噴出的火舌在上方交會，風切先拉細末端、再撕開。
          float noise = wind.z*.246+eddy.w*.088;
          float curl = sin(6.1*h-speed*4.6+phase);
          vec2 spot = bend + .039*h*vec2(curl,wind.w);
          float tongue = .132-.122*h-length(spot-vec2(.043,-.028));
          vec2 split = vec2(.206-.071*h,.094);
          tongue = max(tongue,.102-h*(.139+.064*curl)-length(spot+split));
          tongue = max(tongue,.107-.137*h-length(spot+vec2(-.116,-.172)));
          tongue = max(tongue,.113-.127*h-length(spot+vec2(.073,.211)));
          tongue = max(tongue,.1-.159*h-length(spot+vec2(-.241,.072)));
          float edge = tongue+noise*(.61+.64*h)+wind.w*.054;
          float rind = 1.-smoothstep(.004,.047,abs(edge-.031));
          density = smoothstep(-.012,.015,edge)*(.28+1.26*rind);
          heat = smoothstep(.003,.088,edge+.08*wind.w+.044*eddy.w)*(.62+.38*rind);
        }
        float fuel = oil ? 1. : smoothstep(.045,.167,h);
        float taper = 1.-smoothstep(.81,1.46,h);
        float opacity = 1.-exp(-density*taper*fuel*span*(oil ? 15. : 8.4));
        vec3 yellow = vec3(6.9,2.16,.17);
        vec3 amber = vec3(1.19,.061,.003);
        vec3 color = mix(amber,yellow,heat*mix(.32,1.,taper));
        lightColor += clear*opacity*color;
        clear *= 1.-opacity;
      }
    }
    vec2 halo = q+(view*vec3(0.,.18,0.)).xy;
    float d2 = dot(halo,halo);
    float glow = (.174*exp(-7.*d2)+.182/(1.+9.*d2))*(1.-smoothstep(1.25,3.57,d2));
    lightColor += vec3(1.,.224,.041)*glow*(1.+breeze);
    if(!oil && detail>.001 && abs(q.x)<1.2){
      // 薄煙只截取少許背光，靠近火心的部分會散射暖色。
      float rise = max(0.,origin.y-.42);
      vec3 trail = vec3(origin.x-.24*rise,rise-speed*.86,origin.z);
      vec3 cloud = texture(flowField,trail*.148+seed).xyz-.5;
      vec2 offset = trail.xz+(.15+.27*rise)*cloud.xy;
      float width = .23+.18*rise;
      float vapor = exp(-dot(offset,offset)/(width*width))*(.54+cloud.z)
        *smoothstep(0.,.58,rise)*(1.-smoothstep(.76,1.85,rise))*detail;
      float haze = vapor*.072;
      lightColor = lightColor*(1.-haze) + haze*vec3(.29,.161,.084) / (.083+rise*rise);
      clear *= 1.-haze;
      // 火星以各自的出生時刻和浮力上升，拖尾方向跟著相機看見的速度改變。
      for(int i=0;i<12;i++){
        float id = float(i)+seed*11.;
        float age = fract(speed*(.51+fract(id*.731)*.64)+id*.443);
        float top = 1.14+fract(id*.283)*1.21;
        float swirl = id*9.61+4.4*age;
        vec3 mote = vec3(.243*sin(id*14.3+2.7*age)+.43*age*age, age*top-.43,.231*cos(swirl));
        vec3 velocity = vec3(.66*cos(id*14.3+2.7*age)+.86*age,top,-1.02*sin(swirl));
        vec2 delta = q-(view*mote).xy;
        vec2 axis = normalize((view*velocity).xy+vec2(.0001));
        float along = dot(delta,axis);
        vec2 across = delta-axis*along;
        float width = .0036+.0036*fract(id*.68)+distanceEye*.00027;
        float line = max(0.,abs(along)-.004);
        float spark = exp(-(dot(across,across)+line*line*.45)/(width*width));
        lightColor += vec3(5.3,1.47,.089)*spark*(1.-age)*detail;
      }
    }
    float haze = 1.+1.66*(1.-detail);
    gl_FragColor=vec4(lightColor*(light*haze*(1.+breeze)),(1.-clear)*light);
  }
`;

function holders(scene, lamps, bronze, gold) {
  const profile = [[0, 0], [.208, 0], [.23, .061], [.096, .129], [.084, .24], [.28, .378],
    [.325, .461], [.318, .488], [.293, .488], [.253, .419], [0, .416]];
  const vecs = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const stand = new THREE.LatheGeometry(vecs, 22);
  stand.userData.distant = new THREE.LatheGeometry(vecs, 10);
  stand.userData.detailDistance = 240;
  const batch = new THREE.InstancedMesh(stand, bronze, lamps.length);
  const [back, pins] = corbel();
  back.userData.detailDistance = 120;
  pins.userData.detailDistance = 90;
  const count = lamps.filter((lamp) => lamp.y > 50).length;
  const braces = new THREE.InstancedMesh(back, bronze, count);
  const trim = new THREE.InstancedMesh(pins, gold, count);
  let n = 0;
  const matrix = new THREE.Matrix4();
  lamps.forEach(({ x, y, z, holder }, i) => {
    matrix.makeScale(holder, holder, holder).setPosition(x, y, z);
    batch.setMatrixAt(i, matrix);
    if (y > 50) {
      supportMatrix(matrix, lamps[i]);
      braces.setMatrixAt(n, matrix);
      trim.setMatrixAt(n, matrix);
      n += 1;
    }
  });
  for (const mesh of [batch, braces, trim]) {
    mesh.name = '門樓與神殿銅盞';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
}

export default function nightFires(scene, b, renderer, cover) {
  const root = new THREE.Group();
  root.name = '夜間燈火';
  root.userData.dynamic = true;
  root.visible = false;
  scene.add(root);
  const uniforms = { asleep: { value: 0 }, afterDark: { value: 0 }, flameTime: { value: 0 } };
  if (cover) cover.lampPhase = uniforms.afterDark;
  const lamps = hearths(b);
  const rooms = windowLight();
  const light = illumination(scene, b, uniforms, lamps, rooms);
  const panes = windows(root, b, uniforms, rooms);
  scene.userData.cityGlow = { windows: panes, lamps, uniforms };
  votiveFixtures(scene, lamps, b.mats);
  const bronze = heatPatina(b.mats.bronze);
  holders(scene, lamps.filter((p) => p.holder), bronze, b.mats.gold);
  const material = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, flowField: { value: fireField() } },
    vertexShader: vertex, fragmentShader: fragment,
    transparent: true, depthWrite: false, premultipliedAlpha: true,
  });
  const fire = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, lamps.length);
  const matrix = new THREE.Matrix4();
  fire.name = '王城火焰';
  lamps.forEach((p, i) => {
    const { size } = p;
    p.y += p.holder * .449;
    matrix.makeScale(size, size, size).setPosition(p.x, p.y, p.z);
    fire.setMatrixAt(i, matrix);
  });
  const fixtures = new THREE.Group();
  fixtures.name = '火盆近景';
  fixtures.userData.dynamic = true;
  scene.add(fixtures);
  const refreshCoals = coalBed(fixtures, lamps, material.uniforms);
  const refreshMounts = mounts(fixtures, lamps, bronze);
  root.add(fire);
  if (renderer) {
    const shadows = fireShadows(renderer, scene, b.batches, lamps, matchMedia('(pointer: coarse)').matches);
    Object.assign(uniforms, shadows.uniforms);
    const temple = templeShadows();
    Object.assign(cover, shadows.uniforms, { templeSlots: { value: temple.slots } });
    scene.userData.releaseFireShadows = shadows.release;
    scene.userData.fireShadows = (camera, cycle) => {
      shadows.update(camera, cycle, uniforms.flameTime.value);
      if (shadows.uniforms.activeFires.value) {
        temple.update(shadows.uniforms.flameSources.value);
        scene.userData.indexFireShadows(shadows.uniforms.flameSources.value);
      }
    };
  }
  return (camera, seconds, cycle) => {
    const level = cycle?.lamplight ?? cycle?.night ?? 0;
    const hour = cycle?.hour ?? 12;
    uniforms.asleep.value = THREE.MathUtils.smoothstep(Math.abs(hour - 12), 8.3, 11.7);
    uniforms.afterDark.value = level;
    uniforms.flameTime.value = seconds;
    root.visible = level > .001;
    refreshCoals(camera.position);
    refreshMounts(camera.position);
    light(lamps, camera.position, seconds, level);
  };
}
