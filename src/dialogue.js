import { MathUtils } from 'three';
import { sequence } from './peopleMesh.js';
import { articulate, syllable } from './visemes.js';

const { cos, floor, imul, min, sin } = Math;
const { lerp, smoothstep } = MathUtils;
const pulse = (t, a, b, c, d) => smoothstep(t, a, b) * (1 - smoothstep(t, c, d));

// 每個時窗內只有一個句首，故從絕對時間最多往前找一句就能定位。
// 同組兩句各有一次發言機會，下一組可以由剛說完的人繼續補充。
function offset(key, index) {
  const phase = imul(index, 0x9e3779b1) ^ key;
  const bits = imul(phase ^ (phase >>> 16), 0x7feb352d);
  return (bits >>> 0) / 4294967296;
}

function phrase(cue, self, other, now) {
  const pair = self + other;
  const key = floor(pair * 1048576);
  const span = 2.52 + .32 * sin(pair * 1.84);
  const time = now + pair * 2.3;
  let index = floor(time / span);
  let start = span * (index + .66 * offset(key, index));
  if (time < start) {
    index -= 1;
    start = span * (index + .66 * offset(key, index));
  }
  const t = time - start;
  if (cue.index === index && cue.key === key && cue.other === other) return t;
  cue.index = index;
  cue.key = key;
  cue.other = other;
  const end = span * (index + 1 + .66 * offset(key, index + 1));
  const length = end - start;
  const first = offset(key ^ 0x632be59b, index >> 1) > .5;
  cue.speaking = (self < other) === (first === ((index & 1) === 0));
  const voice = cue.speaking ? self : other;
  const random = sequence(imul(index, 0x9e3779b1) ^ key);
  const tempo = 1 + .128 * cos(4.36 * voice);
  const begin = min(.14 + .33 * random(), length * .21);
  const finish = length - min(.12 + .37 * random(), length * .22);
  const emphasis = begin + (finish - begin) * (.22 + .54 * random());
  cue.length = length;
  cue.begin = begin;
  // 雙方對交談的整體興致跨越句界，不會每次輪替都先回到相同的面孔。
  cue.from = offset(key ^ 0x3a5f21c9, index);
  cue.to = offset(key ^ 0x3a5f21c9, index + 1);
  const disposition = key ^ floor(self * 4194304);
  cue.poise = offset(disposition, index);
  cue.turn = offset(disposition, index + 1);
  // 對方的兩眼是不同注視點。新句接著上一句的落點，兩人各自換邊。
  const eyes = disposition ^ 0x38f31a69;
  cue.firstEye = offset(eyes, index) < .5 ? -1 : 1;
  cue.lastEye = offset(eyes, index + 1) < .5 ? -1 : 1;
  cue.finish = finish;
  cue.mood = random();
  cue.nod = random();
  cue.side = random() > .5 ? 1 : -1;
  cue.divert = random();
  cue.accent = begin;
  // 一次只保留眼前這句的重音、母音與閉唇位置，重用已分配的音節。
  let peak = begin + .102;
  let group = 2 + floor(random() * 4);
  let count = 0;
  while (peak < finish - .074) {
    cue.beats[count] ??= {};
    const beat = cue.beats[count];
    const round = random();
    const gap = (.146 + .138 * random()) * tempo;
    const closed = random() < .30 || group === 1;
    beat.time = peak;
    beat.rise = .097 + .052 * random();
    beat.fall = closed ? .096 : .119 + .073 * random();
    const interval = count ? peak - cue.beats[count - 1].time : .193;
    const onset = offset(key ^ 0x695be20d, index * 41 + count);
    syllable(beat, round, onset, random(), interval);
    if (count === 0 || Math.abs(peak - emphasis) < Math.abs(cue.accent - emphasis)) {
      cue.accent = peak;
    }
    count += 1;
    peak += gap;
    group -= 1;
    if (!group) {
      peak += .076 + .27 * random();
      group = 2 + floor(random() * 4);
    }
  }
  cue.count = count;
  return t;
}

