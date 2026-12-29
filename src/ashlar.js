// Horizontal mortar beds in the 1024px white sandstone scan, measured from
// its lower edge. The end of the final bed wraps to the start of the first.
export const bonds = [-4, 81, 171, 261, 347, 435, 516, 629, 742, 835, 940, 1020];

// Recut the scan along actual joints. Keep the V coordinates within one bed,
// and change each course's U scale and phase. Sampling both maps with the
// original gradients avoids a blurry mip stripe at the boundary of two rows.
export const ashlarCourses = `
  vec3 laidStone(vec2 tileUV, vec2 pixel) {
    const float beds[12] = float[12](${bonds.map((y) => y.toFixed(1)).join(', ')});
    float cut = tileUV.y*11.;
    float row = floor(cut);
    vec3 randomCourse = fract(vec3(row)*vec3(.1031,.1030,.0973));
    randomCourse += dot(randomCourse,randomCourse.yzx+33.33);
    vec3 block = fract((randomCourse.xxy+randomCourse.yzz)*randomCourse.zyx);
    // The stride is coprime with 11. Jitter by at most three beds so adjacent
    // rows never pick the same chipped block profile, even across a repeat.
    int i = int(mod(row*7. + floor(block.z*4.),11.));
    float y = mix(beds[i],beds[i+1],fract(cut))*(1./1024.);
    float s = tileUV.x*(.81+.37*block.x)+block.y;
    float x = s+.062*sin(3.54*s+block.x*6.28)+.046*sin(1.66*s+block.y*6.28);
    float joint = abs(fract(cut)-.5);
    float recess = smoothstep(.435,.495,joint)*(1.-smoothstep(.002,.026,pixel.y));
    return vec3(x,y,1.-.32*recess);
  }
`;

// The depth of the wash on each side of the sill depends on the condition
// of the lime at that spot. The profile ends before the adjacent bay.
export const sillWash = `
  float sillStreak(vec2 relative, float lintelWidth, float wet, float grain) {
    float down = max(0., -relative.y);
    float reach = .57+1.31*wet;
    float fromEnd = abs(relative.x)-lintelWidth;
    float trace = abs(fromEnd + (grain-.25)*.18 + .028*down);
    float mark = 1.-smoothstep(.008,.072+.046*down+.067*wet,trace);
    return mark * smoothstep(.0,.085,down)*(1.-smoothstep(.12,reach,down));
  }
`;
