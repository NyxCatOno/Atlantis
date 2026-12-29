import * as THREE from 'three';
import { ceramicMap, tileShader } from './ceramic.js';
import roofTerrace from './roofTerrace.js';

function tiles(random, mats) {
  ceramicMap(mats, random);
  const roof = new THREE.MeshStandardMaterial({ color: 0x9f5434, roughness: .79 });
  roof.name = 'fired clay';
  // 各家陶土燒色、風化及屋簷雨痕。瓦的接縫沿坡面，斑駁尺度與屋頂長寬無關。
  roof.onBeforeCompile = (shader) => {
    shader.uniforms.porosity = { value: mats.plaster.map };
    shader.vertexShader = 'varying vec3 vKiln; varying vec3 vPitch;\n'
      + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec3 loc = (instanceMatrix*vec4(position,1.)).xyz;
        vKiln = vec3(loc.xz,position.y);
        vPitch = fract(instanceMatrix[3].xyz*vec3(.716,.49,.325));
      `);
    shader.fragmentShader = 'varying vec3 vKiln; varying vec3 vPitch; uniform sampler2D porosity;\n'
      + shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        vec4 fired = texture2D(claySheet,vTileUv);
        vec2 surfaceSlope = (fired.ba*2.-1.)*.86;
        diffuseColor.rgb *= firedClay(fired);
        float stain = texture2D(porosity,vKiln.xy * .119).g;
        float pitting = texture2D(porosity,vKiln.xy * .61).r;
        float rain = (1.-smoothstep(.0,.2,vKiln.z+stain*.15));
        float bone = smoothstep(.16,.55,stain + .22*pitting);
        vec3 kiln = mix(vec3(.67,.56,.58),vec3(1.27,1.51,1.42),vPitch.x);
        diffuseColor.rgb *= kiln * clamp(.62 + .76*stain+.58*pitting, .5, 1.44);
        diffuseColor.rgb += vec3(.058,.042,.030)*bone*fired.r;
        diffuseColor.rgb *= 1.-rain*.37;
      `);
    tileShader(shader, mats, 0);
  };
  return roof;
}

// 四坡屋頂，左右兩面收成三角形。坡面有各自的鋪瓦方向與分離法線。
function slope(ridge) {
  const points = [];
  const coords = [];
  function side(p, q, r, s) {
    [p, q, r].forEach(([x, y, z, u, v]) => {
      points.push(x, y, z);
      coords.push(u, v);
    });
    if (s) side(p, r, s);
  }
  [-1, 1].forEach((s) => {
    side(
      [-.5 * s, 0, .5 * s, 0, 0], [.5 * s, 0, .5 * s, 6, 0],
      [ridge * s, 1, 0, 3 + 6 * ridge, 2.5], [-ridge * s, 1, 0, 3 - 6 * ridge, 2.5],
    );
    side([.5 * s, 0, .5 * s, 0, 0], [.5 * s, 0, -.5 * s, 4, 0], [ridge * s, 1, 0, 2, 2.5]);
  });
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2));
  shape.computeVertexNormals();
  return shape;
}

