// 觀眾、遠景行人與深度圖共用相同相位和步幅。
export default `
  float phase = footstep.y < 0. ? dot(instanceMatrix[3].xz, vec2(1.32,8.46)) : footstep.x;
  float lift = smoothstep(.74,1.64,position.y);
  if (footstep.y < 0.) {
    transformed.x += .048*lift*sin(phase + applause*1.41);
    transformed.z += .053*lift*cos(phase*4. + applause*1.235);
    if (position.z > .2 && position.y > .89) {
      float cheer = sin(applause * 2.9 + phase) * sin(phase * 13.);
      transformed.y += .22*cheer*(position.z-.2)*5.;
    }
  } else {
    float side = smoothstep(-.085, .085, position.x) * 2. - 1.;
    float stride = side * cos(phase) * footstep.y;
    transformed.x += lift * (.021*sin(phase)*footstep.y
      + .018*sin(phase + applause*1.16)*(1.-footstep.y));
    transformed.z += stride * (.274*(1.-smoothstep(.02,.93,position.y))
      -.135*smoothstep(.166,.25,abs(position.x))*lift);
    transformed.y -= lift * .022*cos(phase*2.)*footstep.y;
    transformed.y += .066*max(0.,-side*sin(phase))*footstep.y*(1.-lift);
  }
`;
