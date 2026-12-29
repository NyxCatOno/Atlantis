// Exercise the actual spray vertex functions with WebGL2 transform feedback.
// Pass the Vite development URL so the probe can import the source module.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const base = new URL(process.argv[2] || 'http://127.0.0.1:5173/');
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });

async function sample() {
  const { spray, updateSpray, swellPhase, waveSurface, sprayFlight, dropPhysics } = await import('/src/surf.js');
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) throw new Error('WebGL2 not available');

  function stage(type, text) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  const program = gl.createProgram();
  gl.attachShader(program, stage(gl.VERTEX_SHADER, `#version 300 es
    #define IMPACT_POINTS
    #define AIRBORNE_CONTACTS
    precision highp float;
    uniform float time;
    uniform vec3 cameraPosition;
    layout(location=0) in vec3 origin;
    layout(location=1) in vec4 launch;
    out vec4 hit;
    out vec4 check;
    ${swellPhase}
    ${waveSurface}
    ${sprayFlight}
    ${dropPhysics}
    void main() {
      gl_Position = vec4(0.,0.,0.,1.);
      hit = vec4(0.,0.,-1.,0.);
      check = vec4(0.);
      if (origin.y<.5 && distance(cameraPosition.xz,origin.xz)>9.) return;
      vec2 point, velocity;
      float elapsed, energy;
      if (!dropContact(point,elapsed,energy,velocity)) return;
      Parcel parcel;
      if (!releaseParcel(parcel)) return;
      vec3 speed;
      vec3 p = flightAt(parcel,parcel.age-elapsed,speed);
      // Reconstruct the true surface independently with five inversion
      // steps, without the fast approximation used in the live solver.
      vec2 param = point;
      vec3 off;
      vec2 gradient;
      for (int i=0;i<5;++i) {
        waveAt(param,time-elapsed,off,gradient);
        param = point-off.xz;
      }
      hit = vec4(point,elapsed,energy);
      check = vec4(abs(p.y-off.y),speed.y,distance(p.xz,point),distance(speed.xz,velocity));
    }`));
  gl.attachShader(program, stage(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    out vec4 color;
    void main() { color = vec4(0.); }`));
  gl.transformFeedbackVaryings(program, ['hit', 'check'], gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.RASTERIZER_DISCARD);
  const feedback = gl.createBuffer();
  const errors = [];
  const drift = [];
  const timeErrors = [];
  let count = 0;
  let invalid = 0;
  let upward = 0;
  let mismatch = 0;
  let reflectedMismatch = 0;
  const times = gl.getUniformLocation(program, 'time');
  const eye = gl.getUniformLocation(program, 'cameraPosition');
  const attributes = [gl.createBuffer(), gl.createBuffer()];
  const clock = { value: 0 };
  const group = spray({ time: clock });
  const banks = group.children;
  const { collisionTable, hasCollisions } = group.userData.encounters.uniforms;
  const enabled = gl.getUniformLocation(program, 'hasCollisions');
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const contacts = {
    deflected: 0, merged: 0, duplicated: 0, shattered: 0, sheetChildren: 0, collisionChildren: 0,
  };
  const sites = [[154.97, .79, 6386.76], [-154.97, .79, 6386.76], [148, 1, 6467], [-148, 1, 6467]];
  const counts = [];
  for (const site of sites) {
    const [x, y, z] = site;
    const camera = { position: { x, y, z }, userData: { quality: { percent: 50 } } };
    const before = count;
    const bank = banks.find((item) => item.userData.side === Math.sign(site[0]));
    const { geometry } = bank.children[1];
    const n = geometry.attributes.origin.count;
    const birth = new Float32Array(n);
    const result = new Float32Array(n * 8);
    const previous = new Float32Array(n * 8);
    const reflected = new Float32Array(n * 8);
    ['origin', 'launch'].forEach((name, i) => {
      const a = geometry.attributes[name];
      gl.bindBuffer(gl.ARRAY_BUFFER, attributes[i]);
      gl.bufferData(gl.ARRAY_BUFFER, a.array, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, a.itemSize, gl.FLOAT, false, 0, 0);
    });
    gl.uniform3fv(eye, site);
    gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, feedback);
    gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, result.byteLength, gl.STREAM_READ);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, feedback);
    function capture(buffer) {
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, n);
      gl.endTransformFeedback();
      gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER, 0, buffer);
    }
    for (let j = 0; j < 80; j += 1) {
      clock.value = j * .05;
      updateSpray(group, camera, true);
      const { data, width, height } = collisionTable.value.image;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, data);
      gl.uniform1i(enabled, Number(hasCollisions.value));
      gl.uniform1f(times, clock.value);
      capture(result);
      // Reflecting the eye in the mean water plane must not re-launch
      // nearby drops from a different crest or alter their return time.
      if (j % 8 === 0) {
        gl.uniform3f(eye, site[0], -site[1], site[2]);
        capture(reflected);
        gl.uniform3fv(eye, site);
        if (!reflected.every((value, i) => value === result[i])) reflectedMismatch += 1;
      }
      for (let i = 0; i < result.length; i += 8) {
        if (result[i + 2] < 0) continue;
        count += 1;
        const index = (i / 8) * 16;
        if (clock.value - data[index + 10] < 2.22) {
          const kind = data[index + 11];
          if (kind === 1) contacts.deflected += 1;
          if (kind === 2) contacts.merged += 1;
          if (kind === 3) contacts.shattered += 1;
          if (kind === 5) contacts.sheetChildren += 1;
          if (kind === 6) contacts.collisionChildren += 1;
          if (i / 8 >= geometry.instanceCount) invalid += 1;
          if (kind < 0) contacts.duplicated += 1;
        }
        if (!result.subarray(i, i + 8).every(Number.isFinite)
          || result[i + 2] > .5001 || result[i + 3] < 0 || result[i + 3] > 1.001) invalid += 1;
        if (result[i + 5] > 0) upward += 1;
        if (result[i + 6] > .0006 || result[i + 7] > .0001) mismatch += 1;
        errors.push(result[i + 4]);
        // Each impact persists briefly. Its original point and time must
        // not creep along the surface as the free wave moves underneath.
        // Each new one-second prediction may compact the child slots.
        // Compare the same physical drop, not the previous slot tenant.
        if (j && previous[i + 2] >= 0 && data[index + 10] === birth[i / 8]) {
          drift.push(Math.hypot(result[i] - previous[i], result[i + 1] - previous[i + 1]));
          timeErrors.push(Math.abs(result[i + 2] - previous[i + 2] - .05));
        }
        birth[i / 8] = data[index + 10];
      }
      previous.set(result);
    }
    counts.push(count - before);
  }
  function stats(values) {
    values.sort((a, b) => a - b);
    return {
      median: values[Math.floor(.5 * values.length)],
      p99: values[Math.floor(.99 * values.length)],
      max: values.at(-1),
    };
  }
  return {
    samples: count, counts, contacts, invalid, upward, mismatch, reflectedMismatch, gl: gl.getError(),
    heightMeters: stats(errors), driftMeters: stats(drift), timeSeconds: stats(timeErrors),
  };
}

try {
  // The page and Vite imports share an origin. No city assets are needed.
  const page = await browser.newPage();
  const blank = new URL('/check-drops.html', base).href;
  await page.route(blank, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(blank);
  const data = await page.evaluate(sample);
  console.log(data);
  assert.equal(data.gl, 0);
  assert.ok(data.counts.every((n) => n > 1000));
  assert.equal(data.invalid, 0);
  assert.equal(data.mismatch, 0);
  assert.equal(data.reflectedMismatch, 0);
  assert.ok(data.contacts.merged > 0 && data.contacts.deflected > 0);
  assert.ok(data.contacts.shattered > 0 && data.contacts.collisionChildren > 0);
  assert.ok(data.contacts.sheetChildren > 0);
  assert.equal(data.contacts.duplicated, 0);
  assert.equal(data.upward, 0);
  assert.ok(data.heightMeters.p99 < .002 && data.heightMeters.max < .01);
  assert.ok(data.driftMeters.p99 < .001 && data.driftMeters.max < .01);
  assert.ok(data.timeSeconds.p99 < .001 && data.timeSeconds.max < .01);
  const field = await page.evaluate(async () => {
    const { default: readContacts } = await import('/scripts/readContacts.js');
    return readContacts();
  });
  console.log(field);
  assert.equal(field.gl, 0);
  assert.equal(field.invalid, 0);
  assert.equal(field.repeat, true);
  assert.ok(field.footprints.every((n) => n > 5));
  assert.deepEqual(field.frames.map(({ width }) => width), [512, 512, 768, 1024, 512]);
  const [first, calm, , high] = field.frames;
  assert.ok(first.slopes > 100 && first.bubbles > 100);
  assert.equal(calm.slopes + calm.bubbles, 0);
  assert.ok(high.slopes > first.slopes && high.bubbles > first.bubbles);
} finally {
  await browser.close();
}
