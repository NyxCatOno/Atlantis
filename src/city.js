import * as THREE from 'three';
import { harborGround } from './harborGround.js';
import { buildYards, harborLot, lotSize, orchardEdge, plantCommons } from './harborLots.js';
import { buildCourt, courtPlan, loftPlan, setback } from './harborRoofs.js';
import makeFacade, { bayPlan } from './facade.js';
import { streetJoinery } from './joinery.js';
import raceDistrict from './raceDistrict.js';
import buildMarket, { marketWorkshop } from './market.js';
import streetJars from './streetJars.js';
import thresholds from './thresholds.js';
import galleries from './houseGallery.js';
import houseEaves from './houseEaves.js';
import wayside from './wayside.js';
import rooflines from './rooflines.js';
import { quarter as workshopQuarter } from './outerRoofs.js';
import { terracotta } from './eaves.js';
import groves from './groves.js';
import { landUse } from './outerCity.js';
import { streetBed } from './streetBeds.js';

const TAU = 2 * Math.PI;
const ground = 12;

function repeat(count, fn) {
  for (let i = 0; i < count; i += 1) fn(i);
}

function makeRandom(seed) {
  let value = seed;
  return (min = 0, max = 1) => {
    value = (Math.imul(1664525, value) + 1013904223) >>> 0;
    return min + ((value / 4294967296) * (max - min));
  };
}

// 以畫布繪製遠處巷弄窗洞內的陰影。柱廊、屋簷、階梯和棚架均有立體幾何。
function makeFront([stucco, trim, wood, stories, bays, kind], seed, materials) {
  const random = makeRandom(seed);
  const weather = makeRandom(seed + 2309);
  const mason = makeRandom(seed * 619);
  const openings = [];
  const canvas = document.createElement('canvas');
  const width = 768;
  const height = 384;
  canvas.width = width * 1.5;
  canvas.height = height * 1.5;
  const pen = canvas.getContext('2d');
  pen.scale(1.5, 1.5);
  const rect = (color, x, y, w, h) => {
    pen.fillStyle = color;
    pen.fillRect(x, y, w, h);
  };
  const shadow = (x, y, w, h, alpha = 0.45) => {
    const shade = pen.createLinearGradient(x, y, x, y + h);
    shade.addColorStop(0, `rgba(34, 16, 7, ${alpha})`);
    shade.addColorStop(1, 'rgba(34, 16, 7, 0)');
    rect(shade, x, y, w, h);
  };
  const stones = ['#756453', '#887161', '#9a7960', '#947c68', '#ae9279'];
  rect(stucco, 0, 0, width, height);
  rect(trim, 0, 307, width, 30);
  rect(wood, 0, 302, width, 3);
  rect('#e2c093', 0, 310, width, 3);
  rect('#67584b', 0, 334, width, 50);
  repeat(4, (row) => {
    let x = -random(0, 30);
    while (x < width) {
      const size = random(15, 52);
      rect(stones[Math.floor(random(0, stones.length))], x, 334 + (row * 14), size - 0.8, 13.2);
      rect('#ffe7c538', x, 334 + (row * 14), size - 1.4, 1);
      x += size;
    }
  });
  const floorHeight = 344 / stories;
  const cell = width / bays;
  const entrance = Math.floor(random(1, bays - 1));
  const isMarket = stories === 1;
  repeat(stories, (level) => {
    const y0 = level * floorHeight;
    if (level) {
      rect(wood, 0, y0 - 2, width, 6);
      rect(trim, 0, y0 + 5, width, 9);
      shadow(0, y0 + 12, width, 14);
      repeat(30, (i) => rect('#39241b', (i * 26) + 5, y0 + 4, 7, 9));
    }
    const upper = level < stories - 1;
    const gallery = upper && kind === 'gallery';
    const lintel = Math.max(level ? 19 : 36, Math.round(floorHeight * .23));
    if (gallery) {
      // A shared wall plate over a run of broad, deeply shaded openings.
      const head = y0 + lintel;
      const sill = head + Math.round(floorHeight * .527);
      rect(wood, 0, head - 12, width, 9);
      rect(trim, 0, sill + 1, width, 8);
      shadow(0, head - 3, width, sill - head + 5, .69);
    }
    repeat(bays, (column) => {
      const door = level === stories - 1 && column === entrance;
      const plan = door ? { width: .53, height: .82, offset: 0 }
        : bayPlan(kind, upper, column, random(.29, .42), random(.36, .46), mason(-.102, .102));
      const w = Math.round(cell * plan.width);
      const h = Math.round(floorHeight * plan.height);
      const x = Math.round((cell * (column + .5 + plan.offset)) - (w / 2));
      const y = door ? height - h : Math.round(y0 + (gallery ? lintel : floorHeight * plan.drop));
      const bay = {
        door, x: ((x + (w / 2)) / width) - 0.5, y: 1 - ((y + h) / height),
        w: w / width, h: h / height,
        galleryColumn: gallery ? column : null,
        shutter: 0, mullion: false,
      };
      openings.push(bay);
      const casing = door ? 9 : 5;
      rect('#62432b47', x - casing - 3, y - 6, w + (2 * casing) + 6, h + 15);
      rect(trim, x - casing, y - 4, w + (2 * casing), h + 7);
      rect(wood, x - 3, y - 4, w + 6, h + 9);
      rect('#211b18', x, y, w, h);
      rect('#b8a07a', x + w - 5, y + 5, 5, h - 5);
      rect('#d1b88f', x, y + h - 6, w, 6);
      rect('#342a20', x - (casing * 2), y - 10, w + (4 * casing), 10);
      rect('#926449', x - (casing * 2), y - 10, w + (4 * casing), 3);
      if (door) {
        rect('#66412b', x + 5, y + 9, w - 10, h - 10);
        repeat(9, (plank) => {
          const dx = ((w - 10) / 9) * plank;
          rect('#311f1b', x + 5 + dx, y + 9, 1.5, h - 10);
          rect('#ba805343', x + 7 + dx, y + 9, 1, h - 10);
        });
        rect('#271c16', x + ((w / 2) - 1), y + 4, 2, h - 5);
        [0.14, 0.48, 0.85].forEach((v) => {
          rect('#413028', x + 5, y + (h * v), w - 10, 6);
          [0.2, 0.4, 0.6, 0.8].forEach((u) => {
            rect('#b69359', x + (w * u), y + (h * v) + 1, 2, 2);
          });
        });
      } else {
        if (random() > 0.22) {
          const shutterWidth = Math.floor((w - 9) * random(.3, gallery ? .5 : 1));
          bay.shutter = (2 + shutterWidth) / w;
          rect(wood, x + 2, y + 4, shutterWidth, h - 11);
          repeat(8, (i) => rect('#21171380', x + 2, y + 4 + ((h - 11) * i / 8), shutterWidth, 2));
        }
        if (isMarket || random() > 0.55) {
          bay.mullion = true;
          rect(wood, x + (w * 0.47), y, 4, h - 4);
        }
        rect('#ead4b5', x - 10, y + h, w + 20, 4);
        shadow(x - 10, y + h + 4, w + 20, 16, 0.44);
      }
      shadow(x, y, w, h * 0.58, 0.72);
      if (!door) {
        repeat(13, () => {
          const left = weather() < 0.5 ? x - 9 : x + w + 5;
          shadow(left + weather(-4, 5), y + h + 4, weather(0.5, 3.3), weather(6, 47), 0.07);
        });
      }
    });
  });
  rect(trim, 0, 3, width, 25);
  rect('#e5c592', 0, 6, width, 2);
  rect('#e5c592', 0, 24, width, 2);
  repeat(32, (index) => {
    const x = 24 * index;
    pen.strokeStyle = '#ebd5a7';
    pen.lineWidth = 1.8;
    pen.beginPath();
    pen.moveTo(x, 20);
    pen.lineTo(x + 17, 20);
    pen.lineTo(x + 17, 12);
    pen.lineTo(x + 9, 12);
    pen.lineTo(x + 9, 16);
    pen.lineTo(x + 12, 16);
    pen.moveTo(x + 22, 20);
    pen.lineTo(x + 22, 9);
    pen.lineTo(x + 3, 9);
    pen.lineTo(x + 3, 16);
    pen.stroke();
  });
  shadow(0, 0, width, 48, 0.58);
  shadow(0, height, width, -45, 0.48);

  // 簷下水痕、剝落的石灰和窗臺積垢。各立面使用固定的風化種子。
  repeat(67, () => shadow(weather(0, width), 0, weather(2, 17), weather(8, 127), 0.086));
  repeat(95, () => {
    const x = weather(0, width);
    const y = weather() < 0.54 ? weather(264, 340) : weather(0, height);
    const tone = weather() > 0.25 ? '#6b483126' : '#eee1bf25';
    repeat(14, () => {
      rect(tone, x + weather(-6, 6), y + weather(-9, 9), weather(0.3, 2.2), weather(0.2, 3.4));
    });
  });
  const noise = document.createElement('canvas');
  noise.width = 256;
  noise.height = 128;
  const dust = noise.getContext('2d');
  const pixels = dust.createImageData(256, 128);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const gray = random(0, 255);
    pixels.data.set([gray, gray, gray, 255], i);
  }
  dust.putImageData(pixels, 0, 0);
  pen.globalCompositeOperation = 'overlay';
  pen.globalAlpha = 0.09;
  pen.drawImage(noise, 0, 0, width, height);
  pen.globalAlpha = 0.065;
  pen.drawImage(noise, 0, 0, 44, 22, 0, 0, width, height);
  pen.globalAlpha = 0.04;
  pen.drawImage(noise, 28, 43, 18, 8, 0, 0, width, height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return makeFacade(map, openings, stories, bays, materials);
}

