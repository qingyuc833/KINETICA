# KINETICA 功能分区

主导航只负责切换「共振实验」和「自由工坊」。练习从实验页的「小挑战」进入，研究工作台从练习列表底部打开独立标签页。新增功能时，先看使用者正在完成哪件事，再决定把操作放在哪里。

| 使用者要做的事 | 入口与负责模块 | 状态边界 |
| --- | --- | --- |
| 切换工作区、切换语言、打开工程 | [路由](main.tsx)、[公共栏](shell.tsx)、[语言](language.tsx) | 先校验文件，再切换到对应工作区。翻译只改变显示内容 |
| 静音与恢复声音 | [声音按钮](SoundButton.tsx)、[播放与音频时钟](workshop/player.ts) | 两个工作区在同一个页面内共享声音开关，重新载入时默认开启。开关独立于浏览器的音频许可、时间轴和音轨生成。用 `node tools/browser-sound.cjs` 检查播放、静音和重新计算期间的实际输出 |
| 播放、观察对照、拨动摆球 | [共振实验](resonance/ui.tsx)、[观察时刻](resonance/Observation.tsx)、[参数面板](resonance/Settings.tsx) | 各实验独立保存草稿。[峰值](resonance/metrics.ts)从当次物理采样中选取。调整初角、阻尼、几何与质量时展开对应分组 |
| 装配、绘图、合奏、分析 | [自由工坊](workshop/ui.tsx)、[部件编辑](workshop/editor.tsx)、[画布视图](workshop/CanvasView.tsx) | 机构修改写入工程历史。缩放、网格与吸附属于画布操作 |
| 从空白画布画出第一笔 | [分步搭建](workshop/Builder.tsx)、[连接与吸附](workshop/placement.ts)、[花形预览](workshop/Flowers.tsx) | 提示与放置共用同一个落点。临时轴只在界面里预览，确定末端后才写入历史。同一次放置在当前会话内可以一起撤销。导出的 history/1 保留逐个添加的动作 |
| 了解部件 | [部件用途与示例](workshop/partNotes.ts)、[交互演示](workshop/PartGuide.tsx) | 安装和编辑共用部件说明。两组示例使用工坊求解器和相同比例，独立播放，不写入工程历史 |
| 改接、复制与删除 | [连接点](workshop/editor.tsx)、[多选与依赖关系](workshop/selection.ts)、[删除预览](workshop/RemovalDialog.tsx) | 改接保持装配顺序。单独拆除只对后续均为电机或画笔且能接到原支点的情况开放。多项删除和保留连接的修改均写为一次 load，撤销时在本次会话里恢复所选部件 |
| 调整部件与预览 | [参数输入](workshop/Field.tsx)、[预览队列](workshop/sketch.ts)、[后台计算](workshop/worker.ts) | 拖动过程中最多保留一个执行中、一个待计算的预览。轮廓图只用于界面。松开后计算完整轨迹、图版与乐谱 |
| 做练习并查看反馈 | [小挑战](challenge/Challenges.tsx)、[接住能量](challenge/Catch.tsx)、[听摆猜位置](challenge/Prediction.tsx)、[慢放与提示](challenge/Replay.tsx)、[四题盲听](challenge/Blind.tsx) | 打开时暂停主实验。计时关卡从双生基础场景独立计算。提示与错题重练只属于练习，退出时取消播放 |
| 设计实验、答题 | [研究工作台](research/Research.tsx)、[实验条件](research/experiment.ts)、[答题](research/Trial.tsx) | 工作台单独挂载。按所选条件提供图像或录音，交卷后才显示结果 |
| 对照干预、复核结果 | [运动图](research/Motion.tsx)、[记录与分析](research/Results.tsx) | 复用积分器计算轨迹。每份记录保留当时的题包、条件和答题来源，关页前手动导出 |
| 导出公开题面、恢复清单、导入答卷 | [文件面板](research/PackDialog.tsx)、[文件交换](research/files.ts)、[离线工具](../research/README.md) | 公开题面 ZIP 与私有清单分别下载。恢复时按种子重建题包并校验。命令行和浏览器共用[评分协议](../research/protocol.cjs)、[节拍规则](../research/rhythm.cjs)和 [WAV 编码器](../research/wav.cjs) |

## 共享与隔离

- [双生和蝴蝶](resonance/physics.ts)使用双向受力模型。[工坊机构](workshop/dynamics.ts)按装配关系从上游向下游传递运动。两个工作区保留各自的物理假设与工程协议。
- [练习核心](challenge/engine.ts)调用共振积分器，从规定时窗内的状态生成过零短音和[定标图](challenge/diagram.ts)。网页练习与离线题包使用相同的初始图和音频。网页额外提供刻线与解题反馈，离线解码器只读取公开的 PNG 和 WAV。
- [构建脚本](../tools/build.cjs)从 TypeScript 构建独立网页和命令行核心。修改源码后用 `pnpm run build` 更新产物。`index.html`、`workshop.html` 和 `research.html` 内容相同，通过文件名或 URL 片段选择入口。进入 `#research` 时只加载工作台样式和组件，避免启动创作区的声音和后台计算。

## 界面变更时的检查

1. 打开默认实验，确认主要观察点和核心操作可直接使用。展开设置后用键盘修改参数，检查撤销和重做。
2. 在任一练习播放声音时按 Esc，确认原实验保持原时刻且不会继续播放练习声音。返回工坊后确认工程与时间轴仍在。
3. 使用中英文检查桌面和窄屏。菜单开启时按键不应触发底层编辑动作，点击画布关闭菜单不应添加部件。
4. 在工作台核对四种输入、统一交卷、答卷复评、对照曲线和导出文件。可用 `node tools/browser-research.cjs` 单独执行浏览器检查。用 `node tools/browser-first-steps.cjs` 检查峰值定位、定格、慢放、重练、连听、花瓣数和手动装笔。用 `node tools/browser-editing.cjs` 检查取消放置、组合撤销、接臂移笔、预览和手机编辑。用 `node tools/browser-parts.cjs` 检查九种部件的对比演示、改接、多选、删除与恢复，并核对导出的操作记录。

## 验证与交付

在项目根目录按[构建说明](../README.zh-CN.md#构建与测试)安装依赖。提交前运行 `pnpm run check`，依次执行构建、`pnpm test`、`pnpm run test:p0` 和 `pnpm run ui`。局部回归时先运行 `pnpm run build`，再选择下表的命令。

| 范围 | 命令 |
| --- | --- |
| 双语入口、工作区切换、工程互通和实际音频输出 | `pnpm run ui:core` |
| 轨迹生长、作品库、搭建、预览和部件操作 | `pnpm run ui:workshop` |
| 小挑战、研究工作台、首次操作和花瓣模板 | `pnpm run ui:experiments` |
| R0 离线题包、规则解码与评分，自动重建核心 | `pnpm run test:research` |

源码和示例保存在 `main`，独立网页由 `gh-pages` 单独发布。将生成的题包、实验记录和临时渲染文件放在本地 `output/` 下。私有清单和完整报告包含答案，分享题面时只使用公开包。
