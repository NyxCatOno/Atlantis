import * as THREE from 'three';
import seeded from './seeded.js';
import { weatherSlip } from './texturePixels.js';
import { takeTexture } from './textureBake.js';
import { burnish, earthenware, seeds, weave } from './marketFinish.js';

const TAU = 2 * Math.PI;

// 手繪陶衣共用一張圖集。圖樣以器身周長和陶輪高度展開，瓶口內壁另行上釉。
export function paintSlip() {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 2048;
  const pen = canvas.getContext('2d');
  const rng = seeded(28231);
  const pigments = [
    ['#dc915a', '#311e16', '#f5d09a'],
    ['#efc78d', '#48221b', '#a4442c'],
    ['#214946', '#d0a468', '#142b2c'],
    ['#ad5638', '#361e19', '#ffddac'],
  ];
  pigments.forEach(([base, ink, trim], j) => {
    pen.save();
    pen.translate(0, j * 512);
    pen.fillStyle = base;
    pen.fillRect(0, 0, 1536, 512);
    const line = (y, h, color = ink) => {
      pen.fillStyle = color;
      pen.fillRect(0, y, 1536, h);
    };
    const draw = (x, y, width, color, points) => {
      pen.strokeStyle = color;
      pen.lineWidth = width;
      pen.lineCap = 'round';
      pen.beginPath();
      points.forEach(([a, b]) => pen.lineTo(x + a, y + b));
      pen.stroke();
    };
    line(17, 126);
    line(107, 5, trim);
    line(142, 4);
    line(161, 4);
    line(184, 3);
    line(365, 3);
    line(371, 6, trim);
    line(382, 3);
    line(401, 7);
    line(421, 2);
    line(457, 42);
    line(470, 3, trim);
    if (j !== 3) {
      line(208, 15);
      line(229, 5);
      line(337, 8);
      line(350, 7);
      line(211, 3, trim);
    }
    // 肩部窄帶的筆尖逐筆收細，留出燒成後深淺不均的底色。
    for (let i = 0; i < 48; i += 1) {
      const x = i * 32;
      const y = 173 + Math.sin(i * 1.9);
      const h = 5 + rng() * 2;
      pen.fillStyle = i % 2 ? ink : trim;
      pen.beginPath();
      pen.moveTo(x + 2,y + h);
      pen.quadraticCurveTo(x + 11,y - h * 1.9,x + 30,y - h);
      pen.quadraticCurveTo(x + 19,y + h * 1.4,x + 2,y + h);
      pen.fill();
    }
    for (let n = -1; n <= 24; n += 1) {
      const x = n * 64;
      if (j === 0 && n % 2 === 0) {
        const curve = [];
        for (let s = 0; s < 110; s += 1) {
          const r = 3 + s * 0.395;
          const angle = s * 0.107;
          curve.push([r * Math.sin(angle) * 1.28, r * Math.cos(angle)]);
        }
        draw(x, 286, 9, ink, curve);
        draw(x, 285, 1.8, trim, curve);
        draw(x, 286, 7, ink, [[-46, 28], [-81, -25], [-96, -27]]);
      } else if (j === 1) {
        draw(x, 248, 7, ink, [[0, 69], [32, 1], [64, 69]]);
        draw(x, 274, 4, trim, [[11, 51], [32, 1], [53, 51]]);
        draw(x, 310, 10, ink, [[32, 0], [32, 5]]);
      } else if (j === 2) {
        draw(x, 250, 5, ink, [[0, 34], [32, 0], [64, 34], [32, 74], [0, 34]]);
        draw(x, 286, 14, ink, [[32, 0], [32, 2]]);
      } else if (j === 3) {
        draw(x, 214, 5, ink, [[0, 131], [28, 8], [37, 8], [64, 131]]);
        draw(x, 278, 12, trim, [[32, 18], [32, 70]]);
      }
    }
    // 將第二組主紋收進圖集上緣，與原來的頸肩和足圈自由搭配。
    line(0, 73, base);
    line(4, 3);
    line(66, 2);
    for (let n = -1; n <= 16; n += 1) {
      const x = 96 * n;
      const y = 36 + 2 * rng();
      if (j === 0) {
        draw(x, y, 6, ink, [[0, 16], [18, -14], [38, 16], [66, -15], [96, 16]]);
        draw(x + 35, y, 5, trim, [[0, -12], [6, -5], [12, -12]]);
      } else if (j === 1) {
        draw(x, y, 4, ink, [[0, -18], [15, 18], [80, 18], [96, -18]]);
        for (let k = -2; k <= 2; k += 1) {
          pen.beginPath();
          pen.ellipse(x + 48 + k * 10, y - 4 + k * k, 4, 18 - k * k,
            k * .37, 0, TAU);
          pen.fillStyle = k % 2 ? trim : ink;
          pen.fill();
        }
      } else if (j === 2) {
        draw(x, y, 4, ink, [[0, 19], [77, 19], [77, -17], [24, -17], [24, 1], [49, 1]]);
        draw(x, y, 3, ink, [[-13, -19], [0, -19], [0, 19]]);
      } else {
        draw(x, y, 5, ink, [[0, 13], [30, -8], [62, -8], [96, 13]]);
        for (let k = 0; k < 8; k += 1) {
          const a = k * TAU / 8;
          draw(x, y, 5, trim, [[7 * Math.sin(a), 7 * Math.cos(a)],
            [19 * Math.sin(a), 19 * Math.cos(a)]]);
        }
      }
    }
    pen.restore();
  });
  const data = pen.getImageData(0, 0, canvas.width, canvas.height);
  return { canvas, data, seed: rng.state() };
}

