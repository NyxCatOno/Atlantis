// 從相機正下方的地形三角面求高度。岸線與入海口按實際渲染的頂點計算，
// 避免下降時被半徑限制拖回市區，亦避免穿入陡峭的山坡。
export function landscapeHeight(geometry) {
  const { innerRadius,outerRadius,thetaSegments,phiSegments } = geometry.parameters;
  const stride = thetaSegments+1;
  const { position } = geometry.attributes;
  function triangle(x,z,a,b,c) {
    const px = position.getX(a);
    const pz = position.getZ(a);
    const ux = position.getX(b)-px;
    const uz = position.getZ(b)-pz;
    const vx = position.getX(c)-px;
    const vz = position.getZ(c)-pz;
    const det = ux*vz-uz*vx;
    const s = ((x-px)*vz-(z-pz)*vx)/det;
    const t = (ux*(z-pz)-uz*(x-px))/det;
    if (s < -1e-6 || t < -1e-6 || s+t > 1.000001) return null;
    return (1-s-t)*position.getY(a)+s*position.getY(b)+t*position.getY(c);
  }

  return (x,z) => {
    if (z > 0 && Math.abs(x) < 25) return 0;
    const d = Math.hypot(x,z);
    const row = Math.floor((d-innerRadius)*phiSegments/(outerRadius-innerRadius));
    const arc = Math.atan2(-z,x)/(2*Math.PI);
    const column = Math.floor((arc-Math.floor(arc))*thetaSegments);
    // 地表為多邊形，弦內頂點的半徑略小。運河兩側另有三列頂點曾沿堤岸挪動。
    for (let j = Math.max(0,row); j <= Math.min(phiSegments-1,row+1); j += 1) {
      for (const offset of [0,-1,1,-2,2,-3,3]) {
        const k = (column+offset+thetaSegments)%thetaSegments;
        const a = j*stride+k;
        const h = triangle(x,z,a,a+stride,a+1) ?? triangle(x,z,a+stride,a+stride+1,a+1);
        if (h !== null) return h;
      }
    }
    return 0;
  };
}

export function flightFloor(position, walk, terrain) {
  const radius = Math.hypot(position.x,position.z);
  if (radius>8100) {
    position.x *= 8100/radius;
    position.z *= 8100/radius;
  }
  const { x,y,z } = position;
  if (radius >= 1760) return Math.max(.99,terrain(x,z)+1.26);
  const channel = z>231 && Math.abs(x)<6 && y<10;
  return channel ? .65 : walk.floor(x,z)-1.1;
}
