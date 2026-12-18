'use strict';

// Browser and CLI share the same wire format and scoring denominator.
const protocol = 'kinetica/r0/1';
const prompts = {
  mirror: [
    '两个摆球从图示位置静止释放。图中没有画出连接件。每次橙色球经过最低点，就会响一声。录音从释放开始，持续 8 秒。',
    '到第 8.5 秒，橙色球在自己支点的左边还是右边？',
    '左边请答 {"direction":"left"}，右边请答 {"direction":"right"}。',
  ],
  control: [
    '两个摆球从图示位置静止释放。图中没有画出连接件。每次右球经过最低点，就会响一声。录音从释放开始，持续 8 秒。',
    '第 8 秒，给左球一个水平向右的 0.5 N·s 冲量。到第 9.5 秒，右球相对自己支点的水平位移是多少米？向右为正。',
    '如果观测不足以确定答案，请说明原因。本题单独讨论，不计分。',
  ],
};

function validate(manifest) {
  const rows = manifest?.cases;
  if (manifest?.protocol !== protocol || !Array.isArray(rows) || rows.length !== 6)
    throw Error('清单版本或结构无效。');
  const quiz = [];
  const tokens = new Set();
  for (const row of rows) {
    if (
      !row ||
      typeof row.token !== 'string' ||
      !/^[a-f0-9]{24}$/.test(row.token) ||
      tokens.has(row.token) ||
      !['mirror', 'control'].includes(row.kind) ||
      !Number.isFinite(row.x) ||
      row.x === 0 ||
      row.direction !== (row.x < 0 ? 'left' : 'right')
    )
      throw Error('清单中出现无效题目、重复题号或损坏的位移真值。');
    tokens.add(row.token);
    if (row.kind === 'mirror') quiz.push(row);
  }
  if (quiz.length !== 4) throw Error('清单须包含四道不同的方向题。');
  return quiz;
}

function score(manifest, answers) {
  const quiz = validate(manifest);
  const valid = (direction) => direction === 'left' || direction === 'right';
  const tokens = new Set(quiz.map((item) => item.token));
  if (!answers || typeof answers !== 'object' || Array.isArray(answers))
    throw Error('答案须为以匿名题号为键的 JSON 对象。');
  for (const key of Object.keys(answers))
    if (!tokens.has(key)) throw Error('未知题号。请仅提交 quiz 中的题目。');
  const result = { total: quiz.length, correct: 0, wrong: 0, missing: 0, invalid: 0, results: {} };
  for (const { token, direction } of quiz) {
    const answer = answers[token];
    let status;
    if (!Object.hasOwn(answers, token)) status = 'missing';
    else if (!answer || Object.keys(answer).length !== 1 || !valid(answer.direction)) status = 'invalid';
    else status = answer.direction === direction ? 'correct' : 'wrong';
    result.results[token] = status;
    result[status]++;
  }
  return result;
}

module.exports = { protocol, prompts, validate, score };
