import { swellPhase, waveSurface } from './surf.js';

// Share the sea clock, crest and rebound. Only nearby intertidal stone
// evaluates the wave field. The mirror and the dry rampart skip it.
export const swash = `
  uniform bool shoreDetail;
  uniform float time;
  uniform sampler2D reefRelief;
  ${swellPhase}
  ${waveSurface}
`;

export const runnels = `
  if (shoreDetail && cameraPosition.y > .0 && y > -.61) {
    float closeStone = 1.-smoothstep(7.,28.,length(vViewPosition));
    if (closeStone > .0) {
      // Pore-scale relief from a second sandstone scan, in metres. Anchor
      // knots of salt and olive growth in its fissures, clear of fresh cuts.
      vec2 pores = mat2(.79,.19,-.19,.79)*vRampart+.082*stain.rg;
      vec3 fissure = texture2D(reefRelief,pores).xyz*2.-1.;
      float pigment = texture2D(trim,pores).g;
      float mineral = smoothstep(.12,.41,pigment);
      float algae = (1.-mineral)*(.18+.76*moss)*smoothstep(.09,.32,drip);
      diffuseColor.rgb *= 1.+closeStone*clamp((pigment-.342)*2.56,-.58,.39);
      diffuseColor.rgb *= 1.-closeStone*algae*vec3(.37,.09,.42);
      eroded += closeStone*(.71-.29*wet)*fissure.xy;
    }
  }
  if (shoreDetail && y > -.61 && y < 2.25 && cameraPosition.y > .0) {
    vec3 wave;
    vec2 slope;
    waveSurface(vShore, wave, slope);
    float phase = incoming(vShore,time);
    float age = mod(phase+.24,6.2831853)/1.927;
    float exposedFace = smoothstep(6359.,6366.,vShore.y) *
      max(smoothstep(143.,153.,abs(vShore.x)),smoothstep(6451.,6462.,vShore.y));
    float force = smoothstep(.14,.92,packet(vShore,time-age))*exposedFace;
    float surge = smoothstep(.0,.29,age)*(1.-smoothstep(.38,.99+force*.59,age));
    float glaze = smoothstep(.0,.44,age)*(1.-smoothstep(.51,3.12,age));
    float grain = texture2D(lime,vRampart*vec2(1.54,3.18)+.17*drip).r;
    vec2 streakUV = vRampart*vec2(2.91,.176)+.035*vec2(grain,drip);
    float channels = texture2D(lime,streakUV).g;
    float streak = smoothstep(.25,.47,channels+.12*crust.r);
    float residue = .86*(grain-.22)+.31*(drip-.21)+.41*(channels-.23);
    float rise = exposedFace*(.29+.88*force)*(.71+.85*drip+.49*streak);
    float waterline = wave.y + dot(slope,wave.xz) - y + .11*(grain-.23);
    float fresh = waterline + rise*surge + .075 + .045*streak;
    float trail = rise*glaze + .28 + .42*streak + residue - y;
    float film = smoothstep(-.07,.027,fresh);
    float dampStone = max(film,smoothstep(-.13,.04,trail)*(.51+.34*streak));
    float scale = detail * (1.-smoothstep(1.72,2.25,y));
    float beads = smoothstep(.16,.52,grain+.27*channels);
    float retreat = scale*(1.-smoothstep(.002,.041,abs(fresh)))*beads;
    // Salt clings to the high edge. In sheltered pores the green growth
    // survives between waves. Smooth film covers only the submerged tips.
    float lichen = smoothstep(.23,.48,crust.r+.54*channels)*moss;
    diffuseColor.rgb *= mix(vec3(1.),vec3(.53,.69,.56),scale*lichen);
    diffuseColor.rgb *= 1.-scale*dampStone*vec3(.49,.42,.35);
    diffuseColor.rgb += vec3(.105,.135,.116)*retreat;
    wetGloss += scale*(.20*dampStone+.089*film+.053*streak*wet);
    eroded = eroded*(1.-scale*film*.49)+scale*vec2(.65*(grain-.22),.27*(channels-.21))
      +vec2(0.,retreat*sign(fresh)*.61);
  }
`;
