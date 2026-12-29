// 各列為實景的四個採樣位置，每格 256 × 128。清晨與薄暮變化快，取樣較密。
export const probeHours = [0, 5.12, 5.48, 5.76, 6, 6.3, 6.95, 8.7, 11.5, 14.1, 16.55,
  17.4, 17.88, 18.24, 18.61, 19.12];
export const porticos = [
  [0, 58, 26], [22.75, 58, -21], [0, 58, -68], [-22.75, 58, -21],
];

export function probeFrame(hour) {
  const next = probeHours.findIndex((time) => time > hour);
  const i = (next < 0 ? probeHours.length : next) - 1;
  const span = (probeHours[i + 1] ?? 24) - probeHours[i];
  return i + (hour - probeHours[i]) / span;
}

// 槽溝的縱向錾痕、接合縫和硫化層。亮邊來自磨耗，而非畫在表面的白線。
export const beatenSilver = `
  vec2 barrel = vStock.xy;
  float h = vStock.w;
  float phase = atan(barrel.y,barrel.x);
  float flute = cos(24.*phase);
  float trough = .5-.5*flute;
  float drum = h*9.;
  float stepDist = abs(fract(drum+.5)-.5)*1.59;
  float dist = min(h,1.-h)*14.32;
  float pitch = min(.41,max(.001,fwidth(h)*14.32));
  float join = (1.-smoothstep(.005,.017+pitch*.49,stepDist)) / (1.+pitch*21.);
  vec2 metal = vec2(barrel.x+.714*barrel.y,h*14.32);
  vec3 beaten = texture2D(displacement,metal*.94+vSalt.xy).rgb;
  float t = texture2D(displacement,metal*vec2(2.71,.235)+vSalt.yx).g;
  float rolled = fract(dot(vSalt.xy,vec2(7.,13.))+.371*floor(drum));
  float exposed = 1.-smoothstep(.02,.78,dist);
  // 壓片接縫沿一道溝槽交錯收口。以餘弦的週期避免圓柱背面產生接線。
  float cut = phase*4. + floor(drum)*1.04719755;
  float folded = .25*abs(atan(sin(cut),cos(cut)));
  float edgeSeam = (1.-smoothstep(.001,.0045+pitch*.33,folded))/(1.+pitch*58.);
  float edge = smoothstep(.68,1.,flute);
  float soil = smoothstep(.32,1.17,.49*trough+.44*exposed+.42*beaten.b+.44*t);
  float dark = max(.38*edgeSeam,max(.62*join,.38*exposed))*(.74+.43*beaten.b);
  float thin = (1.-smoothstep(.025,.116,stepDist))*soil;
  float oxide = clamp((.67*soil+.24*thin+.28*exposed-.17*edge)*(.57+beaten.r),0.,1.);
  diffuseColor.rgb *= mix(vec3(1.),vec3(.52,.47,.41),oxide);
  diffuseColor.rgb *= .86 + .082*rolled - .54*dark + .094*(beaten.b-.5);
  patina = clamp(.45*oxide+.36*dark,0.,.81);
  finishHeight = .00033*(beaten.b-.5) + .00019*(t-.5) - .001*join - .00059*edgeSeam;
  finishRoughness = .148*oxide + .071*(t-.5) - .063*edge;
`;

// 反射光線在廊頂、地面或背牆的位置按實際柱位重新投影，
// 沿著柱列的分量維持局部座標，避免所有柱身都只反映同一扇正門。
export const porticoReflection = `
  #ifdef PORTICO_SILVER
  if (craft == 14.) {
    vec3 viewDir = normalize(toEye);
    vec3 axis = inverseTransformDirection(normal,viewMatrix);
    vec3 R = reflect(-viewDir,axis);
    vec3 center = vec3(vStone.x-vStock.x,58.,vStone.z-vStock.y);
    bool endFace = abs(center.z+21.)>46.;
    float row = endFace ? (center.z>0.?0.:2.) : (center.x>0.?1.:3.);
    vec3 up = vec3(0.,1.,0.);
    vec3 outwards = endFace ? vec3(0.,0.,sign(center.z+21.)) : vec3(sign(center.x),0.,0.);
    float reach = min(36.,(R.y>=0.?68.18-vStone.y:vStone.y-51.04)/max(.001,abs(R.y)));
    float wall = endFace ? 10.85 : 7.44;
    float back = (wall+dot(vStone-center,outwards))/max(.001,-dot(R,outwards));
    vec3 hit = vStone - center + R*min(reach,back);
    vec3 ray = normalize(hit);
    vec2 polar = vec2(atan(ray.x,ray.z),2.*asin(clamp(dot(ray,up),-1.,1.)))/6.2831853+.5;
    float mip = clamp(.58 + 4.27*roughnessFactor,.87,3.71);
    vec2 pad = vec2(1./256.,1./128.)*exp2(ceil(mip))*.51;
    polar = clamp(polar,pad,1.-pad);
    vec2 at = (polar+vec2(row,floor(silverTime)))/vec2(4.,16.);
    vec3 a = textureLod(cavities,at,mip).rgb;
    vec3 b = textureLod(cavities,at+vec2(0.,1./16.),mip).rgb;
    vec3 localLight = mix(a*a,b*b,fract(silverTime))*4.;
    float sheen = pow(1.-clamp(dot(axis,viewDir),0.,1.),5.);
    vec3 tint = mix(material.specularColor,vec3(1.),sheen);
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular,
      localLight*tint*(.91-.41*roughnessFactor),.87*(1.-.55*patina));
  }
  #endif
`;