// 臨街的木扇、門釘與過樑沿窗洞排布，背街保留較簡單的構造。
function frames(b, facade, width, height, offsetY, offsetZ, crafted = false) {
  const random = makeRandom(Math.trunc((width * 3341) + (height * 271)));
  // Keep bearings within their bay even on the narrow return wall of a shop.
  const bearing = width * .05;
  facade.userData.openings.forEach((bay) => {
    const x = width * bay.x;
    const y = offsetY + height * bay.y;
    const w = width * bay.w;
    const h = height * bay.h;
    if (bay.galleryColumn === 0) {
      b.box('wood', 0, y + h + .055, offsetZ, width, .18, .47);
    } else if (bay.galleryColumn == null) {
      b.box('wood', x, y + h + .055, offsetZ, w + Math.min(bearing, .83), .138, .47);
    }
    if (bay.door) {
      [-1, 1].forEach((sign) => {
        b.box('ashlar', x + sign * ((w / 2) + .109), y + h / 2, offsetZ, .176, h, .24);
      });
      b.box('limestone', x, y + .078, offsetZ + .19, w + .62, .156, .56);
      if (!crafted) {
        b.box('wood', x, y + h * .48, offsetZ, w - .22, .114, .12);
        return;
      }
      // 石腳與彩繪牆裙在門檻處中斷。
      [-1, 1].forEach((s) => {
        const start = x + s * (w / 2 + .2);
        const end = s * width / 2;
        const span = Math.abs(start - end);
        const center = (start + end) / 2;
        const course = Math.min(.86, height * .126);
        b.box('dark', center, course * .48, offsetZ, span, course * .96, .19);
        b.box('ashlar', center, course * .53, offsetZ, span, course * .84, .224);
        b.box('limestone', center, course, offsetZ, span, .06, .278);
        b.box('paint', center, course + .16, offsetZ, span, .244, .124);
        b.box('wood', center, course + .31, offsetZ, span, .046, .157);
      });
      const panels = 2 * Math.max(3, Math.round(w / .49));
      b.box('shadow', x, y + h / 2, offsetZ, w, h, .034);
      repeat(panels, (i) => {
        const center = x + w * ((i + .5) / panels - .5);
        const plankWidth = w / panels - (Math.abs(i - panels / 2 + .5) < 1 ? .019 : .008);
        b.box('wood', center, y + h / 2, offsetZ + random(.046, .059), plankWidth, h, .084);
      });
      [-1, 1].forEach((s) => {
        [.21, .51, .86].forEach((level) => {
          b.box('dark', x + s * w * .25, y + h * level, offsetZ + .125, w * .47, .106, .062);
          [.063, .435].forEach((edge) => {
            b.cyl('bronze', x + s * w * edge, y + h * level, offsetZ + .164,
              .026, .044, .042, 7, 0, Math.PI / 2);
          });
        });
        const grip = Math.min(h * .47, 1.52);
        b.box('bronze', x + s * .17, y + grip, offsetZ + .206, .052, .43, .091);
        [-.205, .205].forEach((rise) => {
          b.box('bronze', x + s * .17, y + grip + rise, offsetZ + .161, .063, .058, .154);
        });
      });
    } else {
      b.box('limestone', x, y - .058, offsetZ, w + Math.min(bearing, .52), .12, .39);
      if (!crafted || w < .55) return;
      const trim = random() < .22 ? 'teal' : 'wood';
      b.box('shadow', x, y + h / 2, offsetZ, w + .035, h, .046);
      [-1, 1].forEach((s) => {
        b.box('wood', x + s * w / 2, y + h / 2, offsetZ + .02, .087, h, .2);
        if (random() < .21) return;
        const angle = random() < .4 ? .02 : random(.48, 1.63);
        const length = (w - .13) / 2;
        b.group(x + s * (w / 2 - .051), y + h / 2, offsetZ + .13, angle * s, () => {
          b.box(trim, -s * length / 2, 0, 0, length, h * .94, .074);
          [-.33, .33].forEach((t) => {
            b.box('wood', -s * length / 2, t * h, .047, length, .076, .054);
          });
          b.box('wood', -s * length / 2, 0, .041, .025, h * .94, .027);
        });
      });
    }
  });
}

