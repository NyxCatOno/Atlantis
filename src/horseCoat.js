import { finish } from './saddlery.js';

const surfaces = new Map();

// 眼球、眼瞼、蹄及被毛與馬具共用同一骨架及材質，不新增貼圖單元。
export default function coat(tint) {
  if (surfaces.has(tint)) return surfaces.get(tint);
  const base = finish(tint);
  const surface = base.clone();
  surface.customProgramCacheKey = () => 'steed';
  surface.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      if (kind < -1.5) {
        diffuseColor.rgb *= .94 + .37*grain.b + .27*wear.r;
        relief = .00036*grain.b;
        if (kind < -2.5) {
          float wet = smoothstep(.61,1.12,vMapUv.x);
          rough = .93 - .34 * wet;
          relief *= wet;
        }
      } else if (kind < -.5) {
        vec2 uvEye = vMapUv;
        float iris = length(uvEye);
        float spoke = atan(uvEye.y,uvEye.x);
        float rays = .15*sin(39.*spoke+.77*sin(iris*12.))+.11*sin(61.*spoke);
        float rim = 1.-smoothstep(.82,1.13,iris);
        vec3 amber = vec3(.057,.016,.004)*(.71+rays+.14*grain.b-.43*uvEye.y);
        vec3 sclera = mix(vec3(.011,.006,.005),vec3(.048,.019,.014),smoothstep(1.1,1.7,iris));
        vec2 pupil = uvEye*vec2(1.39,3.52);
        pupil.y += .08*sin(pupil.x*9.4);
        vec3 eye = mix(sclera,amber,rim);
        diffuseColor.rgb = mix(vec3(.0016,.0011,.0012),eye,smoothstep(.87,1.05,length(pupil)));
        diffuseColor.rgb *= .99-.73*smoothstep(.09,.66,uvEye.y);
      } else if (kind > 7.5) {
        vec3 p = vTack;
        float crown = smoothstep(.052,.085,p.y);
        float rim = smoothstep(.004,.024,p.y + .007*wear.r);
        float striae = texture2D(map,vec2(1.07*(p.x+p.z),.218*p.y)).r - .5;
        float wave = .087*sin(471.*p.y+1.24*wear.w);
        diffuseColor.rgb *= (.92 + .52*striae + wave)*(.41+.64*rim)*(1.-.57*crown);
        relief += .00073 * striae + .00063 * wave;
      } else if (kind > .5 && kind < 1.5) {
        vec3 p = vTack;
        float muzzle = smoothstep(.335,.489,p.z-.53*p.y);
        vec2 coatUV = vec2(p.x + .78*p.z - .16*p.y + .053*sin(7.3*p.y-5.2*p.z),
          p.y - .27*p.z + .42*p.x);
        vec2 pile = texture2D(map,coatUV*vec2(2.86,.64)).rb-.5;
        float fibers = mix(pile.r,pile.g,muzzle);
        diffuseColor.rgb *= .97 + fibers*.52 + wear.b*.17;
        relief += .00025*fibers;
        float shoulder = length((p.yz-vec2(1.264,.518))*vec2(3.3,3.87));
        float coatShadow = smoothstep(.35,1.02,shoulder)*(1.-smoothstep(1.05,1.22,shoulder));
        diffuseColor.rgb *= 1.-coatShadow*.173-.16*muzzle;
        float nostril = length((p.yz-vec2(1.651,1.364))*vec2(14.,18.));
        float dark = (1.-smoothstep(.51,1.29,nostril))*smoothstep(.021,.052,abs(p.x));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.044,.034,.031)*(1.+.49*pile.g), dark*.85);
      }
    `).replace('#include <opaque_fragment>', `
      if (kind < -2.5) {
        outgoingLight *= .07 + .93*smoothstep(.48,1.16,vMapUv.x);
      } else if (kind > -1.5 && kind < -.5) {
        vec3 skyRay = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
        float sky = smoothstep(-.09,.22,skyRay.y)*(1.-smoothstep(.27,.73,vMapUv.y));
        float shade = smoothstep(.02,.81,abs(vMapUv.y));
        outgoingLight += reflectedLight.indirectDiffuse*vec3(.17,.39,.46)*sky;
        #if NUM_DIR_LIGHTS > 0
          vec3 gleam = min(vec3(1.), directionalLights[0].color*.31);
          float cloud = smoothstep(.27,.71,skyRay.y);
          float window = smoothstep(.37,.64,abs(skyRay.x)) * (1.-smoothstep(.69,.81,abs(skyRay.x)));
          outgoingLight += gleam*vec3(.024,.032,.053)*sky*(1.-shade*.72);
          vec2 reflectedPatch = (skyRay.yz-vec2(.375,.29))*vec2(6.91,4.8);
          float reflection = 1.-smoothstep(.45,1.06,length(reflectedPatch));
          outgoingLight += gleam*(.041*cloud+.22*window*cloud+.51*reflection)*sky;
        #endif
      }
      #include <opaque_fragment>
    `);
  };
  surfaces.set(tint, surface);
  return surface;
}
