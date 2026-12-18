# KINETICA

**Give a pendulum a push. Watch it draw. Hear it play.**

[Open KINETICA](https://qingyuc833.github.io/KINETICA/) · [Build a machine](https://qingyuc833.github.io/KINETICA/#workshop) · [Download the offline app](https://github.com/qingyuc833/KINETICA/archive/refs/heads/gh-pages.zip) · [简体中文](README.zh-CN.md)

This guide covers the [latest source changes](CHANGELOG.md). The live app and offline download follow a separate publishing schedule. [Build from source](#build-and-test) to try everything described here.

[![Two pendulums exchange energy through a spring. Their movements draw intertwined lines on a rotating canvas.](media/twins.webp)](https://qingyuc833.github.io/KINETICA/)

KINETICA is a browser playground for physics, drawing and music. Drag a bob, change a spring or move a pivot. The same simulation drives the mechanism, the drawing and the score. You can rewind to the exact moment a line bends or a note sounds.

## Try a 16-second experiment

1. In **Twins**, jump to **4 s**. The right bob holds about 98% of the total energy. At **15 s**, the left bob has taken back about 97%.
2. Choose **Compare**. The second pair starts in the same position with the spring removed. Listen to **A** and **B**, then drag a bob in A. Both pairs receive the same push at the same instant.
3. Switch to **Butterfly**. The two double pendulums start just **0.01°** apart at the second joint. With the default settings, the tips start 0.13 mm apart and are 2.15 m apart at 12 s.

The rotating canvas maps the horizontal motion of the two rods onto two axes. Colored threads follow that path as the paper turns. The charts and CSV export give you the underlying measurements.

Open **Angles & damping** to change how the bobs start, or **Lengths, masses & gravity** to change the setup. On a phone, scroll below the canvas for these controls.

Pause or select a timestamp for a reading. The comparison button jumps to the right bob’s peak share of energy or the widest gap between tips. The peak updates when you edit the setup.

### Try a challenge

Select **Challenges** in Resonance. Each exercise leaves your experiment paused where you left it.

- **Predict the swing**. Use the optional hint, replay the last second in slow motion and retry missed questions.
- **Four listening trials**. Play A, B and X in sequence or replay one clip. Find the one that matches X.
- **Catch the energy**. Freeze when the orange bob reaches 90% of the energy. The spring changes across three rounds. Try half speed for extra time.

### Open the research workbench

Choose **Resonance → Challenges → Research workbench** or open `research.html` after building locally. The workbench opens separately from the two creative workspaces.

Try **See an automatic comparison** to compare matched and swapped recordings. To answer the questions yourself, choose an input condition under Prediction. Scoring happens after submission. In **In-phase control**, compare the two trajectories at 8 and 9.5 seconds. The four fixed questions calibrate the pipeline. Export your records before leaving the page.

## Make a drawing machine

[![Night Orbit open in Workshop, with a motor-driven pendulum, two pen paths and the score timeline](media/workshop.png)](https://qingyuc833.github.io/KINETICA/#workshop)

Open **Workshop** and start with **Night Orbit**. Choose **Grow**, press **R** to replay and change the pendulum length. Follow the trace as it forms, then try **Compare without damping**.

Choose **New → Add arm → Extend arm → Pen at tip** to draw your first flower. Switch between **Middle** and **Tip** to see how pen position shapes the petals. You can also start with a 5-, 7- or 11-petal flower and change the motor direction or turn count.

Choose **Draw by hand** and drag out an arm. Motors, pendulums and springs also support two taps, one for the pivot and one for the tip. Highlighted rods and pivots show where to connect. Esc cancels an unfinished placement.

Open **Parts guide** just left of **Examples** in the toolbar, or beside **Draw by hand** on a blank canvas. In the gear example, switch the right wheel from 40 to 20 teeth and count how many turns it makes per turn of the left wheel. The examples leave your project unchanged. You can also select a part and click **Try demo**, or tap the question mark beside the current placement step and return to that step.

When a pen covers a joint, select either part at the top of **Build**. Drag a slider to preview its path. Releasing it runs the full calculation, and **Ctrl + Z** undoes the entire adjustment. On phones, tap **Edit** under the canvas to keep the drawing in view while adjusting it.

- **Reattach** appears beside the current support when another attachment point is available. Choose a new support there, or click the current support’s name to edit it.
- **Copy** and **Delete** sit next to the part name. Use **Select several** to edit a group. If a deletion affects other parts, review the list first. Where the connections allow it, **Remove only the selected part** reattaches the following arms or pens to the previous support. This can change the path. Choose **Undo** to restore the original.

## Playback and files

- **Play offline** by unzipping the [browser build](https://github.com/qingyuc833/KINETICA/archive/refs/heads/gh-pages.zip) and opening `index.html` or `workshop.html`. Each HTML file works on its own.
- **Sound** starts enabled each time you open or reload the page. If your browser restricts autoplay, sound joins at the current time when you interact with the page. The speaker button toggles mute across workspaces without changing playback. Attach a pen to generate a track in Workshop. The first visit opens in English. KINETICA remembers your language when local storage is available.
- **Adjust the canvas** using **View** in the upper right of Workshop. Zoom or fit your work, and toggle the grid and snapping in Rig and Both. Focus mode hides the header and side panel.
- **Save your work** with **Export** or **Ctrl+S**. Drafts live in your browser. Keep a project JSON to move between devices or restore a piece after clearing browser data. No account or upload is required.
- **Take the result with you.** Resonance exports a PNG, a CSV and a stereo WAV. Workshop offers SVG prints, a score, motion samples, an edit history and audio. The [example projects](examples) can be opened with **Import**.

## Build and test

The public source lives on `main`. The standalone HTML builds live on [`gh-pages`](https://github.com/qingyuc833/KINETICA/tree/gh-pages). Development was tested with Node.js 24 and pnpm 11.

```sh
pnpm install --frozen-lockfile
pnpm run build
```

Open `index.html` for Resonance, `workshop.html` for Workshop or `research.html` for the research workbench. The build type-checks the TypeScript and bundles the React UI, workers, styles and audio engine into each file.

Run `pnpm run check` for a fresh build, simulation and research tests, regression checks and browser tests. Playwright uses an installed Google Chrome. Run `pnpm run preview` to regenerate the README visuals.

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
| [Challenges](src/challenge) | Practice timing, listening and prediction without changing the current experiment. On-screen ticks provide a visual cue for each note in the prediction exercise. |
| [Research workbench](src/research) and [offline tools](research/README.md) | Browser and CLI share R0 cases, a rhythm rule and scoring. Run `pnpm run test:research` for decoding, controls and grading, and `pnpm run ui` for browser and file compatibility checks. |
| [Sound](src/resonance/sound.ts) | Motion events such as turns, crossings and pushes become notes. Web Audio plays the generated stereo samples. |
| [Tests](tools) | Physics and audio checks, browser interactions, file round trips and SHA-256 comparisons against 84 reference outputs. |

The double-pendulum comparison demonstrates sensitivity over a finite interval. Long-term predictions and arbitrary rigid-body collisions are outside the model.

## License

[MIT](LICENSE) © 2026 qingyuc833
