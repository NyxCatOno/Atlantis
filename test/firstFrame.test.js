import assert from 'node:assert/strict';
import test from 'node:test';
import firstFrame from '../src/firstFrame.js';

function setup(t, replies) {
  const events = new EventTarget();
  const history = [];
  const fence = {};
  const gl = {
    NO_ERROR: 0, TIMEOUT_EXPIRED: 1, WAIT_FAILED: 2, CONDITION_SATISFIED: 3,
    SYNC_GPU_COMMANDS_COMPLETE: 4,
    fenceSync: (code, flags) => {
      assert.equal(code, gl.SYNC_GPU_COMMANDS_COMPLETE);
      assert.equal(flags, 0);
      history.push('fence');
      return fence;
    },
    flush: () => history.push('flush'),
    clientWaitSync: (token, flags, duration) => {
      assert.equal(token, fence);
      assert.equal(flags + duration, 0);
      history.push('poll');
      return replies.shift() ?? gl.CONDITION_SATISFIED;
    },
    deleteSync: (token) => {
      assert.equal(token, fence);
      history.push('free');
    },
    getError: () => gl.NO_ERROR,
    isContextLost: () => false,
  };
  const view = {
    renderer: { getContext: () => gl, debug: { onShaderError: null } },
    render(delta, elapsed) {
      assert.equal(delta, 0);
      assert.equal(elapsed, 0);
      history.push('draw');
    },
  };
  const previous = { window: globalThis.window, frame: globalThis.requestAnimationFrame };
  globalThis.window = events;
  globalThis.requestAnimationFrame = (fn) => setImmediate(fn);
  t.after(() => {
    globalThis.window = previous.window;
    globalThis.requestAnimationFrame = previous.frame;
    assert.equal(view.renderer.debug.onShaderError, null);
  });
  const progress = (percent) => history.push(percent);
  return { gl, view, events, history, progress };
}

test('載入畫面等待反射、第二幀和 GPU 完成才會到 100%，預繪不推進時鐘', async (t) => {
  const { view, progress, history } = setup(t, [1, 1, 3]);
  await firstFrame(view, progress);
  assert.deepEqual(history, [91, 'draw', 97, 'draw', 'fence', 'flush', 'poll', 'poll', 'poll', 'free', 100]);
});

test('進場前旋轉螢幕會先依新尺寸重新合成', async (t) => {
  const { view, events, history } = setup(t, []);
  await firstFrame(view, (percent) => {
    if (percent === 97 && history.length === 1) events.dispatchEvent(new Event('resize'));
  });
  assert.equal(history.filter((item) => item === 'draw').length, 4);
  assert.equal(history.filter((item) => item === 'free').length, 2);
});

test('只在首次彩現前預熱一次另一種模式，重設尺寸不重複編譯', async (t) => {
  const { view, progress, history, events } = setup(t, []);
  view.warmAlternate = () => history.push('warm');
  await firstFrame(view, (percent) => {
    progress(percent);
    if (percent === 97 && history.filter((entry) => entry === 97).length === 1) {
      events.dispatchEvent(new Event('resize'));
    }
  });
  assert.deepEqual(history.slice(0, 4), [89, 'warm', 91, 'draw']);
  assert.equal(history.filter((entry) => entry === 'warm').length, 1);
  assert.equal(history.filter((entry) => entry === 'draw').length, 4);
});

test('GPU 等候失敗、繪製錯誤與顯示中斷都不會開放進場', async (t) => {
  const { gl, view, progress, history } = setup(t, [2]);
  await assert.rejects(firstFrame(view, progress), /interrupted/);
  gl.getError = () => 1282;
  await assert.rejects(firstFrame(view, progress), /WebGL error 1282/);
  gl.isContextLost = () => true;
  await assert.rejects(firstFrame(view, progress), /interrupted/);
  assert.equal(history.includes(100), false);
  assert.equal(history.filter((item) => item === 'free').length, 3);
});
