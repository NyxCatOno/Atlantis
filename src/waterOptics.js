// 兩種渲染模式共用的岸牆遮擋與遠處微波遮蔽。以平均水面法線計算
// Smith 遮蔽，保留多重散射的底色，避免海平線下的船和雲像在平鏡上。
const waterOptics = `
float waveVisibility(float elevation, float roughness) {
  float c = clamp(elevation,0.,1.);
  float g = 2.*c / (c+sqrt(c*c + roughness*roughness*(1.-c*c)));
  return .27+.73*g;
}
// 節能檔略過整城倒影時，用反射線和兩道岸牆的第一個交點估計天光遮蔽。
// 保留天空的明暗與受光石面的暖色，避免岸邊也反射出整片白天。
vec3 shelter(vec3 sky, vec2 p, float r, vec3 ray, vec3 sun, float night) {
  vec2 dir = ray.xz/max(.001,length(ray.xz));
  float run = 10000.;
  vec2 normalAtWall = vec2(0.);
  if (p.y > 1350. && p.y < 6364. && abs(p.x) <= 25.) {
    float along = (25. - p.x*sign(dir.x))/max(.001,abs(dir.x));
    float z = p.y + dir.y*along;
    if (z > 1350. && z < 6364.) run = along;
    normalAtWall.x = -sign(dir.x);
  } else if (r <= 1350.) {
    vec2 band = r < 350. ? vec2(250.,350.) : (r < 750. ? vec2(550.,750.) : vec2(1050.,1350.));
    float axial = dot(p,dir);
    float chord2 = axial*axial - r*r;
    bool inner = axial < 0. && chord2 > -band.x*band.x;
    float radius = inner ? band.x : band.y;
    run = max(.0, (inner ? -1. : 1.)*sqrt(max(0.,chord2 + radius*radius)) - axial);
    vec2 hit = p + dir*run;
    normalAtWall = (inner ? 1. : -1.) * hit/radius;
    if (hit.y > 1348. && abs(hit.x) < 25.) run = 10000.;
  }
  float height = run*ray.y/max(.001,length(ray.xz));
  float cutoff = 1.-smoothstep(9.,19.,height);
  float daylight = smoothstep(-.035,.37,sun.y)*(1.-night);
  float lit = max(.0,dot(normalAtWall,sun.xz));
  vec3 wall = mix(vec3(.017,.026,.034),vec3(.31,.23,.146),lit);
  wall *= (.035+.965*daylight)*(.49+.51*smoothstep(0.,7.,height));
  return mix(sky,wall,.94*cutoff*(1.-smoothstep(530.,900.,run)));
}
`;

export default waterOptics;
