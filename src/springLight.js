// 取用與石岸、人物同一幀的火光。由池底石座至銅盤的輪廓遮住對岸火焰。
// 水平面用波紋法線接光，水柱則用落水方向和表面的擾動。
export const springLight = `
  uniform vec4 harborSources[16];
  uniform int harborCount;
  vec3 wickLight(vec3 p, vec3 n, vec3 v, float rough, float spray) {
    vec3 sum = vec3(0.);
    vec2 bowlCenter = vec2(sign(p.x)*135.5,49.+20.*floor((p.z-39.)*.05));
    for (int i=0;i<16;i++) {
      if (i>=harborCount) break;
      vec4 flame = harborSources[i];
      vec3 delta = flame.xyz-p;
      float d2 = dot(delta,delta);
      if (d2>225. || flame.w<=.001) continue;
      float at = clamp(dot(bowlCenter-p.xz,delta.xz)/max(.001,dot(delta.xz,delta.xz)),0.,1.);
      vec2 offset = p.xz+at*delta.xz-bowlCenter;
      float elevation = p.y+at*delta.y;
      float radius = mix(1.61,.66,smoothstep(22.32,22.61,elevation));
      radius += .66*smoothstep(23.57,24.05,elevation);
      float access = smoothstep(radius-.13,radius+.11,length(offset));
      float power = flame.w*(1.-smoothstep(81.,225.,d2))/(1.+d2);
      vec3 l = delta*inversesqrt(d2+.0001);
      vec3 h = normalize(l+v);
      float cosine = max(.0,dot(n,l));
      float incidence = max(.0,dot(n,h));
      float graze = .024+.93*pow(1.-clamp(dot(v,h),.0,1.),5.);
      float a2 = rough*rough;
      float spread = 1.-(1.-a2)*incidence*incidence;
      float spec = graze*a2/(12.56637*spread*spread*max(.085,dot(n,v)));
      float scatter = .024+.145*cosine+spray*(.34+.41*cosine);
      // 水中來回的漫射光吸收紅光，水面高光及含氣的水花保留原來的燈色。
      vec3 shallow = mix(vec3(.22,.49,.83),vec3(1.),smoothstep(.01,.19,spray));
      vec3 energy = (.013+access*max(.0,scatter))*shallow+access*min(spec,28.);
      sum += vec3(1.,.374,.098)*power*energy;
    }
    return sum;
  }
`;