// 每個人在聽和說之間保有自己的表情。眉毛先於語氣重音，聽者的
// 笑容和頷首延遲出現，手勢只強調句中重點，與下顎分開運動。
export default function dialogue(actor, other, now) {
  actor.dialogue ??= { beats: [] };
  const cue = actor.dialogue;
  const { phase } = actor;
  const t = phrase(cue, phase, other?.phase ?? 0, now);
  const { begin, finish, length, speaking, accent, mood, side, nod, divert } = cue;
  const engaged = actor.journey
    ? (1 - smoothstep(actor.journey.stride ?? 0, .12, .91))
      * smoothstep(actor.journey.wait ?? 1, 0, .36)
    : 1;
  const speech = speaking ? engaged * pulse(t, begin - .07, begin + .058, finish - .06, finish + .06) : 0;
  articulate(cue, t, speech);
  const fade = engaged * pulse(t, 0, .23, length - .27, length);
  const delay = .18 + .19 * (.5 + .5 * sin(phase * 6.41));
  const response = min(length - .32, accent + (speaking ? 0 : delay));
  const elapsed = t - response;
  const interest = lerp(cue.from, cue.to, smoothstep(t, 0, length));
  const warmth = smoothstep(mood, .081, .91);
  const lift = pulse(elapsed, -.45, -.103, .025, .38);
  // 左右顴肌起始時間略有差異，先提起的嘴角也先放鬆。
  // 聆聽者的反應保留到下一句前，語氣輕的場合較快收起。
  const lag = .036 + .051 * cue.poise;
  const end = .72 + .54 * cue.turn;
  const lead = pulse(elapsed, -.26, .12, .34, end);
  const trail = pulse(elapsed - lag, -.26, .12, .34, end);
  const amused = .5 * (lead + trail) * warmth;
  // 聽者可能只是歪頭，也可能稍慢地連點兩次，兩人的回應速度分別取樣。
  const timing = cue.poise;
  const reaction = elapsed * (.68 + .46 * timing);
  const dip = pulse(reaction, -.103, .091, .107, .353)
    - .36 * pulse(reaction, -.36, -.163, -.112, .027)
    + (timing > .72 && !speaking ? .43 * pulse(reaction, .274, .42, .447, .669) : 0);
  const angle = .62 * sin(phase * 4.1) + .38 * side;
  const glance = divert > .54 && speaking ? pulse(t, .04, .14, begin + .13, begin + .24) : 0;
  // 聽者在對方說話時短暫看向嘴，接近重音時先抬眼，接著才頷首。
  // 發言者會在換氣時轉移視線，有時伴隨半眨，頭部稍後跟上。
  const switchAt = speaking ? begin + .19 : response - .265;
  const shift = smoothstep(t, switchAt - .042, switchAt + .037);
  cue.eye = lerp(cue.firstEye, cue.lastEye, shift);
  cue.observe = speaking ? 0 : fade * pulse(elapsed, -.81, -.709, -.32, -.22)
    * smoothstep(timing, .15, .74);
  cue.flutter = speaking && divert > .67
    ? engaged * (.31 + .33 * timing) * pulse(t, .027, .092, .104, .238) : 0;
  cue.engaged = engaged;
  cue.interest = engaged * (interest - .32);
  cue.speech = speech;
  cue.smile = fade * amused * (speaking ? .31 : .63);
  cue.corner = fade * (lead - trail) * warmth * angle * (speaking ? .21 : .45);
  cue.cheek = fade * warmth * pulse(elapsed, -.18, .2, .42, end + .14) * (speaking ? .42 : 1);
  cue.brow = fade * lift * (mood < .22 ? -.29 : speaking ? .51 : .32);
  cue.asymmetry = angle;
  cue.breath = speaking ? engaged * pulse(t, 0, begin, begin, finish) : 0;
  cue.gesture = speaking ? fade * (.17 + .75 * nod) * pulse(elapsed, -.49, -.05, .08, .73) : 0;
  const agreement = smoothstep(nod, .16, .91);
  const incline = pulse(elapsed, -.26, .116, .305, .832);
  cue.pitch = fade * (dip * (.004 + .069 * agreement) + .027 * glance - .019 * lift);
  cue.roll = fade * angle * (.046 * amused - .022 * lift + .061 * incline * (1 - agreement));
  const follow = divert > .54 && speaking ? pulse(t, .115, .357, begin + .24, begin + .59) : 0;
  cue.yaw = fade * side * ((timing - .35) * .073 * lift + .059 * follow);
  cue.settle = lerp(cue.poise, cue.turn, smoothstep(t, .07, length - .07)) - .5;
  cue.attend = fade * pulse(elapsed, -.205, -.106, .204, .301);
  cue.away = glance * side;
  return cue;
}