// 延伸至牆腳的積塵與磨損，使同一鋪面依街廓呈現不同色澤。
function wornPavement() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const data = ctx.createImageData(128, 128);
  const random = makeRandom(331);
  repeat(128, (j) => {
    repeat(128, (i) => {
      const u = Math.max(0, Math.abs(i - 64) - 41);
      const v = Math.max(0, Math.abs(j - 64) - 41);
      const dist = Math.hypot(u, v);
      const strength = 0.68 * Math.exp(-dist * 0.245) + (0.26 * (1 - (dist / 21)));
      const grain = random(0.72, 1) + Math.sin(j * 0.7 + i * 0.07) * 0.07;
      data.data.set([255, 255, 255, 221 * strength * grain], (128 * j + i) * 4);
    });
  });
  ctx.putImageData(data, 0, 0);
  const material = new THREE.MeshBasicMaterial({
    color: 0x48311e,
    map: new THREE.CanvasTexture(canvas),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const plane = new THREE.PlaneGeometry(1, 1);
  return (b, w, d) => b.add(material, plane, 0, 0.03, 0, 0, -Math.PI / 2, 0, 1.48 * w, 1.48 * d, 1);
}

function makeStreetPalette(materials) {
  return [
    ['#ead8b9', '#953722', '#673b27', 2, 5, 'gallery'],
    ['#dec49e', '#372d29', '#335452', 2, 6, 'pairs'],
    ['#b86142', '#e8cb9d', '#503223', 2, 5, 'stairs'],
    ['#e8d5b8', '#71392d', '#343e4a', 1, 5, 'shop'],
    ['#ccb597', '#963929', '#643a2b', 1, 4, 'warehouse'],
    ['#aa4a33', '#392b27', '#693b27', 1, 4, 'pairs'],
    ['#eadcbe', '#3d5559', '#753f2d', 3, 6, 'warehouse'],
    ['#d1a578', '#753224', '#554335', 3, 6, 'gallery'],
    ['#c9b9a5', '#6f352a', '#493723', 2, 4, 'warehouse'],
    ['#a47752', '#502a1f', '#414541', 1, 3, 'shop'],
    ['#d5baa1', '#334440', '#6b3e2d', 3, 4, 'stairs'],
    ['#af8971', '#704635', '#553b20', 2, 5, 'plain'],
  ].map((palette, i) => makeFront(palette, i + 43, materials));
}

function arena(b) {
  function ribbon(mat, inner, outer, h) {
    const geometry = new THREE.RingGeometry(inner, outer, 768);
    b.add(mat, geometry, 0, ground + h, 0, 0, -Math.PI / 2);
  }
  ribbon('sand', 850, 950, 0.055);
  [850, 950].forEach((r) => {
    ribbon('ashlar', r - 0.8, r + 0.8, 0.1);
    ribbon('limestone', r - 0.4, r + 0.4, 0.13);
  });
  repeat(184, (i) => {
    const angle = (i * TAU) / 184;
    if (i === 0) return;
    [848, 952].forEach((r) => {
      b.group(Math.sin(angle) * r, ground, Math.cos(angle) * r, angle, () => {
        b.box('limestone', 0, 0.24, 0, 1.6, 0.48, 1.6);
        b.cyl('red', 0, 1.42, 0, 0.31, 0.54, 2.1, 8);
        b.cyl('limestone', 0, 2.5, 0, 0.62, 0.58, 0.26, 8);
        b.cyl('bronze', 0, 2.77, 0, 0.23, 0.45, 0.33, 8);
      });
    });
  });
}

function column(b, x, y, z, h, r, color = 'paint', detail = true) {
  b.box('marble', x, y + (r * 0.28), z, r * 2.75, r * 0.56, r * 2.75);
  b.cyl(color, x, y + (h / 2), z, r * 0.93, r * 0.73, h - (r * 0.96), 12);
  b.box('dark', x, y + h - (r * 0.3), z, r * 2.7, r * 0.6, r * 2.7);
  if (detail) {
    b.cyl('bronze', x, y + h - r, z, r * 1.23, r * 0.96, r * 0.84, 16);
    b.cyl('dark', x, y + (r * 0.76), z, r * 0.89, r * 1.12, r * 0.42, 16);
    b.cyl('gold', x, y + h - (r * 1.53), z, r * 0.99, r * 0.99, r * 0.14, 16);
  }
}

function terrace(b, w, d, h, cap = 'paving') {
  b.box('dark', 0, 0.15, 0, w + 0.4, 0.3, d + 0.4);
  b.box('ashlar', 0, h / 2, 0, w, h, d);
  b.box(cap, 0, h - 0.13, 0, w + 0.16, 0.26, d + 0.16);
}

// 柱廊背牆從走廊內部與外部均可見。
function stoa(b, width, depth, height, bays, detail, front) {
  const step = (width - 2) / bays;
  const r = Math.min(0.68, height * 0.065);
  b.box('marble', 0, 0.16, 0, width + 0.7, 0.32, depth + 0.8);
  b.box(front, 0, 0.32 + (height / 2), -depth * 0.36, width - 1, height, depth * 0.26);
  if (detail) frames(b, front, width - 1, height, 0.32, -depth * 0.23);
  repeat(bays + 1, (i) => {
    const x = (i - (bays / 2)) * step;
    column(b, x, 0.32, (depth / 2) - 1, height, r, 'paint', detail);
    if (detail) {
      b.box('limestone', x, 0.32 + (height / 2), -depth * 0.23, r * 1.6, height, r * 1.6);
      b.box('wood', x, height + 0.6, 0, 0.55, 0.55, depth + 1);
    }
  });
  b.box('wood', 0, height + 0.55, (depth / 2) - 1, width, 0.48, 1.5);
  b.box('paint', 0, height + 1, 0, width + 0.2, 0.5, depth);
  b.box('marble', 0, height + 1.38, 0, width + 1.1, 0.33, depth + 1);
  if (detail) terracotta(b, height + 1.62, 0, width + .4, depth + .25, .2);
  else b.box('roof', 0, height + 1.62, 0, width + .4, .2, depth + .25);
  if (detail) {
    b.box('gold', 0, height + 0.84, depth / 2, width + 0.25, 0.075, 0.13);
    repeat((bays * 4) + 1, (i) => {
      const x = ((i * step) / 4) - (width / 2) + 1;
      b.box('bronze', x, height + 1.06, depth / 2, 0.2, 0.24, 0.22);
    });
  }
}

// 浴場分列中央大道兩邊，走道與路面齊平。
function bathCourt(b, fronts, side, water) {
  b.group(side * 46.5, ground, 450, -side * Math.PI / 2, () => {
    b.box('paving', 0, 0.05, 0, 129, 0.1, 52);
    b.group(0, 0.1, 0, 0, () => {
      [-1, 1].forEach((sign) => {
        b.box('dark', 0, 0.015, 25.1 * sign, 128, 0.036, 0.47);
        b.box('bronze', 0, 0.037, 25.1 * sign, 128, 0.02, 0.08);
        b.box('red', 0, 0.014, 24.5 * sign, 128, 0.04, 0.28);
        b.box('dark', sign * 11, 0.015, 17, 0.48, 0.036, 14);
        b.box('red', sign * 11.6, 0.015, 17, 0.28, 0.04, 14);
        b.box('bronze', sign * 11, 0.037, 17, 0.08, 0.02, 14);
      });
      b.cyl('dark', 0, 0.035, 17, 6.05, 6.05, 0.08, 48);
      b.cyl('red', 0, 0.05, 17, 5.71, 5.71, 0.095, 48);
      b.cyl('marble', 0, 0.073, 17, 5, 5, 0.1, 48);
      repeat(16, (i) => {
        const angle = i * Math.PI / 8;
        b.box('gold', 5.34 * Math.sin(angle), 0.104, 17 + 5.34 * Math.cos(angle),
          0.34, 0.032, 0.34, angle + Math.PI / 4);
        b.box(i % 2 === 0 ? 'red' : 'dark', 2.8 * Math.sin(angle), 0.13,
          17 + 2.8 * Math.cos(angle), 0.39, 0.05, i % 2 === 0 ? 3.45 : 1.68, angle);
      });
      b.cyl('bronze', 0, 0.147, 17, 1.4, 1.4, 0.062, 32);
      [-1, 1].forEach((flank) => {
        b.group(39 * flank, 0, -17, 0, () => {
          stoa(b, 42, 12, 6.6, 9, true, fronts[3]);
        });
        b.group(56 * flank, 0, 6, -flank * Math.PI / 2, () => {
          stoa(b, 35, 10, 6.6, 8, true, fronts[4]);
        });
        b.group(38 * flank, 0, 4, 0, () => {
          terrace(b, 18, 25, 0.47, 'marble');
          b.box(water, 0, 0.51, 0, 16, 0.08, 23);
          [-1, 1].forEach((lip) => {
            b.box('teal', lip * 8.28, 0.59, 0, 0.35, 0.25, 23.6);
            b.box('teal', 0, 0.59, lip * 11.72, 16.8, 0.25, 0.35);
            b.box('limestone', lip * 8.62, 0.66, 0, 0.52, 0.41, 24.6);
            b.box('limestone', 0, 0.66, lip * 12.1, 17.6, 0.41, 0.53);
          });
        });
        repeat(4, (i) => {
          const x = flank * (23 + (i * 9));
          b.box('ashlar', x, 0.43, 21, 3.8, 0.86, 3.8);
          b.box('marble', x, 0.88, 21, 4, 0.2, 4);
          b.box('grass', x, 1, 21, 3.72, 0.12, 3.72);
          b.tree(x, 1, 21, 11 + (1.65 * (i % 3)));
        });
        b.tree(flank * 24, 0, 3, 9, 'olive');
        b.tree(flank * 17, 0, -20, 16);
        b.tree(flank * 18.8, 0, -17, 14);
        b.tree(flank * 14, 0, 19, 14);
      });
      b.group(0, 0, -8, 0, () => {
        terrace(b, 31, 25, 2.16, 'marble');
        repeat(12, (i) => {
          const h = 2.16 - (0.18 * i);
          b.box('marble', 0, h / 2, 12.67 + (0.4 * i), 22, h, 0.42);
        });
        b.group(0, 2.16, 0, 0, () => {
          stoa(b, 29.8, 23, 10.8, 6, true, fronts[3]);
        });
        b.box('plaster', 0, 7.4, -5.6, 29, 10.3, 8);
        b.box('dark', 0, 5.95, -1.59, 5.6, 7.6, 0.18);
        b.box('wood', 0, 5.78, -1.45, 5.04, 7.18, 0.2);
        [-1, 1].forEach((flank) => {
          b.box('bronze', flank * 2.74, 6.05, -1.35, 0.29, 7.8, 0.43);
          b.box('red', flank * 14.2, 7.41, -4.1, 0.52, 10.5, 2.2);
          b.box('dark', flank * 8.72, 7.6, -1.49, 7.51, 7.65, 0.29);
          b.box('paint', flank * 8.72, 7.6, -1.32, 7.12, 7.26, 0.13);
          b.cyl('gold', flank * 8.72, 7.6, -1.24, 2.87, 2.87, 0.1, 40, 0, Math.PI / 2);
          b.cyl('teal', flank * 8.72, 7.6, -1.19, 2.63, 2.63, 0.12, 40, 0, Math.PI / 2);
          repeat(8, (i) => {
            const a = i * Math.PI / 4;
            b.box('gold', flank * 8.72 + Math.sin(a) * 1.2, 7.6 + Math.cos(a) * 1.2,
              -1.12, 0.26, 1.92, 0.06, 0, 0, -a);
          });
          b.cyl('gold', flank * 8.72, 7.6, -1.08, 0.42, 0.42, 0.12, 16, 0, Math.PI / 2);
          repeat(3, (i) => {
            column(b, flank * 13.9, 2.48, (i * 4.5) - 4.5, 10.8, 0.68);
          });
        });
        b.box('bronze', 0, 9.91, -1.35, 6.45, 0.47, 0.66);
        b.box('limestone', 0, 15.15, -2.4, 22.1, 1.7, 12.5);
        b.box('tin', 0, 16.14, -2.4, 23, 0.43, 13.4);
        repeat(10, (i) => {
          b.box('shadow', (i - 4.5) * 2.1, 15.12, 3.88, 1.38, 0.84, 0.17);
        });
      });
    });
  });
}

function grandstand(b, fronts, royal) {
  // 看臺沿跑道排列，面向跑道的一側均為局部座標 +Z。
  const tierCount = royal ? 14 : 10;
  const rise = 0.46;
  const height = tierCount * rise;
  const width = 49;
  const stone = royal ? 'marble' : 'limestone';
  repeat(tierCount, (i) => {
    const h = (i + 1) * rise;
    const z = 11 - (i * 0.84);
    b.box(stone, 0, h / 2, z, width, h, 0.84);
    b.box('ashlar', 0, h - 0.07, z + 0.43, width, 0.11, 0.1);
    if (royal) {
      [-16, 0, 16].forEach((x) => {
        b.box('red', x, h + 0.03, z, 2.4, 0.06, 0.83);
        b.box('red', x, h - (rise / 4), z + 0.55, 2.4, rise / 2, 0.42);
      });
    }
  });
  const lip = 11.42 - (tierCount * 0.84);
  b.box('ashlar', 0, height / 2, (lip - 11) / 2, width, height, lip + 11);
  b.box(stone, 0, height, (lip - 11) / 2, width + 0.4, 0.21, lip + 11.1);
  b.group(0, height + 0.08, -5.8, 0, () => {
    stoa(b, width - 1, 9.5, royal ? 8.6 : 5.9, 11, royal, fronts[3]);
  });
  [-1, 1].forEach((sign) => {
    b.box('red', sign * 24, height + 0.58, -4.5, 0.86, 1.16, 11.8);
    b.box(stone, sign * 24, height + 1.26, -4.5, 1.05, 0.23, 12.2);
    if (royal) {
      const x = 22 * sign;
      b.box(stone, x, 0.28, 12.9, 2.4, 0.56, 2.4);
      b.cyl('bronze', x, 4.1, 12.9, 0.45, 0.7, 7.4, 12);
      b.cyl('gold', x, 8, 12.9, 1.08, 0.61, 0.66, 12);
      b.sphere('gold', x, 8.39, 12.9, 0.66, 0.66, 0.66);
    }
  });
}

function landmark(b, fronts, random, detail) {
  const high = random(6, 11);
  const front = fronts[random() > 0.5 ? 4 : 5];
  terrace(b, 26, 21, 1.6);
  b.group(0, 1.58, 0, 0, () => {
    stoa(b, 24, 19, high, 5, detail, front);
  });
  repeat(8, (i) => {
    const h = (i + 1) * 0.2;
    b.box('limestone', 0, h / 2, 13.1 - (i * 0.35), 17, h, 0.36);
  });
  b.box('plaster', 0, high * 0.5 + 1.62, -3, 22.5, high, 11.7);
  b.box('dark', 0, high * 0.4 + 1.62, 2.9, 5, high * 0.8, 0.28);
  b.box('bronze', 0, high * 0.8 + 1.76, 3, 5.9, 0.38, 0.48);
  b.box('limestone', 0, high + 4.1, -1, 17.2, 2.1, 11.1);
  b.box('paint', 0, high + 5, -1, 17.6, 0.32, 11.46);
  b.box(random() < 0.25 ? 'bronze' : 'roof', 0, high + 5.28, -1, 18, 0.24, 11.62);
  if (detail) {
    [-1, 1].forEach((s) => {
      b.cyl('gold', s * 8, high + 6.08, 4, 0.1, 0.42, 1.5);
      column(b, s * 11, 1.9, 4, high, 0.56);
      b.box('bronze', s * 2.4, high * 0.4 + 1.62, 3.1, 0.24, high * 0.8, 0.26);
    });
  }
}

function roofGarden(b, w, d, y, random, detail) {
  const h = random(2.5, 3.2);
  const rw = w * random(0.45, 0.72);
  const rd = d * random(0.36, 0.65);
  const timber = 'wood';
  // 長棚分跨，柱頭和斜撐共同托住兩側橫枋，格柵直接落在縱梁上。
  const bays = Math.ceil(rw / 6.5);
  const beam = y + h;
  const seat = beam + .16;
  repeat(bays + 1, (i) => {
    const x = rw * (i / bays - .5);
    b.box(timber, x, beam, 0, .32, .32, rd + 1);
    [-1, 1].forEach((s) => {
      const z = s * rd / 2;
      b.box(timber, x, y + h / 2, z, .28, h, .28);
      if (detail) {
        const side = i === bays ? -1 : 1;
        b.box(timber, x + side * .4, beam - .8, z, .16, 1.04, .17, 0, 0, -side * Math.PI / 4);
      }
    });
  });
  [-1, 1].forEach((s) => {
    b.box(timber, 0, beam - .29, s * rd / 2, rw + .72, .28, .22);
  });
  if (detail || random() > 0.5) {
    const boards = Math.ceil(rd * 1.25);
    repeat(boards, (i) => {
      const z = (rd * ((i + 0.5) / boards)) - rd / 2;
      b.box(timber, 0, seat + .07, z, rw + 1.25, .14, .36);
    });
  } else {
    b.box('cloth', 0, seat + .06, 0, rw + .9, .12, rd + .7);
  }
}

function shop(b, w, d, random, pot) {
  const width = w * random(0.58, 0.93);
  const z = d / 2;
  const cloth = random() > 0.37 ? 'indigo' : 'cloth';
  const h = random(3.35, 3.86);
  b.box('wood', 0, h, z + 4.25, width + 0.38, 0.17, 0.19);
  b.box(cloth, 0, h + 0.47, z + 2.1, width, 0.084, 4.65, 0, 0.16);
  b.box(cloth, 0, h - 0.096, z + 4.4, width, 0.36, 0.05);
  [-1, 0, 1].forEach((s) => {
    b.cyl('wood', s * (width / 2 - 0.2), h / 2, z + 4.25, 0.095, 0.13, h + 0.25, 7);
  });
  b.box('wood', -width / 4, 1.04, z + 3.65, width / 2 - 0.82, 0.14, 1.02);
  [-1, 1].forEach((s) => {
    b.box('wood', (-width / 4) + s * (width / 4 - 0.67), 0.51, z + 3.65, 0.22, 1, 0.81);
  });
  repeat(6, (i) => {
    const size = random(0.56, 1.25);
    const x = 1.02 + (i % 3) * 1.22;
    const pos = z + 0.87 + (Math.floor(i / 3) * 1.05);
    pot(x, pos, size, i % 3 === 0);
  });
}

function houseCrown(b, style, w, d, h, settings) {
  const { options, plot, district, pitch, roof, edge, deck, frame, recessed } = settings;
  const { barracks, mainland, detail } = options;
  const { random, fronts } = style;
  b.box(edge, 0, h - 0.23, 0, w + 0.5, 0.45, d + 0.5);
  const pitched = pitch < (barracks ? .74 : .42);
  const court = !barracks && courtPlan(options.site, w, d, h, district, pitched);
  b.box(pitched && !court ? 'wood' : deck, 0, h + .056, 0, w + .83, .25, d + .83);
  const enclosed = !pitched && random() < (mainland ? .11 : .46);
  if (enclosed) {
    const parapet = random(0.53, 0.89);
    [-1, 1].forEach((s) => {
      b.box(frame, s * (w - 0.24) / 2, h + parapet / 2, 0, 0.44, parapet, d + 0.35);
      b.box(frame, 0, h + parapet / 2, s * (d - 0.24) / 2, w, parapet, 0.44);
    });
  }
  if (pitched) {
    const grade = random(.128, .27);
    if (court) buildCourt(b, style, court, h + .181, grade, frame, deck);
    else style.roofs.houseRoof(h + .173, w + .86, d + .86, Math.min(w, d) * grade, plot, district);
  } else if (random() < (mainland ? .084 : .24)) {
    style.roofs.pavilion(w, d, h + .12, random() < .27, plot, recessed);
  } else if (random() < (mainland ? .35 : .6) && !barracks) {
    const { w: rw, d: rd, h: highRoof, x, z } = loftPlan(plot, district, w, d, random);
    b.box(fronts[3 + Math.floor(random(0, 3))], x, h + (highRoof / 2), z, rw, highRoof, rd);
    b.box(edge, x, h + highRoof, z, rw + 0.46, 0.34, rd + 0.46);
    b.box(deck, x, h + highRoof + .26, z, rw + .73, .23, rd + .73);
    if (random() < .46) {
      const span = plot ? Math.min(rd, rw * 1.16) : rd;
      style.roofs.roof(x, h + highRoof + .37, z, rw + .75, rd + .75, span * random(.16, .28));
    }
  } else if (random() < 0.23 && !barracks) {
    roofGarden(b, w, d, h + 0.16, random, detail);
  } else if (court && !enclosed) {
    buildCourt(b, style, court, h + .181, .207, frame, deck);
  } else if (!barracks) {
    style.roofs.furnish(w, d, h + .181, enclosed);
  }
}

// 附翼與高低錯開的屋頂依街坊配置，讓覆瓦、木架、土屋頂互相穿插。
function house(b, style, w, d, options) {
  const { detail, barracks, close, quarter = 0, mainland, crafted } = options;
  const { random, fronts, pot } = style;
  const high = random() + quarter * .21;
  let stories = high > .69 ? 3 : 2;
  if (high < .31 || barracks) stories = 1;
  const plot = !detail && !barracks ? options.site : null;
  const district = plot ? workshopQuarter(plot.x, plot.z) : 0;
  // Vary storey proportions in runs along the street. Leave the collidable
  // shops and barracks at their surveyed height and preserve the plot RNG.
  const height = ((stories - 1) * 3.89 + random(4.07, 6.42)) * (1 + .19 * district * (stories - 1) * .5);
  const upper = setback(plot, district, w, d, height, stories);
  const h = upper ? upper.base : height;
  if (upper) stories -= 1;
  const pitch = random() + quarter * .18;
  const roof = random() < .31 ? 'roof' : 'ashlar';
  const frame = random() > 0.54 ? 'limestone' : 'plaster';
  const edge = random() > 0.33 ? 'wood' : 'paint';
  const palette = [[3, 4, 5, 9], [0, 1, 2, 8, 11], [6, 7, 10]][stories - 1];
  const facade = palette[Math.floor(random(0, palette.length))];
  style.shade(b, w + 1, d + 1);
  b.box(fronts[facade], 0, h / 2, 0, w, h, d);
  if (close) frames(b, fronts[facade], w, h, 0, d / 2, crafted);
  if (crafted) {
    [-1, 1].forEach((s) => {
      b.group(0, 0, 0, s * Math.PI / 2, () => frames(b, fronts[facade], d, h, 0, w / 2, true));
    });
    b.group(0, 0, 0, Math.PI, () => frames(b, fronts[facade], w, h, 0, d / 2));
  } else {
    b.box('dark', 0, .31, 0, w + .32, .62, d + .36);
    streetJoinery(b, fronts[facade], w, h, d, close);
  }
  const deck = style.roofs.deck(roof);
  const finish = (width, depth, rise) => houseCrown(b, style, width, depth, rise,
    { options, plot, district, pitch, roof, edge, deck, frame, recessed: Boolean(upper) });
  if (upper) {
    b.box(edge, 0, h - .19, 0, w + .27, .37, d + .27);
    b.box(deck, 0, h + .056, 0, w + .57, .25, d + .57);
    // The exposed parapet runs along the free side only. Both returns
    // are kept clear of the stair door and the rear wing.
    const { flank, side, run } = upper;
    const length = (flank ? d : w) - .6;
    const boundary = -.5 * side * ((flank ? w : d) - .19);
    const turn = flank ? Math.PI / 2 : 0;
    const guard = run > 5 ? 'ashlar' : frame;
    b.box(guard, flank ? boundary : 0, h + .558, flank ? 0 : boundary,
      length, .77, .28, turn);
    b.group(upper.x, h + .16, upper.z, 0, () => {
      const rise = upper.h - .16;
      b.box(fronts[upper.facade], 0, rise / 2, 0, upper.w, rise, upper.d);
      finish(upper.w, upper.d, rise);
    });
  } else {
    finish(w, d, h);
  }
  const wing = random() < (mainland ? .23 : .52) && !barracks;
  if (wing) {
    const wingHeight = random(3.75, Math.min(8.5, upper ? h - .62 : h));
    const wingWidth = random(6.6, Math.min(w - .26, 12));
    const wingDepth = random(6.1, 9.8);
    const x = (random() < .5 ? 1 : -1) * ((w - wingWidth) / 2 - random(.2, 1.5));
    const z = -(d / 2) + random(.1, 1.3);
    b.box(fronts[3 + Math.floor(random(0, 3))], x, wingHeight / 2, z, wingWidth, wingHeight, wingDepth);
    b.box(frame, x, wingHeight + 0.05, z, wingWidth + 0.42, 0.36, wingDepth + 0.42);
    b.box(deck, x, wingHeight + 0.31, z, wingWidth + 0.13, 0.16, wingDepth + 0.13);
  }
  if (detail || barracks) {
    [-1, 1].forEach((s) => {
      b.box(frame, s * w / 2, h / 2, d / 2, 0.48, h, 0.53);
      b.box(frame, s * w / 2, h / 2, -d / 2, 0.48, h, 0.53);
    });
    if (!crafted) b.box('paint', 0, .88, 0, w + .17, .24, d + .13);
  }
  const hasPorch = barracks || random() < (mainland && !detail ? .09 : .39);
  if (hasPorch) {
    const span = w * 0.92;
    const bays = Math.ceil(span / 4);
    const porchH = barracks ? h - 0.74 : 3.9;
    const porch = (d / 2) + 3.1;
    const beam = barracks ? 'red' : 'wood';
    b.box(beam, 0, porchH, porch, span + 0.5, 0.41, 0.65);
    b.box(roof, 0, porchH + 0.33, porch - 1.31, span + 1, 0.24, 3.93);
    b.box('limestone', 0, 0.21, porch - 1.23, span + 0.86, 0.42, 4.4);
    repeat(bays + 1, (i) => {
      const x = (span * i / bays) - span / 2;
      if (detail) {
        column(b, x, 0.42, porch, porchH - 0.58, 0.32, beam);
      } else {
        b.box(beam, x, porchH / 2, porch, 0.42, porchH, 0.42);
      }
    });
  } else if (detail && random() < 0.55 && w > 12) {
    shop(b, w, d, random, pot);
  }
  if (!detail && !barracks && options.site) {
    houseEaves(b, fronts[facade], options.site, w, d, h, stories, hasPorch, wing);
    style.thresholds(fronts[facade], w, h, d, options.site, hasPorch, wing);
    style.galleries(fronts[facade], w, h, d, options.site, hasPorch, wing);
  }
  if (detail) {
    const count = Math.ceil(w / 1.55);
    repeat(count, (i) => {
      const x = ((i + 0.5) * w / count) - (w / 2);
      b.box('wood', x, h - 0.41, 0, 0.26, 0.23, d + 1.47);
    });
    if (stories > 1) {
      const y = h - (h / stories);
      b.box('wood', 0, y, 0, w + 0.15, 0.14, d + 0.12);
      const z = -(d / 2) - 1;
      const balcony = w * 0.57;
      b.box('wood', 0, y, z, balcony, 0.26, 2.2);
      b.box('wood', 0, y + 1.25, z - 1, balcony + 0.3, 0.15, 0.16);
      repeat(11, (i) => {
        const x = ((i - 5) / 10) * balcony;
        b.box('wood', x, y + 0.65, z - 1, 0.11, 1.32, 0.11);
      });
      [-1, 1].forEach((s) => {
        b.box('wood', s * balcony / 2, y + 1.25, z, 0.16, 0.15, 2.1);
        b.box('wood', s * balcony * 0.41, y - 1, z, 0.21, 2.9, 0.2, 0, -0.78);
      });
    }
  }
}

function garden(b, random, w, detail) {
  const span = Math.min(22, w - 4);
  const depth = 19;
  b.box('grass', 0, 0.05, 0, span, 0.1, depth);
  if (detail || random() < 0.43) {
    [-1, 1].forEach((s) => {
      b.box('ashlar', s * span / 2, 0.24, 0, 0.5, 0.48, depth);
      b.box('hedge', s * ((span / 2) - 1.08), 0.49, 0, 1.4, 0.97, depth - 0.5);
      b.box('limestone', 0, 0.58, s * 3, 6.8, 0.9, 0.5);
      b.box('limestone', s * 3.18, 0.58, 0, 0.48, 0.9, 6);
    });
    b.box('pool', 0, 0.57, 0, 5.96, 0.65, 5.6);
    b.cyl('marble', 0, 1.25, 0, 0.39, 0.56, 1.4, 8);
    b.cyl('bronze', 0, 1.94, 0, 1.54, 0.44, 0.62, 10);
  }
  [-1, 1].forEach((s) => {
    b.tree(s * (span * 0.3), 0.1, -5.7, random(10, 19));
  });
  if (detail || random() < 0.45) b.tree(0, 0.1, 5.2, random(7.3, 10.6), 'olive');
}

function street(b, style, row) {
  const { random, fronts } = style;
  const {
    radius, pitch, face, density = 1, barracks = false, gardenRate = 0.1,
  } = row;
  // 不等寬的宅地沿水岸連續排列。街廓以共用角度預留直巷，屋群內則較緊密。
  const count = Math.round(TAU * radius / pitch);
  const widths = Array.from({ length: count }, () => random(.69, 1.32));
  const scale = TAU * radius / widths.reduce((sum, width) => sum + width);
  let offset = random(0, pitch);
  const mainland = radius > 1350;
  const inner = radius < 550;
  const gap = inner ? 112 : 59;
  const clearance = mainland ? 98 : gap;
  const alleys = Math.round((inner ? 450 : 900) / 53);
  repeat(count, (i) => {
    const span = scale * widths[i];
    const angle = (offset + span / 2) / radius;
    offset += span;
    const drift = radius * .0037;
    const quarter = Math.sin(angle * 13 + drift) * .6 + Math.sin(angle * 22 - drift) * .4;
    const grove = Math.sin(angle * 9 - drift) * .52 + Math.cos(angle * 31 + drift) * .48;
    const empty = random() > density;
    if (!barracks && Math.abs(Math.sin(angle * alleys)) < .062) return;
    if (empty) {
      if (mainland && radius > 1390) {
        const x = Math.sin(angle)*radius;
        const z = Math.cos(angle)*radius;
        if (z < 0 || Math.abs(x) > 130) style.commons.push({ x, z, angle, span });
      }
      return;
    }
    const bend = Math.sin(angle * 17) * 1.84 + Math.sin(angle * 9 + .73) * 1.13;
    const displacement = barracks ? 0 : bend + random(-1.3, 1.3);
    let rho = radius + displacement;
    let z = Math.cos(angle) * rho;
    let x = Math.sin(angle) * rho;
    const clear = z > 0 && Math.abs(x) < clearance;
    const stand = barracks && z > 0 && Math.abs(x) < 205;
    if (clear || stand) return;

    const detail = z > 0 && Math.abs(x) < (mainland ? 125 : 245);
    // 保留靠泊的第一排店面。背街沿用外城商路與林帶，讓樹園、院落穿過原有環街。
    const backstreet = mainland && !detail && radius > 1390;
    let gardens = gardenRate * (1 + grove);
    let skew = 0;
    let lot;
    if (backstreet) {
      const site = landUse(x, z);
      if (site.street < 10 + span * .26) {
        style.commons.push({ x, z, angle, span });
        return;
      }
      const inland = THREE.MathUtils.smoothstep(radius, 1390, 1640);
      const open = (1 - site.density) * (.58 + .42 * inland);
      if (random() < .46 * open) {
        style.commons.push({ x, z, angle, span });
        return;
      }
      gardens += .54 * open + .055 * inland;
      skew = (.07 + .08 * inland) * Math.sin(x * .019 + z * .016 + quarter);
      lot = harborLot(angle, radius, span, site.street);
      if (lot) {
        rho += lot.offset;
        x = Math.sin(angle) * rho;
        z = Math.cos(angle) * rho;
      }
    }
    const direction = angle + (face < 0 ? Math.PI : 0);
    const driftYaw = barracks ? 0 : skew + random(-.078, .078);
    const yaw = direction + (lot ? lot.bend + driftYaw * .45 : driftYaw);
    b.group(x, ground, z, yaw, () => {
      if (random() < gardens) {
        if (mainland) style.groundPlan(angle, rho, yaw, span - 3, 17, true);
        if (random() < .23 && span > 20) {
          garden(b, random, span, detail);
        } else {
          const width = Math.min(span - 2.8, 24);
          const trees = [];
          const countTrees = mainland ? 3 : 6;
          repeat(countTrees, (j) => {
            const cx = width * random(-.42, .42);
            const cz = random(-7, 7);
            trees.push([cx, cz]);
            if (j === 0) b.tree(cx, 0, cz, random(12, 24));
            else if (detail || (j === 1 && !mainland)) b.tree(cx, 0, cz, random(8, 14), 'olive');
            else style.grove(cx, cz, random(8, 15));
          });
          const unedged = lot && Math.sin(.015 * x + .033 * z) > -.47;
          if (mainland) streetBed(b, trees, width, x, z, yaw, unedged);
          else b.box('grass', 0, .04, 0, width, .08, 18.7);
        }
        return;
      }
      if (!barracks && span > 23.8 && random() < (inner ? .098 : .037)) {
        if (mainland) style.groundPlan(angle, rho, yaw, span - 5, 17);
        if (random() < .38 || span < 27) style.roofs.rotunda();
        else landmark(b, fronts, random, detail);
        return;
      }
      const width = span - (barracks ? 2.6 : random(1.9, 4.4)) - Math.abs(skew) * 15;
      const depth = barracks ? 17.6 : random(13, inner || mainland ? 20.8 : 17.5) - Math.abs(skew) * 11;
      const [w, d] = lot ? lotSize(lot, width, depth, driftYaw * .45) : [width, depth];
      const turn = lot?.turn ?? 0;
      if (mainland) style.groundPlan(angle, rho, yaw + turn, w, d);
      const crafted = detail && inner && Math.abs(x) < 158;
      const build = () => house(b, style, w, d, {
        detail, barracks, close: detail && Math.abs(x) < 173, quarter, mainland, crafted,
        site: { x, z },
      });
      if (turn) b.group(0, 0, 0, turn, build);
      else build();
      const across = turn ? d : w;
      const along = turn ? w : d;
      if (random() < (mainland ? .17 : .58) + grove * .29) {
        b.tree((across + span) / 4, 0, random(-8, 8), random(10, 23));
      }
      if (!barracks && random() < (mainland ? .16 : .46) + grove * .31) {
        if (detail) b.tree(-span * .41, 0, along * .62, random(6, 10), 'olive');
        else style.grove(-span * .41, along * .62, random(7, 12));
      }
    });
  });
}

function ceremonialRoad(b, style) {
  const { random, pot, fronts } = style;
  const water = b.mats.pool;
  // 兩邊各自形成半開放的庭院，在環道中央留出大道。
  [-1, 1].forEach((side) => {
    [[450, 170], [800, 72], [1000, 72]].forEach(([z, length]) => {
      const x = side * 9;
      b.box('dark', x, ground + 0.02, z, 0.59, 0.048, length);
      b.box('bronze', x, ground + 0.042, z, 0.16, 0.03, length);
      b.box('red', x + side * 0.68, ground + 0.02, z, 0.33, 0.052, length);
    });
    bathCourt(b, fronts, side, water);
    if (side < 0) {
      b.group(side * 92, ground, 406, side * Math.PI / 2, () => {
        stoa(b, 33, 12, 7.4, 8, true, fronts[4]);
      });
      [440, 477].forEach((z, i) => {
        b.group(side * (85 - (3 * i)), ground, z, 0, () => {
          b.box('ashlar', 0, 0.32, 0, 8, 0.64, 27);
          b.box('grass', 0, 0.67, 0, 7.5, 0.17, 26.5);
          b.box('hedge', 0, 0.99, 0, 6, 0.71, 25.7);
          repeat(4, (j) => b.tree(0, 0.6, (j - 1.5) * 7, 12 + ((j + i) % 3) * 2.4));
        });
      });
    }
    [375, 525].forEach((z) => {
      const x = side * 34;
      b.group(x, ground, z, 0, () => {
        b.box('dark', 0, 0.23, 0, 5.2, 0.46, 5.2);
        b.box('marble', 0, 0.76, 0, 4.7, 0.64, 4.7);
        b.box('red', 0, 2.61, 0, 3.8, 3.14, 3.8);
        b.box('limestone', 0, 4.35, 0, 4.4, 0.39, 4.4);
        b.cyl('dark', 0, 9.64, 0, 0.43, 1.43, 10.2, 4, Math.PI / 4);
        b.cyl('gold', 0, 15.32, 0, 0, 0.43, 1.16, 4, Math.PI / 4);
        b.box('bronze', 0, 2.61, 0, 3.97, 0.38, 3.97);
      });
      b.group(side * 62, ground, z, 0, () => garden(b, random, 31, true));
    });
    repeat(3, (j) => {
      const phi = side * ((67 + (j * 55)) / 835);
      b.group(Math.sin(phi) * 834, ground, Math.cos(phi) * 834, phi, () => {
        grandstand(b, fronts, j === 0);
      });
      b.group(Math.sin(phi) * 966, ground, Math.cos(phi) * 966, phi + Math.PI, () => {
        grandstand(b, fronts, j === 0);
      });
    });
    [784, 1016].forEach((z) => {
      b.group(side * 35, ground, z, -side * Math.PI / 2, () => {
        landmark(b, fronts, random, true);
      });
      [801, 816, 984, 999].forEach((location) => {
        if (Math.abs(z - location) > 35) return;
        b.group(side * 34, ground, location, 0, () => {
          b.box('grass', 0, 0.06, 0, 25, 0.12, 9.7);
          b.box('hedge', 0, 0.65, 0, 22, 1.3, 2.7);
          [-1, 0, 1].forEach((i) => b.tree(i * 9, 0.1, 0, 11 + (2 * i)));
        });
      });
    });
    repeat(12, (j) => {
      const z = 1382 + (j * 31);
      b.group(side * 43, ground, z - 1.5, -side * Math.PI / 2, () => {
        if (j % 4 === (side < 0 ? 2 : 1)) {
          garden(b, random, 26, true);
        } else {
          house(b, style, random(18.6, 26.8), 13.2, { detail: true, close: true });
        }
      });
      b.group(side * 71, ground, z, -side * Math.PI / 2, () => {
        house(b, style, 23, 16, { detail: true });
        b.tree(13.1, 0, 6, random(12, 18));
        pot(9, 12.4, 1.35);
      });
    });
  });
}

export function buildCity(b) {
  const market = marketWorkshop(b);
  const style = {
    commons: [],
    random: makeRandom(83047),
    fronts: makeStreetPalette(b.mats),
    roofs: rooflines(b, makeRandom(51621)),
    groundPlan: harborGround(b.mats.flagstone, landUse),
    grove: groves(b, makeRandom(58314)),
    shade: wornPavement(),
    pot: streetJars(b, market.shop.glaze),
    thresholds: thresholds(b, market.shop),
    galleries: galleries(b, market.shop),
  };
  arena(b);
  raceDistrict(b);
  ceremonialRoad(b, style);
  // 環形街廓的半徑以水道岸線為準，預留碼頭、步道和兩側的門塔。
  const rows = [
    { radius: 369, pitch: 24, face: -1, gardenRate: .19 },
    { radius: 396, pitch: 22, face: -1, gardenRate: .11 },
    { radius: 423, pitch: 20, face: 1, gardenRate: .14 },
    { radius: 451, pitch: 21, face: -1, gardenRate: .16 },
    { radius: 478, pitch: 20, face: 1, gardenRate: .17 },
    { radius: 505, pitch: 21, face: -1, gardenRate: .14 },
    { radius: 532, pitch: 23, face: 1, gardenRate: .12 },
    { radius: 767, pitch: 22, face: -1 },
    { radius: 790, pitch: 19, face: 1 },
    { radius: 812, pitch: 21, face: -1 },
    { radius: 835, pitch: 30, face: 1, barracks: true, gardenRate: .07 },
    { radius: 965, pitch: 29, face: -1, barracks: true, gardenRate: .07 },
    { radius: 989, pitch: 21, face: 1 },
    { radius: 1011, pitch: 20, face: -1 },
    { radius: 1033, pitch: 23, face: 1 },
  ];
  repeat(14, (index) => {
    rows.push({
      radius: 1369 + (index * 28),
      pitch: 22 + (index % 4),
      face: index % 2 === 0 ? -1 : 1,
      density: .98 - (index / 13) * .15,
      gardenRate: .09,
    });
  });
  rows.forEach((row) => street(b, style, row));
  buildMarket(b, style.shade, market);
  buildYards(b, style);
  wayside(b, style.commons, landUse, style);
  orchardEdge(b, style);
  plantCommons(b, style);
}
