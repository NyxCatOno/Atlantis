import * as THREE from 'three';
import { sides, tau } from './peopleMesh.js';
import { eyelidAngle } from './eyeMotion.js';

const { abs, cos, sin, max, min, acos, atan2, hypot, PI } = Math;
const { lerp } = THREE.MathUtils;
const smooth = (t, a, b) => THREE.MathUtils.smoothstep(t, a, b);

// 以腳掌為目標點解兩節腿。支撐期與道路等速反向，擺動期先抬跟再落腳。
function stride(person, i, s, weight, t, strideLength, stance, shift, plant) {
  const { bones } = person.skeleton;
  const hip = bones[0].position.y;
  const id = 3 + i * 5;
  const p = (t + 0.5 * i) % 1;
  const contact = 0.552;
  const reach = strideLength * contact * 0.5;
  const swing = max(0, (p - contact) / (1 - contact));
  const arc = weight * sin(PI * swing);
  const pitch = weight * (0.346 * Math.exp(-((p - 0.573) ** 2) * 137)
    - 0.131 * Math.exp(-((min(p, 1 - p) * 17) ** 2)));
  const lift = arc * (0.077 + 0.039 * cos(PI * swing)) * (.92 + .19 * stance);
  const y = hip - (0.09 + lift + max(0, 0.17 * pitch, -0.049 * pitch));
  const step = swing > 0 ? -reach * cos(PI * swing) - 0.078 * sin(swing * tau)
    : reach - p * strideLength;
  const z = lerp(-s * (.047 + .078 * stance), step, weight);
  // 保留伸膝餘量，使足跟著地時沒有一幀完全鎖死的膝蓋。
  const extent = hypot(y, z);
  const length = extent < .826 ? extent : .826 + .018 * Math.tanh((extent - .826) / .018);
  const a = 0.425;
  const b = 0.42;
  const knee = PI - acos((a * a + b * b - length * length) / (2 * a * b));
  const thigh = -atan2(z, y) - acos((length * length + a * a - b * b) / (2 * a * length));
  const toe = .034 + .079 * stance;
  const lateral = lerp(s * (.022 + .033 * stance) - .042 * shift, -.022 * s, weight);
  bones[id].rotation.set(thigh, s * toe, lateral);
  bones[id + 1].rotation.x = knee;
  bones[id + 2].rotation.set(pitch - knee - thigh, s * .061, -lateral + .017 * shift);
  plant?.(person, id, pitch, lift);
}