function slip(stock) {
  let canvas = takeTexture('slip');
  if (!canvas) {
    const brush = paintSlip();
    canvas = brush.canvas;
    canvas.getContext('2d').putImageData(weatherSlip(brush.data, brush.seed), 0, 0);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 6;
  map.wrapS = THREE.RepeatWrapping;
  return burnish(map, stock);
}

// 壓扁與拉長器身的同時保留足圈、唇緣與提耳的厚度。
function pottery(lathe, curved, stock) {
  const profiles = [
    [[0.109, 0.08], [0.15, 0.18], [0.252, 0.43], [0.29, 0.58], [0.286, 0.637],
      [0.261, 0.698], [0.205, 0.75], [0.115, 0.79], [0.091, 0.838]],
    [[0.133, 0.08], [0.2, 0.17], [0.269, 0.27], [0.29, 0.425], [0.287, 0.49],
      [0.257, 0.603], [0.178, 0.71], [0.122, 0.734], [0.097, 0.807]],
    [[0.138, 0.08], [0.189, 0.14], [0.251, 0.282], [0.272, 0.445], [0.275, 0.535],
      [0.244, 0.635], [0.149, 0.692], [0.109, 0.74], [0.084, 0.84]],
    [[0.126, 0.08], [0.151, 0.166], [0.207, 0.408], [0.245, 0.59], [0.246, 0.638],
      [0.233, 0.714], [0.201, 0.749], [0.123, 0.792], [0.094, 0.821]],
  ];
  const glaze = slip(stock);
  const pots = profiles.map((belly, row) => {
    const curve = new THREE.SplineCurve(belly.map(([r,y]) => new THREE.Vector2(r,y)));
    const shoulder = curve.getPoints(21).map((p) => [p.x,p.y]);
    const profile = [
      [0, 0], [0.143, 0], [0.148, 0.016], [0.147, 0.043], [0.129, 0.056],
      ...shoulder, [0.09, 0.889], [0.103, 0.937], [0.131, 0.94], [0.139, 0.963],
      [0.135, 0.986], [0.125, 1], [0.092, 1], [0.08, 0.987], [0.066, 0.9],
      [0.074, 0.799], [0.177, 0.675], [0.211, 0.601], [0.227, 0.501], [0, 0.34],
    ];
    const body = lathe(profile, 72);
    body.userData.footRadius = profile[1][0];
    const { uv, position } = body.attributes;
    for (let i = 0; i < position.count; i += 1) {
      const a = uv.getX(i) * TAU;
      const k = i % profile.length;
      const y = position.getY(i);
      const r = profile[k][0] * (1 + 0.011 * Math.sin(3 * a + y * 2.27 + row));
      const uneven = Math.sin(a * 2.0 + y * 5.04) * 0.002 + Math.cos(a * 7) * 0.001;
      const v = k > profile.length - 8 ? .171 : 0.961 - y * 0.77 + uneven;
      uv.setY(i, 1 - (row + v) / 4);
      position.setXYZ(i, Math.sin(a) * r, y + uneven * y * 0.71, Math.cos(a) * r);
    }
    const lowProfile = [
      [0, 0], [0.148, 0.016], belly[0], belly[2], belly[4], belly[6], belly[8],
      [0.135, 0.986], [0.092, 1], [0.074, 0.799], [0, 0.5],
    ];
    const low = lathe(lowProfile, 18);
    const lowUv = low.attributes.uv;
    const lowPos = low.attributes.position;
    for (let i = 0; i < lowPos.count; i += 1) {
      const k = i % lowProfile.length;
      const y = lowPos.getY(i);
      const v = k > lowProfile.length - 3 ? .171 : 0.961 - y * 0.77;
      lowUv.setY(i, 1 - (row + v) / 4);
    }
    body.userData.distant = low;
    body.userData.detailDistance = 140;
    return body;
  });
  const handles = profiles.map((belly, row) => {
    const [x,y] = belly[4];
    const grip = curved([[0.078,0.897,0],[.162,.927,.003],[.264,.864,0],
      [x+.027,y+.069,-.005],[x-.024,y+.019,0]], .0225, 24, 12);
    const { uv, position } = grip.attributes;
    for (let i = 0; i < position.count; i += 1) {
      const t = uv.getX(i);
      const v = row === 1 || row === 3 ? .159 : .297;
      uv.setXY(i, t * .27, 1 - (row + v + uv.getY(i) * .026) / 4);
    }
    grip.userData.detailDistance = 42;
    return grip;
  });
  return { pots, handles, glaze };
}

// 經緯篾條上下交錯。以同一份高度場生成纖維的明暗與凹凸。
function wicker(stock) {
  const width = 512;
  const sheet = document.createElement('canvas');
  sheet.width = width;
  sheet.height = width;
  const pen = sheet.getContext('2d');
  const data = pen.createImageData(width, width);
  const rng = seeded(974);
  for (let j = 0; j < width; j += 1) {
    const shade = 0.97 + rng() * 0.06;
    for (let i = 0; i < width; i += 1) {
      const u = (i / width) * 10 + 0.04 * Math.cos(j * 0.062);
      const v = (j / width) * 30 + 0.098 * Math.cos(i * 0.049);
      const x = u - Math.floor(u);
      const y = v - Math.floor(v);
      const tall = x < 0.23 && (Math.floor(u) + Math.floor(v)) % 2;
      const across = tall ? x / 0.23 : y;
      const hollow = Math.pow(Math.sin(across * Math.PI), 0.28);
      const shine = 0.95 + 0.14 * Math.sin(across * 2 * Math.PI);
      const wave = 0.81 + Math.cos(u * Math.PI + Math.floor(v) * Math.PI) * 0.18;
      const value = 218 * (0.16 + 0.84 * hollow) * shine * (tall ? 0.93 : wave)
        * (shade + rng() * 0.23 - 0.1);
      const k = 4 * (j * width + i);
      data.data[k] = value;
      data.data[k + 1] = value * 0.76;
      data.data[k + 2] = value * (tall ? 0.47 : 0.43);
      data.data[k + 3] = 255;
    }
  }
  pen.putImageData(data, 0, 0);
  const map = new THREE.CanvasTexture(sheet);
  map.wrapS = THREE.RepeatWrapping;
  map.repeat.x = 4;
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;
  return weave(map, stock);
}

function produce(kind) {
  const rng = seeded(2787 + kind * 5329);
  const grains = new THREE.BufferGeometry();
  const verts = [];
  const faces = [];
  const colors = [];
  const uv = [];
  const [count, width, length, height] = [
    [462,.012,.021,.011], [545,.014,.015,.008], [266,.018,.025,.017], [364,.016,.018,.015],
  ][kind];
  const sides = 6;
  for (let i = 0; i < count; i += 1) {
    // 取樣點稍微錯開，靠近籃壁的穀物隨堆積曲面下沉。
    const radius = Math.max(0, Math.sqrt(i / count)*.31 + (rng()-.5)*.012);
    const angle = i * 2.39996 + .072 * rng() + .069 * Math.sin(24 * radius);
    const x = Math.sin(angle) * radius;
    const z = Math.cos(angle) * radius;
    const pile = .431 + .161 * Math.sqrt(1 - (radius / .328) ** 2);
    const y = pile + height * (.53 * rng() + .15 * Math.cos(x*33 + z*24));
    const turn = rng() * TAU;
    const size = .77 + .52 * rng();
    const tone = (.71 + rng() * .51) * (1 - 2.38 * radius * radius);
    const hue = .83 + rng() * .27;
    const base = verts.length / 3;
    function point(u, v, h) {
      const grain = tone * (.78 + .32 * h);
      const a = u * width * size * (1 + .14 * v);
      const b = v * length * size;
      verts.push(x + a * Math.cos(turn) + b * Math.sin(turn),
        y + height * size * (h + v * .27)
          - .131 * (x * (a * Math.cos(turn) + b * Math.sin(turn))
            + z * (b * Math.cos(turn) - a * Math.sin(turn))) / Math.max(.059, pile - .431),
        z + b * Math.cos(turn) - a * Math.sin(turn));
      colors.push(grain, grain * hue, grain * .83);
      uv.push(u,v);
    }
    for (let j = 0; j < sides; j += 1) {
      const u = Math.sin(j * TAU / sides);
      const v = Math.cos(j * TAU / sides);
      point(u * .71,v * .67,-.84);
      point(u,v,.18);
      point(u * .64,v * .72,.78);
      const k = base + j * 3;
      const next = base + ((j + 1) % sides) * 3;
      faces.push(k,next,k+1,k+1,next,next+1, k+1,next+1,k+2,k+2,next+1,next+2,
        k+2,next+2,base + sides*3);
    }
    point(0,0,1);
  }
  grains.setIndex(faces);
  grains.setAttribute('position', new THREE.Float32BufferAttribute(verts,3));
  grains.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  grains.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  grains.computeVertexNormals();
  grains.userData.detailDistance = 23;
  return grains;
}

// 一疊手折織物由四塊曲面構成。前方的迴折留著織邊和捲口。
function folded(low = false) {
  const geo = low ? new THREE.BoxGeometry(1, 1, 1, 2, 1, 2) : new THREE.BoxGeometry(1, 1, 1, 18, 8, 14);
  const { position, normal, uv } = geo.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const seam = Math.sin(x * 19 + z * 12);
    const body = 0.5 - Math.abs(y);
    const lump = Math.sin(x * 8 - z * 2) * 0.047 + seam * 0.034;
    const edgeX = THREE.MathUtils.smoothstep(Math.abs(x), .407, .5);
    const edgeZ = THREE.MathUtils.smoothstep(Math.abs(z), .42, .5);
    const fold = 1 - Math.sqrt(1 - 4 * y * y);
    const turn = .5 * (edgeX + edgeZ);
    const selvedge = 1 - .04 * fold - .032 * edgeZ + .008 * Math.sin(z*13+y*2);
    position.setXYZ(i, x * selvedge, (y + lump*.58) * (1 - .053*turn),
      z * (1 - .052*fold - .035*edgeX) + seam*.004);
    // 從布面延伸過折邊，不把整幅印花壓進四公分的側面。
    if (Math.abs(normal.getY(i)) < .5) {
      const along = Math.abs(normal.getX(i)) > .5 ? z : x;
      uv.setXY(i, .5 + along, .958 + .066*y + body*.013);
    }
  }
  geo.computeVertexNormals();
  if (!low) {
    geo.userData.distant = folded(true);
    geo.userData.detailDistance = 120;
  }
  return geo;
}

