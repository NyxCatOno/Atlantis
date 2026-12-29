// 水鏡和潛水後製各畫一次同一條水線。以鏡頭前方一小段光路近似鏡罩的曲面，
// 波峰沿實際的觀察方向移動，旋轉相機時不會黏在同一列螢幕像素。
export const meniscus = `
float lensHeight(vec3 eyePoint, vec3 dir, float clockTime) {
  if (eyePoint.y > .3 || eyePoint.y < -.05) return eyePoint.y;
  vec2 q = eyePoint.xz+.174*dir.xz;
  float wave = .009*sin(dot(q,vec2(3.71,2.4))-clockTime*3.14);
  wave += .004*sin(dot(q,vec2(-6.5,14.73))+clockTime*4.83);
  wave += .002*sin(dot(q,vec2(27.1,-18.52))-clockTime*6.41);
  return eyePoint.y+.174*min(0.,dir.y)-.052-wave;
}
`;