export default function rooflines(b, random) {
  const clay = tiles(random, b.mats);
  const hip = slope(.237);
  const tent = slope(.018);
  const flanks = [-1, 1];
  function roof(x, y, z, width, depth, rise, material = clay) {
    const short = width < depth * 1.2;
    const ridge = short ? .018 : .237;
    b.add(material, short ? tent : hip, x, y, z, 0, 0, 0, width, rise, depth);
    if (!short) b.box('roof', x, y + rise, z, 2 * width * ridge + .22, .19, .28);
  }

  // 高臺上的瞭望廊與風亭。重心偏向建築一角，這樣街坊仍有相鄰屋頂露臺。
  function pavilion(w, d, y, high) {
    const width = Math.min(10.2, w * random(.48, .76));
    const depth = Math.min(9.8, d * random(.58, .8));
    const drum = high ? random(6.1, 10.3) : .34;
    const h = high ? 4.2 : 3.3;
    const wood = random() < .54 ? 'paint' : 'wood';
    const corner = random() < .5 ? -1 : 1;
    b.group(corner * (w - width) * .37, y, -(d - depth) * .36, 0, () => {
      if (high) {
        b.box(random() > .3 ? 'plaster' : 'red', 0, drum / 2, 0, width, drum, depth);
        b.box('wood', 0, drum - 1.2, 0, width + .26, .22, depth + .26);
        flanks.forEach((s) => {
          b.box('shadow', 0, drum - 2.65, s * depth / 2, .64, 1.96, .17);
          b.box('shadow', s * width / 2, drum - 2.65, 0, .17, 1.96, .64);
        });
      }
      b.box('limestone', 0, drum, 0, width + .79, .6, depth + .79);
      b.box(wood, 0, drum + .6, 0, width, .62, depth);
      b.box('wood', 0, drum + h, 0, width + .9, .42, depth + .9);
      b.box('ashlar', 0, drum + h + .32, 0, width + 1.64, .27, depth + 1.64);
      flanks.forEach((s) => {
        for (let j = -1; j <= 1; j += 1) {
          b.box(wood, j * (width - .51) / 2, drum + h / 2, s * (depth - .51) / 2, .46, h, .46);
        }
        b.box(wood, s * (width - .51) / 2, drum + h / 2, 0, .46, h, .46);
      });
      roof(0, drum + h + .45, 0, width + 1.66, depth + 1.66, high ? 3.35 : 2.04,
        random() < .22 ? 'teal' : clay);
    });
  }

  // 環形柱亭是廣場的視覺地標，圓鼓之間的開口容許行人穿越。
  function rotunda() {
    const h = random(8.2, 12.5);
    const columns = random() < .4 ? 'limestone' : 'paint';
    const cap = random() < .5 ? 'bronze' : 'teal';
    b.cyl('dark', 0, .07, 0, 10.43, 10.43, .14, 40);
    b.cyl('marble', 0, .18, 0, 9.85, 9.85, .18, 40);
    b.cyl('red', 0, .27, 0, 6.84, 6.84, .052, 40);
    b.cyl('paving', 0, .298, 0, 6.55, 6.55, .05, 40);
    b.cyl('ashlar', 0, 1.07, 0, 2.23, 2.42, 1.52, 24);
    b.cyl('bronze', 0, 2.14, 0, 3.72, 1.8, .93, 32);
    b.cyl('pool', 0, 2.602, 0, 3.48, 3.48, .042, 32);
    for (let i = 0; i < 14; i += 1) {
      const a = (i + .5) * Math.PI / 7;
      const x = Math.sin(a) * 8.52;
      const z = Math.cos(a) * 8.52;
      b.box('dark', x, .53, z, 1.68, .53, 1.68, a);
      b.cyl('marble', x, 1.02, z, .73, .84, .5, 16);
      b.cyl(columns, x, h / 2 + .86, z, .64, .46, h - .64, 16);
      b.cyl('bronze', x, h + .49, z, .91, .67, .55, 16);
      b.box('dark', x, h + .97, z, 1.95, .45, 1.95, a);
    }
    b.cyl('paint', 0, h + 1.48, 0, 9.77, 9.67, .68, 42);
    b.cyl('bronze', 0, h + 1.84, 0, 10.04, 9.86, .23, 42);
    b.cyl('marble', 0, h + 2.17, 0, 10.4, 10.1, .43, 42);
    b.cyl(cap, 0, h + 4.31, 0, 3.5, 10.47, 3.94, 42);
    b.cyl('plaster', 0, h + 6.92, 0, 3.48, 3.49, 1.35, 28);
    b.cyl('gold', 0, h + 7.65, 0, 3.67, 3.55, .3, 28);
    b.cyl(cap, 0, h + 8.78, 0, .48, 3.73, 2.02, 28);
    b.cyl('gold', 0, h + 10.27, 0, .07, .54, 1.53, 12);
  }
  return { pavilion, roof, rotunda, ...roofTerrace(b, roof) };
}
