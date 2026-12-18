'use strict';

// Pure reader of 640 x 320 RGB pixels and 8 s of mono PCM. No answer key or solver.
function side(rows, filterBytes = 0) {
  const stride = 640 * 3 + filterBytes;
  if (rows.length !== 320 * stride) throw Error('RGB 图像尺寸不匹配。');
  // Locate the green ball from its colored area, independent of the case ID.
  let sum = 0,
    count = 0;
  for (let y = 0; y < 320; y++) {
    const row = y * stride;
    if (filterBytes && rows[row] !== 0) throw Error('R0 只支持无滤波的 PNG 行。');
    for (let x = 0; x < 640; x++) {
      const i = row + filterBytes + 3 * x;
      if (rows[i] === 23 && rows[i + 1] === 107 && rows[i + 2] === 93) {
        sum += x;
        count++;
      }
    }
  }
  if (count < 100 || Math.abs(sum / count - 320) < 170) throw Error('未找到向外偏转的绿色摆球。');
  return sum / count < 320 ? -1 : 1;
}

function detect(samples) {
  const length = samples.length;
  if (length !== 8 * 24000) throw Error('需要 8 秒的录音。');
  const frames = [];
  for (let i = 0; i < length; i++) {
    if (Math.abs(samples[i]) <= 1000) continue;
    frames.push(i / 100); // 100 audio samples per physics frame
    i += 4800 - 1; // Ignore the remainder of this note for 200 ms.
  }
  if (frames.length !== 9) throw Error('方向题应有 9 响，实际检出 ' + frames.length + ' 响。');
  return frames;
}

function extrapolate(sign, frames) {
  const step = frames.at(-1) - frames.at(-2);
  const count = frames.length + Math.floor((8.5 * 240 - frames.at(-1)) / step);
  return { direction: sign * (-1) ** count < 0 ? 'left' : 'right' };
}

module.exports = { side, detect, extrapolate };
