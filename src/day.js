import { MathUtils, Vector3 } from 'three';

const { smoothstep } = MathUtils;
const { sin, cos, PI } = Math;
// Equinox. Sunrise to sunset and sunset to sunrise each take 150 real seconds.
export const daySeconds = 300;
export const wrapHour = (hour) => ((hour % 24) + 24) % 24;

// Approximate the extra path through a finite atmosphere relative to
// local noon. A low sun loses more blue than red. Return relative energy
// separately so that the disc and the directional lamp share one tint.
export function solarBeam(y, tint) {
  const elevation = Math.max(0, y);
  const length = Math.max(0, 1 / Math.hypot(elevation, .047) - 1 / Math.hypot(.719, .047));
  tint.setRGB(1, .928 * Math.exp(-.138 * length), .827 * Math.exp(-.315 * length));
  return smoothstep(y, -.027, .11) * Math.exp(-.049 * length);
}

export function skyTime(hour, state = { sun: new Vector3(), moon: new Vector3() }) {
  state.hour = wrapHour(hour);
  const angle = (state.hour - 6) * PI / 12;
  // 架空海島的春分日。東方為 +X，南方為 +Z。偏離正對日的月亮稍早升起。
  const elevation = 0.719 * sin(angle);
  const bearing = angle - 0.398 * sin(2 * angle);
  const horizontal = Math.sqrt(1 - elevation * elevation);
  state.sun.set(cos(bearing) * horizontal, elevation, sin(bearing) * horizontal);
  const moonAngle = angle + PI + 0.182;
  state.moon.set(cos(moonAngle), 0.781 * sin(moonAngle), 0.625 * sin(moonAngle)).normalize();
  state.daylight = smoothstep(elevation, -0.126, 0.313);
  state.night = smoothstep(-elevation, -0.026, 0.158);
  // 日落前陸續點燈，晨曦時延續到日出。室外天色與人潮的時鐘保持獨立。
  state.lamplight = smoothstep(-elevation, -.198, .038);
  state.dusk = (1 - smoothstep(elevation, 0.007, 0.356)) * (1 - state.night);
  return state;
}

export default function dayClock(initial = 9) {
  const cycle = skyTime(initial);
  return {
    cycle,
    paused: false,
    set(hour) { return skyTime(hour, cycle); },
    advance(seconds) {
      if (!this.paused && seconds > 0) this.set(cycle.hour + seconds * 24 / daySeconds);
      return cycle;
    },
  };
}
