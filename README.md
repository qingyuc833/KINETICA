# KINETICA

**Give a pendulum a push. Watch it draw. Hear it play.**

[Open KINETICA](https://qingyuc833.github.io/KINETICA/) · [Build a machine](https://qingyuc833.github.io/KINETICA/#workshop) · [Download the offline app](https://github.com/qingyuc833/KINETICA/archive/refs/heads/gh-pages.zip) · [简体中文](README.zh-CN.md)

[![Two pendulums exchange energy through a spring. Their movements draw intertwined lines on a rotating canvas.](media/twins.webp)](https://qingyuc833.github.io/KINETICA/)

KINETICA is a browser playground for physics, drawing and music. Drag a bob, change a spring or move a pivot. The same simulation drives the mechanism, the drawing and the score. You can rewind to the exact moment a line bends or a note sounds.

## Try a 16-second experiment

1. In **Twins**, jump to **4 s**. The right bob holds about 98% of the total energy. At **15 s**, the left bob has taken back about 97%.
2. Choose **Compare**. The second pair starts in the same position with the spring removed. Listen to **A** and **B**, then drag a bob in A. Both pairs receive the same push at the same instant.
3. Switch to **Butterfly**. The two double pendulums start just **0.01°** apart at the second joint. With the default settings, the tips start 0.13 mm apart and are 2.15 m apart at 12 s.

The rotating canvas maps the horizontal motion of the two rods onto two axes. Colored threads follow that path as the paper turns. The charts and CSV export give you the underlying measurements.

## Make a drawing machine

[![Night Orbit open in Workshop, with a motor-driven pendulum, two pen paths and the score timeline](media/workshop.png)](https://qingyuc833.github.io/KINETICA/#workshop)

Open **Workshop** and start with **Night Orbit**. Choose **Grow**, press **R** to replay and change the pendulum length. Follow the trace as it forms, then try **Compare without damping**. You can also start from an empty canvas and connect motors, gears, pendulums, springs and pens.

- **Play offline** by unzipping the [browser build](https://github.com/qingyuc833/KINETICA/archive/refs/heads/gh-pages.zip) and opening `index.html`. The other entry, `workshop.html`, opens directly in Workshop. Each file works on its own.
- **Sound** is on by default. If your browser waits for a gesture, click **Enable sound** or interact with the experiment. KINETICA remembers your mute and language choices when local storage is available. The first visit opens in English.
- **Save your work** with **Export** or **Ctrl+S**. Drafts live in your browser. Keep a project JSON to move between devices or restore a piece after clearing browser data. No account or upload is required.
- **Take the result with you.** Resonance exports a PNG, a CSV and a stereo WAV. Workshop offers SVG prints, a score, motion samples, an edit history and audio. The [example projects](examples) can be opened with **Import**.

## Build and test

The public source lives on `main`. The standalone HTML builds live on [`gh-pages`](https://github.com/qingyuc833/KINETICA/tree/gh-pages). Development was tested with Node.js 24 and pnpm 11.

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm test
pnpm run test:p0
pnpm run ui
```

The build type-checks the TypeScript and bundles the React UI, workers, styles and audio engine into each HTML file. Open `index.html` locally after building. The browser tests use Playwright with an installed Google Chrome. Run `pnpm run preview` to regenerate the README visuals.

To render a Workshop project without a browser, choose a new output directory.

```sh
node workshop-cli.cjs inspect examples/v07/halo.json
node workshop-cli.cjs render examples/v07/halo.json output/night-orbit
```

### How it works

| Area | Implementation |
| --- | --- |
| [Resonance](src/resonance) | Two coupled pendulums or one double pendulum, simulated in pairs for comparison. Each run records 3,841 samples over 16 seconds at 240 Hz. |
| [Workshop](src/workshop) | A mechanism editor with driven supports, trace rendering, local projects and undo history. Parts can drive downstream parts. The loads do not feed back into the driving motor. |
| [Sound](src/resonance/sound.ts) | Motion events such as turns, crossings and pushes become notes. Web Audio plays the generated stereo samples. |
| [Tests](tools) | Physics and audio checks, browser interactions, file round trips and SHA-256 comparisons against 84 reference outputs. |

The double-pendulum comparison demonstrates sensitivity over a finite interval. Long-term predictions and arbitrary rigid-body collisions are outside the model.

## License

[MIT](LICENSE) © 2026 qingyuc833
