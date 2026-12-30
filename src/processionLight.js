import * as THREE from 'three';

// 從階頂到外城的燈列對稱。按縱向每二十公尺分組，查詢石面所在地而非相機位置。
// 分組在兩端各保留一段光照半徑，以免跨區時火光突然跳變。
export const onAxis = (p) => !p.row && p.z > 40 && p.z < 1370 && Math.abs(p.x) < 20;

export default function processionLight(lamps) {
  const sources = lamps.filter((p) => onAxis(p) && p.x > 0).sort((a, b) => a.z - b.z);
  const lights = sources.map(() => new THREE.Vector4());
  const spans = Array.from({ length: 35 }, (_, i) => {
    const begin = (d) => sources.filter((p) => p.z < d).length;
    const z = 40 * i;
    return new THREE.Vector4(begin(z - 19), begin(z + 39), begin(z + 1), begin(z + 59));
  });
  const uniforms = { torchReach: { value: spans }, torchPos: { value: lights } };
  const shader = `
    uniform vec4 torchReach[35], torchPos[${sources.length}];
    vec3 fireCast(vec3 p, vec3 delta, vec3 face, vec3 reflection, float rough, float metal,
                  vec3 color, float power, int first) {
      float d2 = dot(delta,delta);
      if(d2>=324.) return vec3(0.);
      vec3 L = delta*inversesqrt(d2+.03);
      float incidence = max(0.,dot(face,L));
      float shine = mix(128.,10.,rough);
      float spec = pow(max(0.,dot(reflection,L)), shine);
      float energy = power*(1.-smoothstep(81.,324.,d2))/(.7+d2);
      // 銅盞遮擋垂直往下的光線。鄰牆、地面再回彈一點偏紅的漫反射。
      energy *= 1.-.84*smoothstep(.47,.98,L.y);
      energy /= 1. + .126*energy;
      float access = flameReachFrom(p+delta,p,face,1.,first);
      // 石板將部分光反射到背光面，尤其是背向火盆的衣褶與臉頰。
      float bounce = (.077+.046*max(0.,-face.y))*(.38+.62*access);
      vec3 direct = color*(bounce+.89*incidence*access)
        + (.028+.49*metal)*spec*incidence*access;
      return energy*direct*mix(vec3(1.,.319,.079),vec3(1.,.49,.15),smoothstep(.45,3.9,energy));
    }
    vec3 avenueCast(vec3 p, vec3 face, vec3 reflection, float rough, float metal, vec3 color) {
      if (p.z<21. || p.z>1390. || abs(p.x)>39. || p.y>76.) return vec3(0.);
      vec4 spans = torchReach[int(floor(p.z/40.))];
      vec2 band = mod(p.z,40.)<20. ? spans.xy : spans.zw;
      vec3 sum = vec3(0.);
      for (int k=int(band.x); k<int(band.y); ++k) {
        vec4 flame = torchPos[k];
        vec3 delta = flame.xyz-p;
        sum += fireCast(p,delta,face,reflection,rough,metal,color,flame.w,0);
        delta.x -= 2.*flame.x;
        sum += fireCast(p,delta,face,reflection,rough,metal,color,flame.w*.974,0);
      }
      return sum;
    }
  `;
  function update(time, level) {
    sources.forEach((p, i) => {
      const phase = time * 9.42 + p.x * 73.14 + p.z * 19.77;
      const pulse = .947 + .061 * Math.sin(phase) + .045 * Math.sin(phase * 1.724);
      // 門樓燈芯向窗外偏移，避免燈源陷入窗口的石欄內。
      const offset = p.holder ? Math.sign(p.z % 100 - 50) * -.62 : 0;
      const gain = p.holder ? 1.56 : 1;
      lights[i].set(p.x, p.y + .43 * p.size, p.z + offset, p.strength * pulse * level * gain);
    });
  }
  return { uniforms, shader, update };
}
