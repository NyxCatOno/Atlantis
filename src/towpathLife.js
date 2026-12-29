import { landings } from './breakwater.js';
import { sequence } from './peopleMesh.js';

const { PI, sin, cos } = Math;
const first = 1388;
const last = 6326;
const deck = 12.006;

// The quay cap spans 24.95–28.05. Leave enough room for a shoulder, even
// where the stairs meet the coping. The low loading platforms have their own map.
export function onTowpath(x, z, radius) {
  return z > first + radius && z < last - radius
    && Math.abs(x) > 25.04 + radius && Math.abs(x) < 28.05 - radius;
}

export function towpathLife(api, seed) {
  const random = sequence(seed);
  for (const side of [-1, 1]) {
    const docks = landings.filter((site) => site.side === side);
    const group = (x, z, angle, pace, look = false, talk = false) => {
      const person = api.stop(x, deck, z, angle, Math.floor(random() * 12), talk, look);
      person.speed = pace;
      person.towpath = true;
      return person;
    };
    let end = first;
    function along(a, b) {
      let z = a + 2 + random() * 8;
      while (z < b - 3) {
        const chance = random();
        const direction = random() < .5 ? 1 : -1;
        const heading = (direction > 0 ? 0 : PI) + .15 * (random() - .5);
        const pace = .86 + .66 * random();
        const across = 26.52 + (random() - .5) * 1.57;
        if (chance < .14) {
          group(side * (25.63 + .35 * random()), z, -side * PI / 2 + random() - .5, 0, true);
        } else if (chance < .46) {
          const lead = group(side * (25.97 + .24 * random()), z, heading, pace);
          const friend = group(side * (27.1 + .19 * random()), z - direction * (.2 + .78 * random()), heading, pace);
          friend.arrival = lead.arrival;
        } else {
          group(side * across, z, heading, pace);
        }
        z += 3.7 + 13 * random() ** 2 + 23 * random() ** 4;
      }
    }
    for (const site of docks) {
      const radius = site.length * .5;
      api.setKind('street');
      along(end, site.z - radius);
      // Conversation groups and people waiting for a delivery leave the stair
      // mouth clear. Their activity follows the cargo schedule on that wharf.
      api.setKind('freight');
      const turn = random() * .74 - .37;
      const x = side * (26.34 + .65 * random());
      const z = site.z + (random() - .5) * 6;
      const a = group(x - .69 * sin(turn), z - .69 * cos(turn), turn + .15, 0, false, true);
      const b = group(x + .69 * sin(turn), z + .69 * cos(turn), turn + PI - .2, 0, false, true);
      b.arrival = a.arrival;
      for (const offset of [-1, 1]) {
        const p = site.z + offset * (radius - 6.4 - random() * 3);
        group(side * (25.54 + random() * .44), p, -side * PI / 2 + random() - .5, 0, true);
        group(side * (26.85 + random() * .65), p + 1.6, offset > 0 ? PI : 0, .83 + .42 * random());
      }
      end = site.z + radius;
    }
    api.setKind('street');
    along(end, last);
  }
}
