import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { PI, cos, sin } = Math;
const tau = PI * 2;
const lathe = (profile, n) => new THREE.LatheGeometry(
  profile.map(([r,h]) => new THREE.Vector2(r,h)), n,
);

// 圓木沿整圈展開，端面單獨取樣。頂緣削去一角，乾縮與斧痕略微打破圓周。
function trunk(n) {
  const shaft = lathe([[0,-1.67],[.24,-1.67],[.24,.83],[.239,1.08],[.24,1.18],
    [.24,1.6],[.239,1.8],[.238,1.86],[.235,1.874],[.22,1.887]], n);
  const top = lathe([[.22,1.887],[.216,1.889],[0,1.889]],n);
  const shape = mergeGeometries([shaft,top]);
  const { position, uv } = shape.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const a = tau*uv.getX(i);
    const h = position.getY(i);
    const tip = THREE.MathUtils.smoothstep(h,1.83,1.89);
    const flake = Math.max(0,cos(4*a+.61))**12;
    const scale = 1+.006*sin(8*a+.33*h)+.003*cos(13*a) - tip*.021*flake;
    const y = h + tip*(.003*cos(3*a) - .006*flake)*Math.min(1,Math.hypot(position.getX(i),position.getZ(i))*6);
    position.setXYZ(i, position.getX(i)*scale, y, position.getZ(i)*scale);
    uv.setXY(i, 1.73*uv.getX(i),i < shaft.attributes.position.count ? y : -3);
  }
  shape.computeVertexNormals();
  return shape;
}

// 接縫處加一道重疊的短箍和兩枚扁頭鉚釘。兩道箍和釘頭合併成一個實例。
function straps(n, detail) {
  const parts = [];
  for (const [h,w] of [[1.13,.045],[1.68,.105]]) {
    const profile = [
      [.233,h-w],[.25,h-w],[.257,h-w+.004],[.259,h-w+.01],
      [.257,h+w-.009],[.255,h+w-.003],[.249,h+w],[.233,h+w],
    ];
    parts.push(lathe(profile,n));
    if (!detail) continue;
    const seam = .68;
    const overlap = new THREE.LatheGeometry(profile.map(([r,y]) => new THREE.Vector2(r+.005,y)),
      4,seam-.123,.246);
    parts.push(overlap);
    for (let i = 0; i < 8; i += 1) {
      const angle = i*tau/8 + seam;
      const cap = lathe([[.023,0],[.026,.006],[.026,.009],[.02,.014],[.014,.017],[0,.018]],10);
      const radius = i ? .253 : .258;
      cap.scale(.93,.93,.93).rotateX(PI/2).rotateY(angle)
        .translate(radius*sin(angle),h,radius*cos(angle));
      parts.push(cap);
    }
  }
  return mergeGeometries(parts);
}

const pile = trunk(44);
pile.userData.distant = trunk(16);
const bands = straps(40,true);
bands.userData.distant = straps(16,false);

function wood(mats) {
  if (!mats?.dockwood) return 'pileOak';
  if (mats.pileOak) return mats.pileOak;
  const timber = mats.dockwood;
  const oak = timber.clone();
  const compile = timber.onBeforeCompile;
  oak.name = '繫纜樁端木';
  oak.customProgramCacheKey = () => 'pontoon-pile';
  oak.onBeforeCompile = (shader, renderer) => {
    compile.call(timber,shader,renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
      vStock=vec4(uv.xy,1.,0.);
      if (uv.y< -2.) vStock=vec4(position.xz,1.,1.);
      #include <project_vertex>
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float throat=min(abs(vStone.y-1.68)-.105,abs(vStone.y-1.13)-.045);
      float shadow=1.-smoothstep(.0,.041,throat);
      diffuseColor.rgb*=1.-shadow*.39;
      if (vStock.w>.98) {
        vec2 cut=vStock.xy + (vSalt.xy-.5)*.083;
        float phi=atan(cut.y,cut.x);
        float radius=length(cut)+.0021*sin(5.*phi)+.0017*sin(9.*phi);
        float aa=clamp(fwidth(radius),.00012,.006);
        float growth=radius*105.+.35*sin(92.*radius+phi)+.18*pores;
        float narrow=1.-smoothstep(.002,.006,aa);
        float ring=(1.-smoothstep(.014,.204,abs(fract(growth)-.5)))*narrow;
        float split=abs(sin(2.*phi+.42*sin(3.*phi)+1.8*vSalt.x+.025*pores))*radius;
        float crack=(1.-smoothstep(.00093,.0037+aa*1.2,split))*
          smoothstep(.074,.23,radius+.065*sin(5.*phi));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.176,.081),.71);
        diffuseColor.rgb*=(1.+.22*pores-.21*ring-.74*crack);
        finishHeight=.00027*pores-.00044*ring-.0026*crack;
        finishRoughness+=.16*crack;
      } else {
        float runoff=sin(29.056*vStock.x+vSalt.z+pores*.34);
        float oxide=smoothstep(.72,.98,runoff)*(1.-smoothstep(.05,.27,throat));
        diffuseColor.rgb*=vec3(.89,.91,.94)-vec3(.24,.081,.053)*oxide;
      }
    `);
  };
  mats.pileOak = oak;
  return oak;
}

export default function pontoonPile(b,x,z,sign,seed) {
  const yaw = sign*PI*.5+.23*sin(seed+z);
  // 展開線朝向浮台內側，銅箍搭接朝外。
  b.add(wood(b.mats),pile,x,0,z,yaw+PI);
  b.add('bronze',bands,x,0,z,yaw);
}