function flutedDish(lathe, segments = 128) {
  const fullProfile = [
    [0,.009],[.062,.009],[.065,0],[.075,0],[.079,.002],[.081,.009],
    [.079,.014],[.071,.018],[.06,.021],[.057,.026],[.059,.031],
    [.066,.035],[.094,.045],[.122,.058],[.136,.068],[.147,.079],
    [.155,.092],[.159,.109],[.161,.128],[.161,.137],[.163,.141],
    [.166,.143],[.167,.145],[.166,.148],[.163,.15],[.157,.15],
    [.154,.148],[.153,.145],[.151,.131],[.149,.116],[.145,.101],
    [.137,.089],[.125,.079],[.107,.069],[.084,.061],[.068,.057],
    [.047,.054],[.024,.053],[0,.053],
  ];
  const profile = segments > 48 ? fullProfile : [
    [0,.009],[.075,0],[.081,.009],[.057,.026],[.094,.045],[.136,.068],
    [.159,.109],[.167,.145],[.157,.15],[.145,.101],[.107,.069],[.047,.054],[0,.053],
  ];
  const geo = lathe(profile, segments);
  const { uv, position, normal } = geo.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const a = uv.getX(i) * TAU;
    const y = position.getY(i);
    const radius = profile[i % profile.length][0];
    const flute = Math.cos(16 * a + .11 * Math.sin(5 * a));
    const lift = THREE.MathUtils.smoothstep(y, .03, .132);
    const deviation = .003 * Math.sin(3 * a - 12 * y) + .012 * flute;
    const r = radius * (1 + lift * deviation);
    position.setXYZ(i, r * Math.sin(a), y + lift * (.001 * Math.sin(3 * a) + .0006 * flute),
      r * Math.cos(a));
  }
  geo.computeVertexNormals();
  // 將陶輪起訖兩側的切線接起來，避免亮釉被一條直線截斷。
  const n = new THREE.Vector3();
  const other = new THREE.Vector3();
  for (let i = 0; i < profile.length; i += 1) {
    const j = segments * profile.length + i;
    n.fromBufferAttribute(normal, i).add(other.fromBufferAttribute(normal, j)).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
    normal.setXYZ(j, n.x, n.y, n.z);
  }
  if (segments > 48) {
    geo.userData.distant = flutedDish(lathe, 20);
    geo.userData.detailDistance = 95;
  }
  geo.userData.footRadius = fullProfile[3][0];
  return geo;
}

