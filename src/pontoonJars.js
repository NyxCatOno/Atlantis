import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { PI, cos, sin } = Math;
const tau = 2*PI;

// 陶輪和提耳在繞滿一圈後保留兩組 UV。兩側法線需相同，否則會多出一道黑線。
function closeNormals(shape, count, step, end) {
  shape.computeVertexNormals();
  const { normal } = shape.attributes;
  const first = new THREE.Vector3();
  const last = new THREE.Vector3();
  for (let i = 0; i < count; i += 1) {
    const start = i*step;
    first.fromBufferAttribute(normal,start);
    last.fromBufferAttribute(normal,start+end);
    first.add(last).normalize();
    normal.setXYZ(start,first.x,first.y,first.z);
    normal.setXYZ(start+end,first.x,first.y,first.z);
  }
}

// 提耳由身體上方拽出，兩端按扁成黏合的泥片，拇指在外側壓出長槽。
function grip(mouth, belly) {
  const edge = Math.min(.456,belly-.034);
  const path = new THREE.CatmullRomCurve3([
    [mouth-.009,1.209,0],[mouth+.049,1.232,0],[.367,1.233,.003],
    [edge-.021,1.202,.002],[edge,1.131,-.006],[edge-.005,1.042,-.004],
    [.401,.962,.003],[.379,.934,.002],
  ].map((p) => new THREE.Vector3(...p)));
  const ear = new THREE.TubeGeometry(path,27,.031,14);
  const { position, normal, uv } = ear.attributes;
  for (let i = 0; i < uv.count; i += 1) {
    const t = uv.getX(i);
    const width = normal.getZ(i);
    const z = position.getZ(i);
    const pad = (2*t-1)**6;
    const channel = .0052*Math.exp(-width*width*12);
    const depth = .013*pad - .0016 - channel;
    position.setXYZ(i,position.getX(i)+normal.getX(i)*depth,
      position.getY(i)+normal.getY(i)*depth,z+width*(.009+.017*pad));
    uv.setY(i,2+uv.getY(i));
  }
  closeNormals(ear,28,15,14);
  return ear;
}

// 兩圈泥條和器腹共用剖面，避免陶輪起伏讓另加的圓環局部懸空。
// 與街市甕一樣，合併提耳後仍保留三個原始碰撞半徑。
export function pithos(length, belly, foot, mouth) {
  const outside = [
    [0,0],[foot*.86,0],[foot,.012],[foot,.037],[foot*.94,.052],
    [foot,.08],[.322,.18],[.374,.29],[.429,.44],[.46,.56],
    [belly*.982,.68],[belly-.008,.724],[belly-.002,.73],[belly,.738],
    [belly-.002,.744],[belly-.008,.751],[belly-.007,.762],
    [belly-.001,.767],[belly,.775],[belly-.002,.781],[belly-.008,.786],
    [belly*.985,.84],[belly*.949,.90],[.399,.982],[.347,1.033],
    [Math.max(.267,mouth+.019),1.087],[mouth,1.14],[mouth*.97,1.18],[mouth,1.243],
    [mouth+.021,1.253],[mouth+.03,1.27],[mouth+.026,1.299],
    [mouth+.012,1.308],[mouth-.028,1.311],
  ];
  const inside = [
    [mouth-.038,1.3],[mouth-.042,1.277],[mouth-.042,1.134],[.237,1.063],
    [.334,.984],[belly-.058,.839],[belly-.045,.731],[.399,.502],[.31,.294],
    [foot*.81,.114],[0,.11],
  ];
  function shell(points, inner, n) {
    const shape = new THREE.LatheGeometry(points.map(([r,h]) => new THREE.Vector2(r,h)),n);
    const { position, uv } = shape.attributes;
    for (let i = 0; i < position.count; i += 1) {
      const a = tau*uv.getX(i);
      const [r,h] = points[i%points.length];
      const drift = .005*sin(5*a+3*h)+.003*sin(8*a-9*h)+.0021*sin(2*a+3*h);
      const radius = r*(1+drift);
      const level = h*(1+.0029*cos(3*a-1.5*h))+.0014*h*sin(7*a+3.2*h);
      position.setXYZ(i,radius*sin(a),level,radius*cos(a));
      uv.setY(i,Number(i%points.length >= inner));
    }
    closeNormals(shape,points.length,1,n*points.length);
    return shape;
  }
  const high = shell([...outside,...inside],outside.length,56);
  const handle = grip(mouth,belly);
  const merged = mergeGeometries([high,handle,handle.clone().rotateY(PI)]);
  high.setIndex(merged.index);
  Object.entries(merged.attributes).forEach(([key, value]) => high.setAttribute(key,value));
  const low = [1,5,8,10,13,21,23,26,28,30,33].map((j) => outside[j]);
  high.userData.distant = shell([...low,inside[1],inside[6],inside[10]],low.length,16);
  return { high, length };
}

