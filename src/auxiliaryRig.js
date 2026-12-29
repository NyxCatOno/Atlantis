import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finish } from './marineFinish.js';

const { sin, cos, PI } = Math;
const twine = 0xb9986d;
const timber = 0x593723;
const gold = 0xc38d3b;
const sides = [-1,1];

// 額外兩片亞麻布仍與主帆共用同一批。UV 橫向第二格為張篷，第四格為前帆。
function piece(surface, offset) {
  const { uv } = surface.attributes;
  for (let i = 0; i < uv.count; i += 1) uv.setX(i,uv.getX(i)+offset);
  return surface;
}

// 前桅向外傾，使下帆腳避開坐席。前支索改由主桅接到前桅。
function foresail({ detailed,rod,rope,frame,skin,bead,height }) {
  const a = [0,.816,4.84];
  const b = [0,5.468,5.893];
  const width = 1.944;
  rod(a,b,.086,0x734932,.67);
  rod([-2.092,5.212,5.96],[2.092,5.212,5.96],.052,timber,1,finish.deck);
  rope([[0,height+.343,.12],[0,6.44,2.83],b],.025,timber,7,6,finish.rope);
  const canvas = (u,v) => {
    const x = 2*u-1;
    const billow = sin(PI*v);
    const wrinkles = .021*cos(u*PI*24+.44*sin(v*9+x*4))+.014*sin(23*x+2*v);
    return [x*width*(.86+.14*v+.037*billow),
      2.686+2.496*v+(.093-.177*x*x)*(1-v)+.01*wrinkles,
      5.981+.56*billow*(1.-.294*x*x)+wrinkles*(.27+.73*billow)-.32*(1-v)];
  };
  for (const s of sides) {
    const edge = (s+1)/2;
    rope([canvas(edge,0),frame(.637,1,s)],.019,twine,4,5,finish.rope);
    rope([b,frame(.823,1,s)],.021,twine,3,6,finish.rope);
    if (detailed) rope(Array.from({ length: 13 },(_,j) => canvas(edge,j/12)),
      .012,timber,17,5,finish.rope);
  }
  if (detailed) {
    bead(b,[.079,.067,.074],gold);
    rod([0,.809,4.84],[0,1.02,4.88],.13,timber);
    rod([0,.951,4.87],[0,1.041,4.89],.117,gold,1);
    for (let j = -4; j <= 4; j += 1) {
      const x = width*j/4;
      rope([[x,5.167,5.962],[x+.018,5.234,6.025],[x,5.28,5.96],
        [x-.015,5.218,5.895],[x,5.159,5.965]],.011,twine,12,5,finish.rope);
    }
  }
  return piece(skin(detailed ? 60 : 14,detailed ? 23 : 6,canvas),4);
}

// 客船遮篷由四根立木、三道彎肋撐起，兩側布邊略垂，留出舵槳的活動空間。
function awning({ detailed,rod,rope,frame,skin,bead,long }) {
  const span = (v) => .769+.483*v;
  const tent = (u,v) => {
    const x = 2*u-1;
    const slack = sin(v*PI*2)**2;
    const arch = 1-x*x;
    const fringe = .077*(1.-Math.abs(sin(v*PI*9)))*x**18;
    return [x*(span(v)-.046*slack),
      2.952+.447*arch-.124*slack+fringe+.019*sin(9*PI*x+v)*slack,
      -5.835+2.841*v-.044*arch*cos(PI*v)];
  };
  for (const v of [0,.5,1]) {
    const nodes = Array.from({length: 11},(_,j) => {
      const [x,y,z] = tent(j/10,v);
      return [x,y-.046,z];
    });
    rope(nodes,.054,timber,detailed ? 18 : 8,6);
    for (const s of sides) {
      const upper = nodes[s===1 ? 10 : 0];
      const base = frame(upper[2]/long, 1, s, -.05);
      rod(base,upper,.051,0x704830,.82);
      if (detailed) {
        const top = [upper[0],upper[1]+.068,upper[2]];
        bead(top,[.063,.073,.063],gold);
        const [x,y,z] = upper;
        rope([[x,y-.08,z],[x-.05*s,y+.029,z],[x,y+.077,z],[x+s*.054,y,z],
          [x,y-.08,z]],.015,twine,13,6,finish.rope);
      }
    }
  }
  if (detailed) {
    for (const u of [0,1]) {
      rope(Array.from({length: 40},(_,i) => tent(u,i/39)),.013,twine,47,5,finish.rope);
    }
  }
  return piece(skin(detailed ? 32 : 8,detailed ? 54 : 8,tent),2);
}

export default function rigTextile(type,cloth,tools) {
  if (type === 1) return mergeGeometries([cloth,foresail(tools)]);
  if (type === 3) return mergeGeometries([cloth,awning(tools)]);
  return cloth;
}
