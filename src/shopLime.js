import { exposure, limework } from './limework.js';

// Shop fronts have real window geometry. Anchor stains to the sill corners
// and to the stone threshold, following each row's alternating handedness.
export const shopWall = `
  if (closeUp>.001 && abs(f.x)>.99) {
    float width = vMargin.x+vMargin.z;
    vec2 front = vec2(vStock.x,vMargin.y);
    float upper = step(3.455,front.y)*step(5.,vMargin.y+vMargin.w);
    float next = clamp(floor(front.x/(.325*width)+.5),-1.,1.);
    float door = (1.-upper)*step(.056*width,front.x*shopSide);
    float center = mix(mix(-.183,.298,door)*width*shopSide,next*.325*width,upper);
    vec2 relative = front-vec2(center,mix(.977*(1.-door),4.235,upper));
    float seed = fract(vSalt.x*1.67+vSalt.y*2.84+.379*next*upper+.471*door);
    float pixel = max(fwidth(front.x),fwidth(front.y));
    vec4 history = limeHistory(relative,mix(.915,.96,door),door,front.y-.916,
      seed,vec3(speck+.075,flow-.014,.266+.104*pores),pixel);
    float shade = smoothstep(.0,.16,front.y-.89);
    float high = vMargin.w;
    float eaves = (1.-smoothstep(.18,1.35,high))*smoothstep(.24,.42,flow);
    vec3 paint = limeColor(diffuseColor.rgb,history,speck+.075);
    vec3 undercoat = vec3(.302,.196,.123)*(.73+speck);
    paint = mix(paint,undercoat,history.x*.83);
    paint *= 1.-.28*eaves-.38*(1.-shade);
    diffuseColor.rgb = mix(diffuseColor.rgb,paint,closeUp);
    finishHeight += -.006*history.x+.002*history.y+.001*history.w;
    finishRoughness += .08*history.x-.056*history.y-.11*history.z;
  }
`;

// The painted leaves consist of individual planks. Low splashes follow their
// grain, whereas hand wear is concentrated on the open edge and at grip level.
export const shopBoard = `
  if (closeUp>.001 && abs(f.y)<.1) {
    float foot = vStone.y-vSalt.z;
    float door = step(vSalt.z,12.52);
    float end = min(foot,foot-2.*vStock.y);
    float upright = 1.-smoothstep(.002,.028,.083-abs(vStock.x));
    float exposed = 1.-smoothstep(.015,.097,end);
    float handling = 1.-smoothstep(.034,.28,abs(foot-mix(.62,1.122,door)));
    float splash = 1.-smoothstep(.035,.34,foot+.21*(value-.94));
    float grain = smoothstep(.61,1.33,value);
    float abraded = .58*upright+.52*exposed+.58*splash+.31*handling
      +.42*grain+.49*(flow-.28)+.18*vSalt.x;
    float strip = smoothstep(.94,1.11,abraded);
    vec3 bare = vec3(.205,.112,.052)*clamp(value,.36,1.45);
    diffuseColor.rgb = mix(diffuseColor.rgb,bare,strip*closeUp*.84);
    diffuseColor.rgb *= 1.+closeUp*(.19*handling*grain-.33*splash*(1.-grain));
    finishHeight -= .0006*strip;
    finishRoughness += .12*strip-.12*handling;
  }
`;

// Each facing and dye is batched. Preserve the original standard shader,
// including all of the stock's light, normal and roughness inputs.
export function shopFinishes(mats) {
  const finishes = new Map();
  return (stock, side = 0) => {
    const base = typeof stock === 'string' ? mats[stock] : stock;
    const key = `${base.id}/${side}`;
    if (finishes.has(key)) return finishes.get(key);
    const material = base.clone();
    const prepareStock = base.onBeforeCompile;
    const cacheKey = base.customProgramCacheKey();
    material.customProgramCacheKey = () => cacheKey + (side ? '/shop-wall' : '/shop-board');
    material.onBeforeCompile = (shader, renderer) => {
      prepareStock.call(base, shader, renderer);
      if (side) {
        shader.uniforms.shopSide = { value: side };
        shader.vertexShader = exposure + shader.vertexShader.replace('#include <project_vertex>', `
          vSpray = sprayAt(instanceMatrix[3].xz,normalize(mat3(instanceMatrix)*normal));
          #include <project_vertex>
        `);
        shader.fragmentShader = limework + 'uniform float shopSide;\n' + shader.fragmentShader;
      }
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>', (side ? shopWall : shopBoard) + '#include <color_fragment>',
      );
    };
    finishes.set(key, material);
    // Include each in the existing lamplight material set.
    Object.assign(mats, { [`shopFinish${finishes.size}`]: material });
    return material;
  };
}
