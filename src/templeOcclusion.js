// 共用 hallLight 紋理。前 160 層是半公尺間距的懸燈遮蔽，後 80 層切成四格，
// 左上與右上是原有的日間與黃昏反照，左下為低燈遮蔽，右下為半球可見度。
export function templeAtlas(hall, occlusion) {
  const block = 38 * 20 * 80 * 4;
  if (hall.length !== block * 2 || occlusion.length !== block * 10) {
    throw new Error('Invalid sanctuary lighting volume');
  }
  const atlas = new Uint8Array(block * 12);
  atlas.set(occlusion.subarray(0, block * 8));
  for (let z = 0; z < 80; z += 1) {
    for (let y = 0; y < 20; y += 1) {
      const from = (z * 20 + y) * 38 * 4;
      const to = ((z + 160) * 40 + y) * 76 * 4;
      for (let x = 0; x < 2; x += 1) {
        const source = from + x * block;
        const target = to + x * 38 * 4;
        atlas.set(hall.subarray(source, source + 38 * 4), target);
        const lower = source + 8 * block;
        atlas.set(occlusion.subarray(lower, lower + 38 * 4), target + 76 * 20 * 4);
      }
    }
  }
  return atlas;
}

export const templeTransport = `
  vec4 pendantReach = vec4(1.);
  vec4 cupReach = vec4(1.);
  float alcoveAccess = 1.;
  if (inHall>.001 && vStone.y<69.) {
    vec3 room = vStone - vec3(-19.,50.,-61.);
    vec3 coord = clamp(room+f*.49,vec3(.5),vec3(37.5,19.5,79.5));
    vec3 coarse = (coord+vec3(0.,20.,160.))/vec3(76.,40.,240.);
    vec4 ambientSample = texture(hallLight,coarse+vec3(.5,0.,0.));
    float openRoom = ambientSample.a+dot(ambientSample.rgb-.5,f)*.54;
    alcoveAccess = mix(1.,smoothstep(.15,.93,openRoom),inHall);
    cupReach = texture(hallLight,coarse);
    if (nightLight>.001) {
      vec3 fine = clamp(room*2.+f*.65,vec3(.5),vec3(75.5,39.5,159.5));
      pendantReach = texture(hallLight,fine/vec3(76.,40.,240.));
    }
  }
`;
