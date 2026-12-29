import * as THREE from 'three';

// 同一條航線的船不會在切換人口、倒帶或轉換細節層時重新抽色。
export function livery(id) {
  const tag = Math.imul(id, 0x45d9f3b);
  const shuffled = Math.imul(tag ^ (tag >>> 16), 0x45d9f3b);
  return (shuffled ^ (shuffled >>> 16)) & 31;
}

// 近船沿用船廠模型的索引、法線、UV 和位置，僅每個頂點加一個位元組。
// 共用的小批次用每實例的位元組，不能從會隨視錐剔除而變動的 gl_InstanceID 推算。
export function paintedShip(library, scheme) {
  const { paint, high } = library;
  if (!paint.has(scheme)) {
    const item = high.clone();
    for (const mesh of item.children) {
      const original = mesh.geometry;
      const shape = new THREE.BufferGeometry();
      shape.setIndex(original.index);
      Object.entries(original.attributes).forEach(([name, attribute]) => {
        shape.setAttribute(name, attribute);
      });
      const owners = new Uint8Array(original.attributes.position.count).fill(scheme);
      shape.setAttribute('owner', new THREE.BufferAttribute(owners, 1));
      mesh.geometry = shape;
    }
    paint.set(scheme, item);
  }
  return paint.get(scheme).clone();
}

// 不內插整數船籍，避免浮點捨入把同一條船的一個三角形誤判成已淡出。
export const vesselVertex = 'attribute float owner; flat out float vOwner;\n';
export const vesselColor = `
  flat in float vOwner;
  // 整數為船籍，外海航程終點才使用小數部分記錄淡出比例。
  void seaFade() {
    float coverage = fract(vOwner) * 4.;
    if (coverage > 0. && fract(52.982 * fract(dot(floor(gl_FragCoord.xy),
      vec2(.06711,.00583)))) < coverage) discard;
  }
  vec3 groundPigment(float number) {
    float dye = mod(floor(number+.5),8.);
    if (dye < .5) return vec3(.334,.059,.019);
    if (dye < 1.5) return vec3(.019,.096,.115);
    if (dye < 2.5) return vec3(.172,.034,.019);
    if (dye < 3.5) return vec3(.209,.135,.05);
    if (dye < 4.5) return vec3(.039,.073,.117);
    if (dye < 5.5) return vec3(.122,.023,.031);
    if (dye < 6.5) return vec3(.115,.081,.047);
    return vec3(.34,.156,.046);
  }
`;

export const sailCut = `
  // 各幅布分開裁製，染線略深，沿著接縫有較新或褪色的補片。
  float ownerTag = floor(vOwner+.5);
  float loom = fract(ownerTag*.618034);
  vec3 dye = groundPigment(ownerTag);
  float amber = fract(ownerTag*.3862);
  vec3 flaxColor = mix(vec3(.638,.446,.247),vec3(.898,.774,.567),.31+.69*amber);
  float panelId = floor(min(.99999,weave.x)*12.);
  float bolt = fract((ownerTag*.231+7.36)*(panelId+1.283));
  float mode = mod(floor(ownerTag*.5),8.);
  float folded = min(weave.x,1.-weave.x);
  float yHem = min(weave.y,1.-weave.y);
  float skirt = min(folded*1.4,yHem);
  float filterWidth = min(.064,fwidth(skirt)+.0011);
  float binding = 1.-smoothstep(.022,.023+filterWidth,skirt);
  float inset = min(abs(skirt-.046),abs(skirt-.057));
  float redLine = 1.-smoothstep(.0024,.0028+filterWidth,inset);
  float ribbons = 1.-smoothstep(.004,.023+filterWidth,abs(skirt-.082));
  float colored = .0;
  if (mode==1.) colored = mod(panelId,2.)*.71;
  if (mode==2.) colored = (1.-smoothstep(.158,.167+filterWidth,folded))*.91;
  if (mode==3.) colored = (.94-smoothstep(.157,.167+filterWidth,abs(weave.x-.5))*.94);
  if (mode==4.) colored = .86*(1.-smoothstep(.134,.147+filterWidth,weave.y));
  if (mode==5.) colored = .81*(1.-smoothstep(.04,.044+filterWidth,abs(folded-.25)));
  if (mode==6.) {
    float biasCut = weave.y-.35-.47*weave.x;
    colored = .77*(1.-smoothstep(.0,.006+filterWidth,biasCut));
  }
  if (mode==7.) {
    float spread = abs(weave.y-.19)-.047;
    colored = max(.83*(1.-smoothstep(0.,.011+filterWidth,spread)),
      .59*(1.-smoothstep(.061,.069+filterWidth,folded)));
  }
  colored = max(colored,max(.95*binding,max(.69*redLine,ribbons*(.19+.71*loom))));
  vec2 offcut = vec2(.12+.72*fract(14.52*loom+.51),.21+.43*fract(loom*3.4+.225));
  vec2 local = abs(weave-offcut)+.0015*weather.bg;
  float cut = max(local.x-.038,local.y-.047);
  float mend = (1.-smoothstep(-.002,.002+filterWidth,cut)) * step(.28,fract(loom+.42));
  float repair = (1.-smoothstep(.001,.003+filterWidth,abs(cut)))*mend;
  vec3 canvas = mix(flaxColor,dye,colored);
  float saltBleach = smoothstep(.12,.37,weather.b+.44*weather.a);
  canvas = mix(canvas,vec3(.65,.481,.276),(.071+.26*saltBleach)*colored);
  diffuseColor.rgb = canvas*(.813+.217*bolt+.085*loom+.159*mend-.241*repair);
`;

export const auxiliaryDye = `
  if (clothType > 1.5) {
    vec2 disk = (weave-.5)*vec2(1.41,1.);
    float radial = length(disk);
    float tide = atan(disk.y,disk.x);
    float edge = max(.002,fwidth(radial));
    float petals = .151+.069*cos(8.*tide);
    float star = 1.-smoothstep(petals,petals+edge,radial);
    float fillet = 1.-smoothstep(.005,.009+edge,abs(abs(radial-.251)-.018));
    float mark = max(star,fillet)*(1.-smoothstep(.031,.144,edge));
    vec3 field = mix(flaxColor,dye,clamp(.27+.59*loom+.19*weather.g,.0,.883));
    vec3 accent = mix(dye,flaxColor,smoothstep(.26,.55,loom));
    diffuseColor.rgb = mix(field,accent,max(.96*mark,binding))*(.81+.24*bolt);
  } else if (clothType > .5) {
    float stripe = .5+.5*sin(weave.x*37.699+1.57);
    float welt = 1.-smoothstep(.003,.013+filterWidth,abs(folded-.057));
    float edge = (1.-smoothstep(.015,.045,folded))*.77;
    vec3 dyed = mix(flaxColor,dye,.63+.23*stripe+.12*weather.b);
    diffuseColor.rgb = mix(dyed,vec3(.86,.519,.178),max(welt,edge));
  }
`;