export default function gait(person, actor, now, plant, speech) {
  const { bones } = person.skeleton;
  const { seed, phase, speed, scale, talk, look, looks, seated, spectator, outfit } = actor;
  const temperament = looks?.shape.z ?? 0.5;
  const stance = looks?.shape.w ?? .5;
  const { journey } = actor;
  const weight = journey?.stride ?? smooth(speed, 0, .61);
  const moving = weight > 0;
  const carrying = outfit?.vase || outfit?.basket;
  const load = carrying ? .81 : 1;
  const emphasis = sin(phase * 7.1 + seed * 8.37);
  const clock = phase + now * (.923 + .164 * temperament);
  const period = THREE.MathUtils.clamp(1.186 + .072 * emphasis
    + .126 * ((journey?.pace ?? speed) - 1.16) - (carrying ? .039 : 0), 1.012, 1.296);
  // 走過的距離才推進步相。減速、讓路與重新起步不會將整段動畫倒轉。
  const cycle = phase + (journey?.distance ?? speed * now) / (period * scale);
  const swing = cos(cycle * tau - .107);
  if (looks) looks.fold.set(cycle * tau + phase, lerp(.109, .93, weight));
  const cue = speech === undefined ? undefined : actor.dialogue;
  const cycleBreath = sin(clock * (1.79 + temperament * .52));
  const breath = cue ? (1 - .48 * cue.engaged) * cycleBreath + .87 * cue.breath : cycleBreath;
  const shift = sin(.987 * clock + .48 * sin(.719 * clock));
  const rest = .582 * shift + .418 * emphasis;
  const nod = sin(1.36 * clock + .53 * sin(3 * clock + phase));
  const speak = speech ?? (talk ? smooth(sin(phase * 2.1 + clock * 1.61 + .33 * nod), -.28, .597) : 0);
  const lifting = cue?.gesture ?? (speak * (.78 + .17 * sin(clock * 5.65) + .05 * cos(clock * 8.5)));
  const sway = lerp(rest, sin(cycle * tau), weight);
  const pelvis = bones[0];
  pelvis.position.x = lerp(.021 * rest, -.023 * sway, weight);
  const hip = .894 - (period - 1.158) * .061 - cos((cycle - .029) * tau * 2) * .024;
  pelvis.position.y = lerp(.921 + breath * .002 - abs(rest) * .003, hip, weight);
  if (seated) pelvis.position.y = 0.535;
  pelvis.rotation.set(0, lerp(rest * .054, swing * .059, weight), -sway * .026);
  const stress = cue ? cue.gesture - .39 * cue.breath : speak;
  const lean = seated ? .113 : lerp(.004 + .026 * emphasis, .037 + .028 * temperament, weight);
  bones[1].rotation.set(lean + breath * .011 + stress * .031 - (outfit?.vase ? .051 : 0),
    lerp(-.081 * rest + .053 * stress * emphasis, -.161 * swing * load, weight),
    sway * .034 + (outfit?.basket ? .023 : 0));
  const scan = sin(clock * 1.4 + .7 * sin(clock * 1.91)) * cos(clock * .61);
  const glance = cue ? lerp(scan, cue.settle * .91 + .11 * scan, cue.engaged) : scan;
  const accent = cue ? .006 * cue.jaw + .012 * cue.gesture : .061 * speak * sin(clock * 5.76);
  const pitch = (look ? .258 : .011) - lean * .47 + .026 * breath
    + accent + .047 * emphasis + .027 * nod;
  const awareness = cue?.engaged ?? (talk ? 1 : 0);
  bones[2].rotation.set(pitch, .049 * shift + glance * (.284 - .175 * awareness)
    + weight * swing * .066 + .7 * (journey?.attention ?? 0),
    -.038 * (cue ? lerp(shift, .35 * shift + .62 * cue.settle, cue.engaged) : shift));
  bones[13].rotation.x = eyelidAngle(now, phase, outfit?.type, looks?.articulation?.z);
  const open = speech === undefined ? speak * (.31 + .28 * sin(clock * 21.79))
    : looks.articulation.w;
  const lateral = cue ? .67 * cue.asymmetry - .28 * cue.round : sin(clock * 5.41);
  bones[14].rotation.set(.081 * open, .0049 * open * lateral, 0);
  sides.forEach((s, i) => {
    if (!seated) stride(person, i, s, weight, cycle, period, stance, sway, plant);
    const id = i * 5 + 6;
    if (seated) {
      const leg = id - 3;
      bones[leg].rotation.set(-1.48, -s * 0.112, s * 0.054);
      bones[leg + 1].rotation.x = 1.29 + 0.072 * sin(phase + i * 2.34);
      bones[leg + 2].rotation.x = 1.48 - bones[leg + 1].rotation.x;
    }
    if (spectator) {
      const cheer = smooth(sin(clock * (1.43 + .36 * stance) + .76 * breath
        + .253 * i * emphasis), .036 + stance * .35, .919);
      const raised = cheer * (i === seed % 2 ? 1 : 0.45 + 0.55 * temperament);
      const upright = seated ? .246 + .043 * nod : -.09 + .053 * nod;
      bones[id].rotation.set(-upright - 1.32 * raised, -s * 0.098,
        s * (0.15 + 0.19 * raised), 'XYZ');
      bones[id + 1].rotation.set(-0.46 - 1.029 * raised - (seated ? 0.41 : 0),
        -s * (0.141 + 0.131 * raised), -s * 0.114, 'YXZ');
      return;
    }
    if (outfit?.vase ?? seed === 10) {
      bones[id].rotation.set(0.076, 0, s * 0.045);
      bones[id + 1].rotation.set(-1.79, -s * 0.235, 0, 'YXZ');
      return;
    }
    if ((outfit?.basket ?? (seed === 1 || seed === 7)) && i === 1) {
      const pendulum = lerp(.031 * shift, -.155 * swing, weight);
      bones[id].rotation.set(0.113 + pendulum, -0.022, 0.255);
      bones[id + 1].rotation.set(-0.231, 0, -0.041, 'XYZ');
      bones[15].rotation.set(0.113 - 0.58 * pendulum, 0, -0.224);
      return;
    }
    const strong = i === (seed + Math.floor(phase)) % 2;
    const gesture = talk && strong ? lifting : lifting * .136;
    const ready = .097 + .067 * cos(phase + i) + .022 * breath;
    if (!talk && strong && stance > .59 && !carrying) {
      // 一手扶腰，肘向外展開。另一側手臂放鬆垂下。
      bones[id].rotation.set(.38 + .036 * shift, -s * .092, s * (.46 + .044 * rest), 'XYZ');
      bones[id + 1].rotation.set(-1.21 + .05 * nod, -s * .723, -s * .382, 'YXZ');
    } else {
      const pause = .07 + (strong ? .21 * awareness : 0);
      const pitchArm = ready - gesture * (.236 + .093 * temperament);
      bones[id].rotation.set(pitchArm, -s * (.068 + .235 * gesture),
        s * (.137 + .113 * gesture + .021 * shift), 'XYZ');
      const bent = .207 + pause + .097 * stance + (1.034 + .32 * temperament) * gesture;
      bones[id + 1].rotation.set(-bent, -s * (.068 + .167 * gesture + .094 * nod),
        -s * (.081 + .067 * gesture), 'YXZ');
    }
    if (moving) {
      const rear = -s * (.247 + .094 * temperament) * cos(cycle * tau - .226) * load;
      const flex = .243 + .142 * stance - .105 * s * cos(cycle * tau + .54);
      const arm = bones[id].rotation;
      const hand = bones[id + 1].rotation;
      arm.set(lerp(arm.x, ready + rear, weight), lerp(arm.y, -s * (.066 + .04 * stance), weight),
        lerp(arm.z, s * (.139 + .036 * stance + .012 * shift), weight), 'XYZ');
      hand.set(lerp(hand.x, -flex, weight), lerp(hand.y, -s * .104, weight),
        lerp(hand.z, -s * .073, weight), 'YXZ');
    }
  });
}
