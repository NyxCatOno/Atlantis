import { MathUtils, Matrix4, Vector3, Vector4 } from 'three';

// 從當幀頭骨和頭型估算近眼的角膜。只傳出位置與可信度，不讀回深度緩衝。
export default function eyeFocus() {
  const view = new Matrix4();
  const point = new Vector3();
  const forward = new Vector3();
  const target = new Vector4(0, 0, 0, 0);
  return {
    begin(camera) {
      camera.userData.eyeFocus = target.set(0, 0, 0, 0);
    },
    consider(camera, person, looks, attention) {
      const { bones, boneInverses } = person.skeleton;
      const head = bones[2];
      head.updateWorldMatrix(true, false);
      view.multiplyMatrices(camera.matrixWorldInverse, head.matrixWorld).multiply(boneInverses[2]);
      forward.set(0, 0, 1).transformDirection(view);
      const { profile, body, traits } = looks;
      // 與 identity 的眼距、眉骨高度及前後深度一致，閉眼時保留同一焦平面。
      const half = traits.w * (1 + .062 * profile.x) + .0022 * profile.w;
      const height = 1.6265 + .041 * .1415 * profile.w + .0015 * profile.z;
      const depth = .0977 - .002 * profile.w;
      const nearSide = view.elements[2] > 0 ? 1 : -1;
      for (let i = 0; i < 2; i += 1) {
        const x = half * (i === 0 ? nearSide : -nearSide);
        point.set(x, height + .036 * x * body.w, depth).applyMatrix4(view);
        const distance = -point.z;
        if (distance < .16) continue;
        const facing = MathUtils.smoothstep(-forward.dot(point) / point.length(), .08, .46);
        if (!facing) continue;
        point.applyMatrix4(camera.projectionMatrix);
        const edge = Math.max(Math.abs(point.x), Math.abs(point.y));
        const weight = attention * facing * (1 - MathUtils.smoothstep(edge, .68, .95));
        if (weight > target.w) target.set(.5 + .5 * point.x, .5 + .5 * point.y, distance, weight);
        if (edge <= .68) return;
      }
    },
  };
}
