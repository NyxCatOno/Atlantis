import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const turn = Math.PI * 2;
const point = ([r,h]) => new THREE.Vector2(r,h);
const turned = (profile, n = 80) => new THREE.LatheGeometry(profile.map(point), n);

function batch(shapes, range) {
  const joined = mergeGeometries(shapes);
  if (range) joined.userData.detailDistance = range;
  return joined;
}

// 鼓形石座按角度分塊。上下層錯縫，厚度由斷面決定，底下深色石芯在窄縫中露出。
function drum() {
  const lower = [[1.64,-.126],[1.842,-.126],[1.843,.026],[1.834,.047],[1.8,.06],
    [1.794,.086],[1.781,.104],[1.731,.143],[1.707,.182],[1.694,.195],[1.58,.195]];
  const upper = [[1.58,.203],[1.684,.203],[1.693,.22],[1.618,.61],[1.618,.635],
    [1.64,.658],[1.672,.664],[1.681,.681],[1.681,.71],[1.67,.719],[1.677,.729],
    [1.696,.753],[1.695,.819],[1.678,.833],[1.585,.833]];
  const pieces = [];
  for (let j = 0; j < 14; j += 1) {
    for (const [row, profile] of [lower,upper].entries()) {
      const start = (j + .5 * row) * turn / 14;
      const offset = .0028 * Math.sin(j*32.81+row);
      const stone = new THREE.LatheGeometry(profile.map(([r,h]) => point([r+offset,h])),
        8,start,turn/14-.0038);
      const { position, normal } = stone.attributes;
      for (let n = 0; n < position.count; n += 1) {
        const col = Math.floor(n / profile.length);
        if (col > 0 && col < 8) continue;
        const wear = .0052 + .003*Math.cos(n+19*j);
        const p = new THREE.Vector3().fromBufferAttribute(position,n);
        const N = new THREE.Vector3().fromBufferAttribute(normal,n);
        const face = new THREE.Vector3(p.z,0,-p.x).normalize().multiplyScalar(col ? 1 : -1);
        p.addScaledVector(N,-wear);
        N.addScaledVector(face,.32).normalize();
        position.setXYZ(n,p.x,p.y,p.z);
        normal.setXYZ(n,N.x,N.y,N.z);
      }
      pieces.push(stone);
    }
  }
  return batch(pieces, 96);
}

// 淺花瓣鎚揲在碗底，槽脊和水口同軸，沿碗身向金邊逐漸收束。
function fluted() {
  const outline = [[.462,1.817],[.52,1.824],[.543,1.846],[.574,1.893],
    [.603,1.941],[.643,1.975],[.675,1.996],[.752,2.015],[.924,2.068],[1.092,2.168],
    [1.22,2.271],[1.29,2.362],[1.319,2.415],[1.35,2.441],[1.352,2.46],
    [1.31,2.512],[1.207,2.537],[1.177,2.545],[1.147,2.502],[0,2.464]];
  const body = turned(outline, 192);
  const { position } = body.attributes;
  for (let j = 0; j < position.count; j += 1) {
    const row = j % outline.length;
    if (row < 7 || row > 12) continue;
    const phase = Math.floor(j/outline.length) * turn/192;
    const depth = .051*Math.sin((row-6)*Math.PI/7)*(.5+.5*Math.cos(phase*24));
    const r = outline[row][0]+depth*.76;
    position.setXYZ(j,r*Math.sin(phase),outline[row][1]-depth*.69,r*Math.cos(phase));
  }
  body.computeVertexNormals();
  return body;
}

function nozzle() {
  // 水口的內緣與外緣都建模，出水面藏在管口內側。
  const throat = [[.136,1.226],[.147,1.37],[.142,1.394],[.12,1.414],[.098,1.421],
    [.087,1.463],[.099,1.478],[.102,1.497],[.094,1.51],[.079,1.516],[.071,1.504],
    [.069,1.48],[.071,1.289]];
  const bronze = turned(throat,28).rotateZ(-Math.PI/2).translate(0,2.516,0);
  const rim = new THREE.TorusGeometry(.148,.016,6,40).rotateY(Math.PI/2).translate(1.382,2.516,0);
  const bezel = new THREE.TorusGeometry(.091,.009,6,32).rotateY(Math.PI/2).translate(1.491,2.516,0);
  const gold = [rim,bezel];
  const boss = new THREE.SphereGeometry(1,7,5).scale(.026,.018,.018);
  for (let i = 0; i < 12; i += 1) {
    const a = i*turn/12;
    gold.push(boss.clone().translate(1.395,2.516+.125*Math.cos(a),.125*Math.sin(a)));
  }
  return [bronze,batch(gold,65)];
}