// 使用既有工坊的礦粒和泥漿，不另載圖集。縮放器腹和頸口時，
// 以陶輪高度決定飾帶，內壁、提耳與器足各保留自己的磨耗。
const clay = `
  {
    float handle=step(1.5,vStock.w);
    float inner=(1.-handle)*smoothstep(.09,.91,vStock.w);
    float angle=6.283185*vStock.x;
    float pale=step(.145,diffuse.g);
    vec2 turn=vec2(vStock.x*3.,vStock.y);
    vec2 strip=mix(turn,vec2(vStock.x*.76,(vStock.w-2.)*.24),handle);
    vec2 offset=strip+vSalt.xy;
    vec3 firing=texture2D(displacement,offset).rgb;
    vec3 sand=texture2D(displacement,offset*4.).rgb;
    float fine=1.-smoothstep(.00097,.005,fwidth(vStock.y));
    float grit=smoothstep(.61,.83,sand.b)*fine;
    float pits=1.-smoothstep(.09,.21,sand.g);
    float claySlip=.64*(firing.r-.5)+.31*(firing.b-.5)+.21*(sand.r-.5);
    float hand=.0044*sin(angle*3.+vSalt.y*6.)+.0029*sin(7.*angle+vStock.y*4.)
      + .0013*sin(angle*15.+2.*firing.b)+.0036*(sand.b-.5);
    float h=vStock.y+hand;
    float turned=h*.17+vStock.y*.83+.0011*(firing.g-.5);
    float rib=(sin(413.*turned+sin(113.*turned)+2.*firing.b)*.51
      +sin(734.*turned+3.4*firing.r+2.06*sin(43.*turned))*.49)*fine*(1.-handle);
    float base=smoothstep(.013,.216,h+.033*claySlip);
    float lip=smoothstep(1.249,1.279,h);
    float rim=abs(h-1.219);
    float band=abs(h-.899);
    float aa=min(.009,.47*fwidth(h));
    float top=1.-smoothstep(.054,.061+aa,band);
    // 肩上留陶衣，隨同批窯溫改變飽和度。波紋有筆鋒，並隨手勢離開中心線。
    float phase=angle*mix(16.,12.,pale)+vSalt.x*6.+.24*sin(5.*angle);
    float chevron=step(vSalt.y,.326);
    float leaf=(1.-chevron)*step(vSalt.y,.541);
    float stroke=.032*sin(phase)+.005*sin(phase*2.-1.);
    float turnBack=.036*(4.*abs(fract(phase/6.283185)-.5)-1.);
    float wave=h-.899-mix(stroke,turnBack,chevron);
    float flow=.0041+.0026*(.5+.5*cos(phase+.52))+.0013*(firing.g-.5);
    float waveInk=1.-smoothstep(flow,flow+.0025+aa,abs(wave));
    float dab=length(vec2(sin(phase*.5-.76)*.044,h-.879));
    float dotInk=(1.-chevron)*(1.-smoothstep(.006,.009+aa,dab));
    float branch=phase*.5+.13*sin(phase)+11.*(h-.899);
    float span=length(vec2(sin(branch)*.016,h-.899));
    float tip=1.-smoothstep(.006,.01+aa,abs(span-.021));
    float brush=mix(max(waveInk,dotInk),tip,leaf);
    float border=min(abs(band-.068)-.005,abs(band-.083)-.002);
    float paintLine=min(min(border,abs(h-.612)-.009),min(rim-.008,abs(h-.092)-.015));
    float ring=1.-smoothstep(.0,.003+aa,paintLine);
    float ridge=min(abs(h-.737),abs(h-.774));
    float raised=1.-smoothstep(.004,.012+aa,ridge);
    float motif=max(brush,max(raised,ring));
    float outside=(1.-inner)*(1.-handle);
    float wear=smoothstep(.46,.78,sand.b+.16*firing.g+.17*pores);
    float pigment=outside*nearCraft*(.96-.51*wear);
    float ink=motif*pigment;
    float cream=top*pigment;
    vec3 slip=vec3(.619,.419,.219)*(.79+.31*firing.b);
    vec3 oxide=mix(vec3(.047,.017,.01),vec3(.135,.04,.014),pale);
    vec3 earth=diffuseColor.rgb*vec3(.888,.921,.922);
    earth*=mix(vec3(.77,.88,.94),vec3(1.09,1.05,.97),vSalt.y);
    earth=mix(earth,slip,cream);
    earth=mix(earth,oxide,ink);
    earth*=1.+claySlip*.61+.053*rib+.27*grit-.28*pits;
    earth*=mix(vec3(.82,.73,.67),vec3(1.19,1.214,1.16),firing.r);
    float hollow=1.-smoothstep(1.,1.32,vStock.y);
    float nearFoot=(1.-base)*(.87+.31*pores);
    float polished=max(max(cream*.42,ink),lip*.75)*(1.-wear);
    float contact=1.-smoothstep(.0,.19,min(vStock.x,1.-vStock.x));
    diffuseColor.rgb=earth*(1.-.58*nearFoot)*(1.-inner*(.19+.66*hollow))
      *(1.-handle*(.064+.32*contact));
    finishHeight=(.000098*rib+.00042*grit-.00036*pits+.00023*ink
      +.00037*claySlip)*fine;
    finishRoughness=.16-.287*polished+.068*claySlip+.056*grit;
  }
`;

export function jarGlaze(mats, name) {
  if (!mats?.[name]) return name;
  const id = 'quayside-'+name;
  if (mats[id]) return mats[id];
  const source = mats[name];
  const compile = source.onBeforeCompile;
  const material = source.clone();
  material.name = id;
  material.customProgramCacheKey = () => 'pontoon-clay';
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(source,shader,renderer);
    shader.uniforms.craft = { value: 0 };
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
      vStock=vec4(uv.x,position.y,0.,uv.y);
      #include <project_vertex>
    `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', clay+'\n#include <color_fragment>')
      // 多孔赤陶吸收岸邊的反射。只在日光下看得到水紋，保留原來的火光。
      .replace('diffuseColor.rgb*beam;', 'diffuseColor.rgb*beam*mix(.34,.012,nightLight);');
  };
  mats[id] = material;
  return material;
}
