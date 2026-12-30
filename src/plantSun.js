// All parameters are view-space cosines except irradiance, which is
// Three's shadowed sunlight. Reject reflected light and the moon before
// adding the narrow forward-scattering lobe of a translucent leaf.
export default `
  float plantRim(float facing, float behind, float alignment, vec3 irradiance) {
    float daylight = smoothstep(.43,1.28,irradiance.r);
    float backlit = smoothstep(.0,.37,behind) * smoothstep(.16,.9,alignment);
    float grazing = 1. - smoothstep(.07,.94,abs(facing));
    return daylight * backlit * grazing * (.54+.46*alignment);
  }
`;