// 潑水使下層石座變深，滴落的水漬在上緣留下不連續的礦物白斑。
function soaked(marble) {
  const stone = marble.clone();
  const key = marble.customProgramCacheKey();
  stone.customProgramCacheKey = () => key+'/basin';
  stone.onBeforeCompile = (shader, renderer) => {
    marble.onBeforeCompile(shader,renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `
      float film = vStone.y-21.65+.11*(salt-.36)+.08*(speck-.19);
      float damp = 1.-smoothstep(.08,.33,film-.21*flow);
      float lime = (1.-smoothstep(.011,.04,abs(film-.086)))*smoothstep(.24,.68,salt);
      diffuseColor.rgb *= mix(vec3(1.),vec3(.39,.48,.49),damp);
      diffuseColor.rgb += vec3(.21,.183,.135)*lime;
      roughnessFactor = clamp(roughnessFactor-.19*damp+.19*lime,.143,.87);
      #include <lights_physical_fragment>
    `);
  };
  return stone;
}

export default function basin(marble) {
  const wet = soaked(marble);
  const plinth = drum();
  const [nozzleBronze,nozzleGold] = nozzle();
  const bowl = fluted();
  const brass = batch([
    bowl, turned([[.52,.838],[.757,.844],[.778,.863],[.745,.908],[.703,.937],[.697,.994],
      [.663,1.03],[.642,1.083],[.582,1.193],[.556,1.309],[.545,1.42],[.538,1.712],
      [.563,1.778],[.6,1.831],[.579,1.859],[.51,1.86]]),
    turned([[1.19,2.534],[1.283,2.549],[1.326,2.562],[1.341,2.55],[1.312,2.523]]),
  ]);
  const copper = batch([
    turned([[0,.786],[1.636,.786],[1.64,.849],[1.606,.876],[1.54,.88],[1.52,.863],
      [1.408,.861],[1.401,.868],[.974,.868],[.934,.895],[.902,.909],[.716,.912],[0,.9]]),
    turned([[.602,1.129],[.652,1.17],[.658,1.213],[.604,1.236],[.575,1.267],
      [.56,1.341],[.56,1.761],[.618,1.777],[.637,1.798],[.596,1.844],[.557,1.848]]),
    turned([[.54,1.864],[.618,1.896],[.662,1.938],[.66,1.957],[.628,1.981],[.601,1.991]]),
    turned([[1.302,2.383],[1.33,2.414],[1.36,2.427],[1.371,2.455],[1.357,2.466],
      [1.375,2.486],[1.387,2.51],[1.376,2.545],[1.345,2.557],[1.311,2.552]]),
  ]);
  const ring = (r,t,y) => new THREE.TorusGeometry(r,t,7,80).rotateX(Math.PI/2).translate(0,y,0);
  const inlay = batch([ring(1.43,.018,.87),ring(.93,.022,.904),ring(.603,.022,1.247),
    ring(.588,.019,1.771),ring(.655,.014,1.943),ring(1.354,.015,2.443),ring(1.197,.022,2.551)]);
  const box = new THREE.TorusGeometry(.1,.019,8,28).scale(1,1.49,1)
    .rotateY(Math.PI/2).translate(.597,1.515,0);
  const gems = new THREE.SphereGeometry(1,24,14).scale(.079,.145,.095).translate(.554,1.515,0);
  return (b, x, z) => {
    b.cyl('marble',x,21.91,z,1.575,1.733,1.138,64);
    b.add(wet,plinth,x,21.65,z);
    b.add('bronze',copper,x,21.65,z);
    b.add('gold',brass,x,21.65,z);
    b.add('gold',inlay,x,21.65,z);
    b.cyl('pool',x,24.19,z,1.192,1.192,.055,64);
    for (let j = 0; j < 8; j += 1) {
      const angle = j*turn/8;
      b.add('bronze',nozzleBronze,x,21.65,z,angle);
      b.add('gold',nozzleGold,x,21.65,z,angle);
      b.add('gold',box,x,21.65,z,angle);
      b.add('teal',gems,x,21.65,z,angle);
    }
  };
}
