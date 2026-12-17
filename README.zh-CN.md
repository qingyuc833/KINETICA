# KINETICA

**拨一下摆球，看它画出轨迹，听它奏出旋律。**

[打开共振实验](https://qingyuc833.github.io/KINETICA/) · [进入自由工坊](https://qingyuc833.github.io/KINETICA/#workshop) · [下载离线版](https://github.com/qingyuc833/KINETICA/archive/refs/heads/gh-pages.zip) · [English](README.md)

[![双生实验中，两颗摆球通过弹簧交换能量，右侧的旋转画盘同步留下彩色线迹。](media/twins.webp)](https://qingyuc833.github.io/KINETICA/)

KINETICA 把力学实验、机械绘图和音乐放在同一个浏览器页面里。你可以改变支点、摆长和弹簧刚度，也可以在运动途中拨一下摆球。机械运动、画面和声音来自同一次计算。拖动时间轴，就能回到某条曲线转弯或某个音符响起的瞬间。

首次打开时界面使用英语。点顶部的 **中文** 即可切换，再点 **EN** 切回英语。浏览器允许本地存储时，会记住你的语言和静音选择。

## 先试一段 16 秒的实验

1. 打开「双生」，点 **4 s**。默认参数下，右球获得了约 98% 的总能量。再点 **15 s**，左球已经取回约 97%。
2. 点「平行对照」。B 组去掉了连接两球的弹簧。分别试听 A、B 两组，再拖动 A 组的摆球并松开。两组会在同一时刻受到相同的冲量。
3. 切到「蝴蝶」。两组双摆的第二杆初始角度只差 **0.01°**。使用默认参数时，两个末端起初只相隔 0.13 毫米，到第 12 秒已经相距 2.15 米。

「合绘」把两根杆的水平位移分别映射到画盘的两个坐标轴上。纸面缓缓旋转，画笔沿路径铺开多股彩色光丝。要查看物理量，可以读图表或导出 CSV。

## 在自由工坊搭一台绘图机

[![自由工坊里的《夜航星环》，一枚摆锤挂在电机末端，两支笔画出交叠的轨迹，下方是乐谱时间轴。](media/workshop.png)](https://qingyuc833.github.io/KINETICA/#workshop)

打开「自由工坊」，从《夜航星环》开始。选「生长」，按 **R** 从头重播，试着改变摆长，看看画笔怎样落下第一圈。再点「对照实验 · 去掉阻尼」，观察两条曲线怎样分开。也可以从空白画布开始，把电机、齿轮、摆锤、弹簧和画笔连在一起。

- **离线运行**时，解压[浏览器版](https://github.com/qingyuc833/KINETICA/archive/refs/heads/gh-pages.zip)，双击 `index.html` 即可。双击 `workshop.html` 会直接进入自由工坊。两个文件都能独立运行。
- **声音默认开启**。如果浏览器要求先交互，点一下声音按钮或操作实验，声音会从当前时刻接入。
- **保存作品**时，点「导出」或按 **Ctrl+S**。草稿保存在当前浏览器里。跨设备使用或清理浏览器数据前，请导出工程 JSON。整个过程无需注册或上传作品。
- **带走创作结果**时，共振实验可以导出 PNG、CSV 和立体声 WAV。自由工坊可以导出 SVG 图版、乐谱、运动采样、操作记录和音频。可通过「导入」打开[含拨动记录的双生实验](examples/v08/twins-gesture.json)或[工坊示例](examples/v07)。

## 构建与测试

源码放在 `main` 分支，可直接打开的网页放在 [`gh-pages` 分支](https://github.com/qingyuc833/KINETICA/tree/gh-pages)。开发环境使用 Node.js 24 和 pnpm 11。

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm test
pnpm run test:p0
pnpm run ui
```

构建时先检查 TypeScript 类型，再把 React 界面、后台计算线程、样式和音频引擎打包进 HTML。构建完成后，直接打开 `index.html`。浏览器测试通过 Playwright 调用本机的 Google Chrome。运行 `pnpm run preview` 可以重新生成本页的动画和截图。

也可以在命令行渲染工坊作品。请指定一个尚不存在的输出目录。

```sh
node workshop-cli.cjs inspect examples/v07/halo.json
node workshop-cli.cjs render examples/v07/halo.json output/night-orbit
```

## 计算原理和范围

| 模块 | 工作方式 |
| --- | --- |
| [共振实验](src/resonance) | 分别对弹簧耦合摆和双摆进行两组对照计算。每段 16 秒，以 240 Hz 采样，含首尾共 3,841 个时刻。 |
| [自由工坊](src/workshop) | 支持机构编辑、轨迹绘制、本地作品库和撤销历史。上游部件可以驱动下游部件，末端负载不会反过来影响驱动电机。 |
| [声音](src/resonance/sound.ts) | 把转向、经过竖直线和人为拨动等事件转成音符，由 Web Audio 播放合成的立体声。 |
| [测试](tools) | 覆盖物理和音频检查、浏览器操作、文件导入导出，并用 SHA-256 核对 84 份参考输出。 |

双摆实验展示的是有限时间内对初始条件的敏感性。模型的适用范围不包括长期精确预测和任意刚体碰撞。

## 许可

[MIT](LICENSE) © 2026 qingyuc833
