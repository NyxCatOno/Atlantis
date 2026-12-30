// 以 y = 0 反射後的光心測試整張反射圖。水波、船尾流僅平移取樣位置，
// 不會令同一光心的射線穿過實心岸壁。只對原有可剔除的固定物件使用。
function slice(out, eye, min, max, height) {
  const near = (eye.y + height) / (eye.y + max.y);
  const far = (eye.y + height) / (eye.y + min.y);
  out.left = eye.x + (min.x - eye.x) * (min.x < eye.x ? far : near);
  out.right = eye.x + (max.x - eye.x) * (max.x > eye.x ? far : near);
  out.back = eye.z + (min.z - eye.z) * (min.z < eye.z ? far : near);
  out.front = eye.z + (max.z - eye.z) * (max.z > eye.z ? far : near);
}

function boundRadius(rect) {
  const x = Math.max(0, rect.left, -rect.right);
  const z = Math.max(0, rect.back, -rect.front);
  const u = Math.max(Math.abs(rect.left), Math.abs(rect.right));
  const v = Math.max(Math.abs(rect.back), Math.abs(rect.front));
  rect.minR = x * x + z * z;
  rect.maxR = u * u + v * v;
}

// land.js 的整圈 foundation 從 -3 到 12 m。反射的近裁切面在水線，
// 僅用 0.3 到 11.7 m 區間。半徑內縮留給石壁的厚度、圓弧分段與浮點誤差。
function crosses(a, b, r) {
  return a.minR > (r + 1) ** 2 && b.maxR < (r - 1) ** 2;
}

export default function mirrorWalls(eye) {
  const low = {};
  const high = {};
  return ({ min, max }) => {
    if (min.y <= 1 || eye.y < 4) return false;
    // palace.js 每層實心臺基為高 8.8 m 的封閉石塊。上下各留 0.2 m，平面留 1 m。
    if (min.y > 12.9) {
      slice(high, eye, min, max, 12.6);
      if (high.left > -153 && high.right < 153 && high.back > -157 && high.front < 161) return true;
    }
    // 光心很遠時，光線可從第一層外掠入上層。從各層頂面稍下方再切一次。
    if (min.y > 20.9) {
      slice(high, eye, min, max, 20.6);
      if (high.left > -153 && high.right < 153 && high.back > -157 && high.front < 161) return true;
    }
    if (min.y > 29.9) {
      slice(high, eye, min, max, 29.6);
      if (high.left > -118 && high.right < 118 && high.back > -137 && high.front < 125) return true;
    }
    if (min.y > 38.9) {
      slice(high, eye, min, max, 38.6);
      if (high.left > -83 && high.right < 83 && high.back > -98 && high.front < 89) return true;
    }
    if (min.y > 47.9) {
      slice(high, eye, min, max, 47.6);
      if (high.left > -54 && high.right < 54 && high.back > -93 && high.front < 54) return true;
    }
    slice(low, eye, min, max, .3);
    slice(high, eye, min, max, Math.min(11.7, min.y - .3));
    // land.js 兩側運河石岸為 x 絕對值 25 至 28 的箱體。兩個截面均須
    // 留在石岸長度內，且全部射線都從水線上方穿入同一面牆。
    if (low.back > 1351 && high.back > 1351 && low.front < 6349 && high.front < 6349
      && ((low.right < 24.8 && high.left > 25.2) || (low.left > 28.2 && high.right < 27.8)
        || (low.left > -24.8 && high.right < -25.2) || (low.right < -28.2 && high.left > -27.8))) return true;
    // 射線在岸牆有效高度間若可能穿過南側航道或橋孔，整件保留。
    if (Math.max(low.front, high.front) >= 0 && Math.min(low.left, high.left) <= 26
      && Math.max(low.right, high.right) >= -26) return false;
    boundRadius(low);
    boundRadius(high);
    // 牆面只朝向水道。外向牆由外往內穿越，內向牆則由內往外。
    return crosses(low, high, 250) || crosses(low, high, 550) || crosses(low, high, 1050)
      || crosses(high, low, 350) || crosses(high, low, 750) || crosses(high, low, 1350);
  };
}
