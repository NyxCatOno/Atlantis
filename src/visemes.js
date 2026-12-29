import { MathUtils } from 'three';

const { max, min } = Math;
const { smoothstep } = MathUtils;

// 口形是程序表演，不對應音軌。將母音的舌位與唇形分開，同樣的開口量
// 也能有不同的寬窄。重讀節保留原本語氣，輕音有時只略張口就接下一個。
export function syllable(beat, vowel, onset, strength, interval) {
  const rounded = vowel < .31;
  const narrow = vowel < .13 || vowel > .84;
  const spread = smoothstep(vowel, .49, .93);
  const width = rounded ? .49 + .43 * (1 - vowel / .31) : .09 - .71 * spread;
  const force = .34 + .41 * strength;
  beat.round = width;
  beat.raise = (.081 + .83 * spread) * (.76 + .24 * strength);
  beat.open = force * (1 - .32 * max(0, width) - .29 * spread);
  beat.hold = narrow ? .009 : .048 * strength;
  // 前導輔音居於前一音與這個母音之間。兩唇壓合及下唇觸齒的
  // 收束方向不同，快語速下會縮短閉口，不把上一個重音整個截斷。
  beat.lead = min(.127, interval * .49);
  beat.seal = onset < .204;
  beat.bite = onset >= .204 && onset < .345;
}

function envelope(dt, rise, hold, fall) {
  return smoothstep(dt, -rise, 0) * (1 - smoothstep(dt, hold, fall));
}

export function articulate(cue, t, speech) {
  let open = 0;
  let round = 0;
  let weight = 0;
  let press = 0;
  let bite = 0;
  let raise = 0;
  if (speech) {
    for (let i = 0; i < cue.count; i += 1) {
      const beat = cue.beats[i];
      const dt = t - beat.time;
      if (dt > .25) continue;
      if (dt < -.25) break;
      // 下顎滯後於圓唇，展唇時上唇提肌再跟上。相鄰母音於收尾時混合。
      const stress = beat.time === cue.accent;
      const hold = beat.hold * (stress ? 1 : .42);
      const aperture = envelope(dt, beat.rise, hold, beat.fall + hold);
      open += (1 - open) * beat.open * (stress ? 1.23 : 1) * aperture;
      const lips = envelope(dt + .034, beat.rise + .051, .043, beat.fall + .034);
      round += beat.round * lips;
      weight += lips;
      const spread = envelope(dt + .009, beat.rise, hold + .017, beat.fall + hold + .01);
      raise += (1 - raise) * beat.raise * spread;
      if (beat.seal || beat.bite) {
        const contact = envelope(dt + beat.lead, .096, .012, .095);
        if (beat.seal) press = max(press, contact);
        else bite = max(bite, contact);
      }
    }
  }
  cue.press = speech * press;
  cue.bite = speech * bite;
  cue.raise = speech * (raise + (1 - raise) * .59 * bite) * (1 - press);
  cue.jaw = speech * (open * (1 - .67 * bite) + .125 * bite) * (1 - press);
  cue.round = speech * round / max(1, weight) * (1 - .75 * press - .67 * bite);
}
