import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// 近看時優先對焦近眼或畫面中央，按照屈光度差計算散焦圓，避免遠景跨越前景輪廓。
export default function inspection(camera, source) {
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      surfaceDepth: { value: source.beautyRenderTarget.depthTexture },
      projectionInv: { value: camera.projectionMatrixInverse },
      eyeFocus: { value: new THREE.Vector4(0, 0, 0, 0) },
      aperture: { value: 0 },
      photographic: { value: 0 },
      aspect: { value: 1 },
      iris: { value: new THREE.Vector3(0, 0, 15) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy,0.,1.);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D tDiffuse;
      uniform sampler2D surfaceDepth;
      uniform mat4 projectionInv;
      uniform vec4 eyeFocus;
      uniform float aperture;
      uniform float photographic;
      uniform float aspect;
      uniform vec3 iris;
      float opticalPower(vec2 uv) {
        float z = texture2D(surfaceDepth,uv).r;
        vec4 view = projectionInv*vec4(0.,0.,z*2.-1.,1.);
        return -view.w/view.z;
      }
      void main() {
        float focus = opticalPower(vec2(.5));
        float pixel = opticalPower(vUv);
        // 特寫才打開光圈。取中央三點的中位焦距，避免一片薄葉搶走焦點。
        float lens = aperture;
        if (photographic > .5) {
          float left = opticalPower(vec2(.492,.502));
          float right = opticalPower(vec2(.508,.498));
          focus = clamp(focus,min(left,right),max(left,right));
          lens = max(lens,.78*smoothstep(.19,1.,focus));
        }
        // 檢查實際可見的眼瞼或角膜深度，遮住眼睛時回到中央測距。
        float tracking = 0.;
        if (eyeFocus.w > .001) {
          float surface = 1./max(.0001,opticalPower(eyeFocus.xy));
          tracking = eyeFocus.w*(1.-smoothstep(.027,.070,abs(surface-eyeFocus.z)));
          focus = mix(focus,1./eyeFocus.z,tracking);
        }
        float radius = min(.0065+.002*tracking,abs(pixel-focus)*(.012+.004*tracking))*lens;
        vec3 color = texture2D(tDiffuse,vUv).rgb;
        float count = 1.;
        if(radius>.00035) {
          // 相片的每次子曝光輪換整個光圈的採樣方位。加上不隨時間漂移的像素偏移，
          // 讓樹枝、髮絲和亮窗散焦後不會顯出規律的多重輪廓。
          vec3 pattern = fract(gl_FragCoord.xyx * vec3(.1031,.1030,.0973));
          pattern += dot(pattern,pattern.yzx + 33.33);
          float jitter = fract((pattern.x+pattern.y)*pattern.z);
          float angle = 6.2831853 * jitter + iris.x;
          vec2 ray = vec2(cos(angle),sin(angle));
          float offset = fract((pattern.z+pattern.y)*pattern.x + iris.y);
          float steps = iris.z;
          vec2 edge = vUv-.5;
          vec2 axis = edge/max(.001,length(edge));
          float squeeze = smoothstep(.19,.73,length(edge))*.178;
          float centre = mix(.086,.93,1.-smoothstep(.00035,.0016,radius));
          color *= centre;
          count = centre;
          for(int i=0;i<25;i++) {
            if (float(i)>=steps) break;
            ray = mat2(-.737369,-.67549,.67549,-.737369)*ray;
            vec2 lensPoint = ray * sqrt((float(i)+offset)/steps);
            // 畫面邊緣斜看鏡筒，徑向略窄。只累加同一深度或遮擋物後方的色光。
            lensPoint -= squeeze * dot(lensPoint,axis) * axis;
            vec2 uv = vUv + lensPoint*radius*vec2(1./aspect,1.);
            float other = opticalPower(uv);
            float weight = 1.-smoothstep(.02,.1,other-pixel);
            color += weight*texture2D(tDiffuse,uv).rgb;
            count += weight;
          }
        }
        gl_FragColor = vec4(color/count,1.);
      }
    `,
  });
  pass.enabled = false;
  return pass;
}
