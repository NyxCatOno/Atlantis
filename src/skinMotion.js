import { silhouette } from './identity.js';

// 臉頰、鼻翼與嘴角由表情肌改變輪廓。沿原始光滑曲面的兩條切線取樣
// 相同的形變函式，保留跨三角形的平滑法線，避免曝光隨三角面逐片跳變。
export const skinPosition = `
  uniform bool facialDetail;
  vec3 faceAt(vec3 position, float tag) {
    vec3 transformed;
    ${silhouette}
    return transformed;
  }
`;

export const skinMotion = `
  vStrain = vec2(0.);
  #if defined(USE_SKINNING) && !defined(FLAT_SHADED)
    if (facialDetail && surface == 3. && position.y + dress.y > 1.49 && position.z > .036) {
      // 近處但在相機背後的行人仍會投影，避免替這些頂點計算表情法線。
      vec3 eyeSpace = (modelViewMatrix * skinMatrix * vec4(position,1.)).xyz;
      float proximity = 1. - smoothstep(1.75,3.8,-eyeSpace.z);
      if (eyeSpace.z < 0. && proximity > .0 && dot(normal,normal) > .5) {
        vec3 base = normalize(normal);
        vec3 guide = abs(base.y) < .91 ? vec3(0.,1.,0.) : vec3(1.,0.,0.);
        vec3 tangent = normalize(cross(guide,base));
        vec3 bitangent = cross(base,tangent);
        // 先差分至公尺再放大，避免小數值的叉積在行動 GPU 上丟失精度。
        vec3 t = (faceAt(position + tangent * .00038, surface) - transformed) / .00038;
        vec3 b = (faceAt(position + bitangent * .00038, surface) - transformed) / .00038;
        vec3 area = cross(t,b);
        float stretch = length(area);
        float blend = proximity * (1.-vLid) * smoothstep(.26,.75,dot(area,base));
        if (blend > .0) {
          vec3 bent = normalize(normalMatrix * mat3(skinMatrix) * area);
          vNormal = normalize(mix(vNormal,bent,blend*.83));
          vStrain = blend*clamp(vec2(1.-stretch, length(t)-length(b)),vec2(-.5),vec2(.5));
        }
      }
    }
  #endif
`;
