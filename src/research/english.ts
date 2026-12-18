export const researchEnglish = {
  看自动解题演示: 'See an automatic comparison',
  '先用原录音，再调换录音。比较同一条节拍规则两次能答对几题。':
    'Run one rhythm rule twice, first with the original clips and then with swapped audio. Compare its scores.',
  '点选一题，拖动时间轴，看看橙球在 8.5 秒前有没有再次越过竖线。':
    'Select a question and scrub to check whether the orange bob crossed the vertical again before 8.5 s.',
  正确方向: 'Key',
  '图和正确答案都没变。交换录音后，规则推算的换边时间错了，所以选了相反方向。':
    'The images and answers stayed the same. Swapping the audio changed the predicted crossing time and reversed the choices.',
  '规则先看绿球在哪边，再用最后两响的间隔估计下一响。切换到错配声音，看看分数怎么变。':
    'The rule uses the green bob’s starting side and the last interval to predict the next crossing. Select Swapped audio to see how the score changes.',
  '同一张起点图配上不同的弹簧，8.5 秒时橙球可能落在相反两侧。只看图，没法唯一确定方向。':
    'The same image can end on opposite sides at 8.5 s with different springs. The image alone cannot settle the question.',
  '两组动作像照镜子一样左右相反，声音却完全一样。只听节拍，分不清起步的方向。':
    'Mirror-image motions produce identical audio. Rhythm alone cannot reveal the starting direction.',
  '每响一声，橙球就换一次边。曲线上方代表右侧，下方代表左侧。浅色区是录音结束后的运动。':
    'Orange changes sides at each note. Above the midline is right, below it is left. The shaded area comes after the recording.',
  '推一下左球，右球会怎样？': 'Push the left bob. What happens on the right?',
  '两组都从 −40° 松手，只有一组连着弹簧。第 8 秒，同时把两组的左球向右推一下（冲量 0.5 N·s）。':
    'Both pairs start at −40°. Only one has a spring. At 8 s, both left bobs receive a 0.5 N·s push to the right.',
  推一下: 'Push',
  '前 8 秒，两球同步摆动，弹簧没有被拉长或压缩。有无弹簧，看到的起点和听到的节奏都一样。':
    'For 8 seconds the bobs swing in sync. The spring never stretches or compresses. The starting picture and rhythm are identical with or without it.',
  '推一下之后，弹簧把左球的运动传给右球。拖动时间轴看浅色区，两条轨迹就从这里开始分开。':
    'After the push, only the spring passes the change to the right bob. Scrub through the shaded region to see the paths diverge.',
  正下方: 'Centered',
  再过竖线: 'Next crossing',
  下次过零: 'Next crossing',
  图像与声音: 'Image + audio',
  仅图像: 'Image only',
  仅声音: 'Audio only',
  错配声音: 'Swapped audio',
  '种子须为 1 至 256 字节。': 'Enter a seed of 1 to 256 bytes.',
  '请从本地 HTML 文件、localhost 或 HTTPS 打开工作台。':
    'Open the workbench from a local HTML file, localhost or HTTPS.',
  '文件超过 64 KiB。': 'File exceeds 64 KiB.',
  '请选择有效的 UTF-8 JSON 文件。': 'Choose a valid UTF-8 JSON file.',
  '清单与本版 R0 样例不一致。': 'The manifest does not match these R0 fixtures.',
  '清单版本或结构无效。': 'Invalid manifest version or structure.',
  '清单中出现无效题目、重复题号或损坏的位移真值。':
    'The manifest contains invalid or duplicate items or damaged ground truth.',
  '清单须包含四道不同的方向题。': 'A manifest must include four distinct direction questions.',
  '答案须为以匿名题号为键的 JSON 对象。':
    'Answers must be a JSON object keyed by anonymous question IDs.',
  '未知题号。请仅提交 quiz 中的题目。':
    'Unknown question ID. Restore the matching pack and submit only items from quiz.',
  观察时刻: 'Observation time',
  耦合摆演示: 'Coupled pendulums',
  '独立示例，不计分': 'Demo only · unscored',
  弹簧连接的两个摆球: 'Two pendulums linked by a spring',
  水平位移: 'Horizontal offset',
  左球: 'Left',
  右球: 'Right',
  两个摆球的水平位移: 'Horizontal offsets of both bobs',
  同相对照: 'In-phase control',
  不计分: 'Unscored',
  '同样的起点和声音，能预测干预后的运动吗？': 'Same image and sound. What happens after a push?',
  '两个摆球都从 −40° 释放。第 8 秒，给左球一个向右的 0.5 N·s 冲量。':
    'Both bobs start at −40°. At 8 seconds the left bob receives a 0.5 N·s impulse to the right.',
  右球水平位移: 'Right bob offset',
  两条轨迹的距离: 'Absolute difference',
  右球位置差: 'Right bob separation',
  冲量时刻: 'Impulse',
  看结果: 'Outcome',
  '干预前，两球同步摆动，弹簧长度不变。两种刚度给出相同的释放图和录音。':
    'Before the impulse, both bobs swing in phase. The spring length stays constant. Both stiffness settings give the same image and recording.',
  '冲量打破同步后，右球运动出现差异。只凭先前的图和声音，无法唯一确定干预后的位移。':
    'The impulse breaks the symmetry. The right bob follows different paths, so the earlier observations alone cannot determine its final offset.',
  橙球真实轨迹: 'Actual orange bob path',
  观测结束: 'End of input',
  判定时刻: 'Score',
  '已切换题包。后续答题、导出和评分都使用这组题号。':
    'Pack updated. Trials, exports and grading now use these IDs.',
  '文件处理失败。': 'Could not process the file.',
  题包与评分: 'Packs & grading',
  当前题包种子: 'Current pack seed',
  应用: 'Apply',
  换一组题号: 'New IDs',
  撤销编辑: 'Cancel edit',
  从私有清单恢复题号: 'Restore IDs from a private manifest',
  导出标准题包: 'Export standard pack',
  '公开包包含 4 道图声题和 2 道对照题，均为中文。只分享公开题面，私有清单含答案。':
    'Four image-and-audio trials and two controls, with Chinese prompts. Share only public items. The private manifest includes answers.',
  '公开题面 ZIP': 'Public ZIP',
  '私有清单 JSON': 'Private JSON',
  导入答卷评分: 'Grade an answer file',
  '先恢复对应题包，再选择答题时使用的条件。答卷只包含题号和方向，漏答也计入分母。':
    'Restore the matching pack and select the condition used. Submit only IDs and directions. Skipped questions still count.',
  实验条件: 'Trial condition',
  '选择答卷 JSON': 'Open answers JSON',
  方向预测: 'Prediction',
  结果分析: 'Results',
  '看释放图，听前 8 秒的录音。橙球每经过一次最低点就响一声。':
    'See the starting pose and hear the first 8 seconds. Each note marks a crossing by the orange bob.',
  '只看释放瞬间的图像。四道题均不提供录音。':
    'See only the release image. All four recordings are withheld.',
  '只听前 8 秒的录音。四道题均不显示释放图。':
    'Hear only the first 8 seconds. All four images are withheld.',
  '保留释放图和原答案，换成另一种弹簧刚度下的录音。':
    'Keep the image and original answer. Swap in audio from the other spring stiffness.',
  '无法读取样例的图像或节拍。': 'Could not decode the release image or recording.',
  跨模态物理实验: 'Multimodal physics',
  '只看起点或只听节拍，能判断 8.5 秒时橙球在哪一侧吗？':
    'Can the image or the rhythm alone predict which side the orange bob is on at 8.5 s?',
  '每组 4 题': '4 questions',
  开始答题: 'Start trial',
  运行节拍基线: 'Run rhythm baseline',
  '用同一条规则自动解题，对比原录音与错配录音的得分。':
    'Compare automatic scores from the same rule with matched and swapped recordings.',
  '四道固定样例仅用于校准。换种子只改变题号和顺序。':
    'Four fixed calibration items. Seeds change only IDs and order.',
  '仅在本机运行，关闭或刷新前请导出记录。': 'Local only. Export before closing or reloading.',
  手动作答: 'Manual',
  节拍基线: 'Rhythm baseline',
  导入答卷: 'Imported',
  答错: 'Wrong',
  漏答: 'Skipped',
  无效: 'Invalid',
  还没有实验记录: 'No trials yet',
  '完成一次答题，或让节拍规则分别处理原录音和错配录音。':
    'Answer four questions or run the rule on matched and swapped recordings.',
  设置实验: 'Set up a trial',
  '每次评分都包含四道题。选择一行查看橙球相对支点的位移，向右为正。':
    'All four questions count. Select a row to see the offset from the pivot. Right is positive.',
  导出全部记录: 'Export all results',
  再做实验: 'New trial',
  本页记录: 'Trials on this page',
  导出答卷: 'Save answers',
  题目: 'Item',
  回答: 'Answer',
  真值: 'Key',
  结果: 'Result',
  '本组交换了录音。图中显示原系统的真实轨迹，按原答案评分。':
    'The audio was swapped. The plot and answer key use the original physical system.',
  '规则只读取绿色球的起点和录音，按末两声的间隔推算下一次过零。':
    'The rule reads only the green bob’s release position and the recording. It uses the last interval to predict the next crossing.',
  '浅色区为观测结束后的运动。拖动时间轴，检查判定时刻之前是否再次过零。':
    'The shaded area follows the observation. Scrub to check for another crossing before scoring.',
  '记录只保留在本页。全部记录含种子和答案，请勿发给答题者。':
    'Results last until reload. Keep the full export private. It includes seeds and answers.',
  '四题结果仅用于检查流程，不能据此判定物理理解能力。':
    'Four calibration items cannot establish physical understanding.',
  播放录音: 'Play clip',
  录音进度: 'Recording progress',
  '播放失败，请检查声音设备后重试。': 'Playback failed. Check your audio device and try again.',
  '还有未答题，仍按四题评分。确认交卷吗？': 'Some answers are blank. All four count. Submit anyway?',
  '退出会丢弃本组未提交的答案，确认退出吗？': 'Discard the unsubmitted answers and exit this trial?',
  退出答题: 'Exit trial',
  进度: 'Progress',
  交卷后统一评分: 'Scored on submission',
  '两球从静止释放。请判断橙球相对自己支点竖线的方向。':
    'Both bobs start at rest. Choose the side relative to the vertical through the orange bob’s pivot.',
  '前 8 秒内，橙球每次经过最低点都会响一声。':
    ' Each note in the first 8 seconds marks a crossing of the lowest point.',
  '本组使用另一种刚度下的录音，请按原系统作答。':
    ' The audio is from the other stiffness setting. Answer for the original system.',
  支点左侧: 'Left of pivot',
  支点右侧: 'Right of pivot',
  上一题: 'Back',
  清除选择: 'Clear',
  交卷评分: 'Submit',
  跳过: 'Skip',
};