export default function craft(lathe, curved, stock) {
  const basketProfile = [[0, 0], [0.253, 0], [0.293, 0.063], [0.352, 0.25],
    [0.374, 0.454], [0.376, 0.529], [0.349, 0.532], [0.337, 0.468],
    [0.321, 0.25], [0.23, 0.041], [0, 0.041]];
  const basket = lathe(basketProfile, 64);
  const { position, uv } = basket.attributes;
  basket.userData.footRadius = .253;
  for (let i = 0; i < position.count; i += 1) {
    const a = uv.getX(i) * TAU;
    uv.setY(i, position.getY(i) * 1.85 + Math.sin(4 * a) * 0.007);
    position.setY(i, position.getY(i) * (1 + 0.016 * Math.cos(3 * a)));
  }
  const lowBasket = lathe(basketProfile, 16);
  const lbUv = lowBasket.attributes.uv;
  const lbPos = lowBasket.attributes.position;
  for (let i = 0; i < lbPos.count; i += 1) lbUv.setY(i, lbPos.getY(i) * 1.85);
  basket.userData.distant = lowBasket;
  basket.userData.detailDistance = 140;
  const food = [0xe7bb78, 0xbb4e29, 0x879447, 0xda8938]
    .map((color, index) => seeds(color, index, stock));
  const grain = food.map((_, i) => produce(i));
  const grip = curved([[.32,.39,-.112],[.395,.443,-.127],[.428,.526,-.121],
    [.446,.588,-.066],[.451,.603,.003],[.441,.583,.078],[.425,.52,.127],
    [.397,.445,.126],[.322,.388,.112]], .0185, 48, 12);
  const ear = grip.attributes;
  for (let i = 0; i < ear.position.count; i += 1) {
    const u = ear.uv.getX(i);
    const v = ear.uv.getY(i);
    const cord = .0017 * Math.cos(TAU*(3*v+13*u)) + .0009 * Math.sin(TAU*22*u);
    ear.position.setXYZ(i, ear.position.getX(i)+cord*ear.normal.getX(i),
      ear.position.getY(i)+cord*ear.normal.getY(i), ear.position.getZ(i)+cord*ear.normal.getZ(i));
    ear.uv.setXY(i, u*.61 + v*.025, v*.1+.34);
  }
  grip.computeVertexNormals();
  grip.userData.detailDistance = 48;
  const binding = new THREE.TorusGeometry(.363,.024,10,208);
  const edge = binding.attributes;
  for (let i = 0; i < edge.position.count; i += 1) {
    const a = edge.uv.getX(i) * TAU;
    const turn = edge.uv.getY(i) * TAU;
    const radius = .024 + .0036 * Math.cos(3 * turn + 51 * a);
    const r = .363 + radius * Math.cos(turn);
    edge.position.setXYZ(i, Math.cos(a) * r, .518 + radius * Math.sin(turn)
      + .008 * Math.sin(3 * a), -Math.sin(a) * r);
    edge.uv.setY(i, .11 * edge.uv.getY(i) + .35);
  }
  binding.computeVertexNormals();
  binding.userData.detailDistance = 56;
  return {
    ...pottery(lathe, curved, stock), stack: folded(), dish: flutedDish(lathe),
    slipware: earthenware(stock),
    basket, grip, binding, food, grain, reed: wicker(stock),
  };
}
