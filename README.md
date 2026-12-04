# Headlights

An original single-level survival horror game. Reach the cyan EXIT behind the strip mall. The narrow, marked passage between the storefronts is open on foot.

Open `index.html` in a desktop browser with WebGL and a mouse. Click **Click to play** to capture the mouse and turn on sound.

| Input | Action |
| --- | --- |
| W, A, S, D | Move |
| Mouse | Look |
| Space | Jump |
| Shift | Sprint for up to 3.5 seconds. Release Shift to recover stamina. |
| Esc | Release the mouse and pause |
| R | Restart after escape or death |

For an HTTP preview, run `python3 -m http.server 8765` in this directory, then visit `http://localhost:8765/`. To deploy, copy the HTML, CSS, JavaScript and `vendor/` directory to any static host. All game assets are generated in the browser. Three.js r160.1 is vendored under its [MIT license](vendor/LICENSE).

## License

Headlights is released under the [MIT License](LICENSE).

## Pursuit diagnostics

Run `node tests/pursuit.cjs` to replay seeded player placements and fixed cases around walls and tight turns. The test reports time to contact, time in reverse, and time spent recovering. Pass a different integer seed as an argument to sample other placements.
