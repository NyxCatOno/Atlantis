const nextFrame = () => new Promise(requestAnimationFrame);

// 等候最後一批繪圖指令實際完成，不以延遲秒數猜測顯示卡的速度。
async function waitForGPU(gl) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) throw new Error('Could not create the first frame fence');
  try {
    gl.flush();
    let result;
    do {
      await nextFrame();
      result = gl.clientWaitSync(fence, 0, 0);
    } while (result === gl.TIMEOUT_EXPIRED);
    if (result === gl.WAIT_FAILED || gl.isContextLost()) {
      throw new Error('First frame was interrupted');
    }
    const error = gl.getError();
    if (error !== gl.NO_ERROR) throw new Error(`First frame WebGL error ${error}`);
  } finally {
    gl.deleteSync(fence);
  }
}

export default async function firstFrame({ renderer, render, warmAlternate }, progress) {
  const gl = renderer.getContext();
  let resized = false;
  const invalidate = () => { resized = true; };
  window.addEventListener('resize', invalidate);
  const { debug } = renderer;
  const previous = debug.onShaderError;
  debug.onShaderError = (context, program, vertex, fragment) => {
    throw new Error([context.getProgramInfoLog(program), context.getShaderInfoLog(vertex),
      context.getShaderInfoLog(fragment)].join('\n'));
  };
  try {
    if (warmAlternate) {
      progress(89, 'Preparing rendering modes');
      await nextFrame();
      warmAlternate();
    }
    do {
      resized = false;
      // 先在起始視角產生影圖、殿內反射及後製所需的歷史影像，再以同一時刻合成。
      progress(91, 'Preparing light and reflections');
      await nextFrame();
      render(0, 0);
      progress(97, 'Rendering the first view');
      await nextFrame();
      render(0, 0);
      await waitForGPU(gl);
      if (!resized) {
        progress(100, 'Ready');
        await nextFrame();
        await nextFrame();
      }
      // 改變視窗或旋轉手機會清空 WebGL 畫布，需在新的尺寸重新繪製。
    } while (resized);
  } finally {
    debug.onShaderError = previous;
    window.removeEventListener('resize', invalidate);
  }
}
