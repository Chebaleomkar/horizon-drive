# Working on this fork

Upstream publishes only the built game: one minified `index.html` (about 1.5 MB, Three.js and the
game bundled together). There is no source tree to edit, so every change is a careful edit of that
bundle. Minified names (`x5`, `Ox`, ...) are what you search for.

## Map of the bundle

| Name | What it is |
| --- | --- |
| `fE` | Boot: builds the world, the car, input, autopilot, then runs the frame loop |
| `hf` | Creates the shared context `t` (renderer, scene, road, landscape, `state`, `events`) |
| `ux` | Builds the player car mesh; dimensions come from `v6` (4.79 m long, 2.86 m wheelbase) |
| `x5` | Player vehicle controller: fixed 240 Hz substeps (`p5`), wires the parts below together |
| `Vx` | Powertrain: torque curve `kx`, gearbox `Ax`, automatic shifting, throttle spool |
| `$x` | Chassis: steering (`_steering`), tyre forces, stability controller, yaw integration |
| `Kx` | Tyre model for one axle (Pacejka-like curve `Gx`, combined slip) |
| `Px` | Maximum wheel angle for a given speed |
| `o5` | Suspension, ground sampling per wheel, surfaces `jx` (asphalt, gravel, grass, water) |
| `u5`, `f5` | Guardrail and car-to-car collision |
| `Ox` | Vehicle constants: mass, yaw inertia, grip, drive split, brake force, top speed |
| `k5` | Keyboard, gamepad and touch input; ramps keys into smooth steer/throttle values |
| `$5` | Autopilot (`compute()` returns the same input shape a player produces) |
| `h7` | Traffic |
| `m9` | Cameras |

Frame loop (inside `fE`): input or autopilot produces `{throttle, brake, steer, handbrake}` →
`x5.update(dt, input, vehicles)` → camera → world.

## Handling

`tools/handling-patch.js` lists every handling knob: its anchor in the bundle, the upstream value and
ours. Always apply it to the **upstream** file, because the anchors contain the upstream values:

```sh
git show upstream/main:index.html > /tmp/stock.html
node tools/handling-patch.js /tmp/stock.html index.html               # our tuning
node tools/handling-patch.js /tmp/stock.html index.html my.json       # our tuning + your overrides
node tools/handling-patch.js /tmp/stock.html /tmp/stock-copy.html stock
```

`my.json` is e.g. `{"yawInertia": 2200, "keySteerIn": 6}`.

### Measuring

`tools/test/handling.js` loads a build in headless Chromium, takes the car off the render loop and
steps the game's own input and physics at a fixed 60 Hz. The numbers therefore don't depend on the
frame rate or the GPU. It reports acceleration, step-steer response at 40/70/100/130 km/h (with and
without throttle), a lane-change tap, a slalom, a handbrake turn and two minutes of autopilot.

```sh
npm i --no-save playwright-core
node tools/test/handling.js /tmp/stock.html
node tools/test/handling.js index.html
```

Upstream vs this fork (keyboard, dry asphalt):

| | upstream | fork |
| --- | --- | --- |
| 100 km/h: time to half the turn rate | 0.35 s | 0.17 s |
| 100 km/h: heading change after 0.5 s | 6.5° | 13.5° |
| 130 km/h: heading change after 0.5 s | 4.3° | 10.9° |
| 70 km/h, steering with throttle held: peak turn rate | 23 °/s | 34 °/s |
| 100 km/h lane-change tap (0.15 s) | 0.8° | 2.8° |
| 0–100 km/h | 3.95 s | 3.85 s |
| Slalom at 100 km/h: worst sideslip | 2.2° | 6.1° (no spin) |
| Autopilot, 2 min | 2.93 km, no collisions | same |

Why it felt slow upstream: the keyboard took about half a second to reach full steering, the wheel
angle limit shrinks with 1/v² so there was little authority at speed, the stability controller held
yaw rate to a strongly understeering target, and 36% of the drive went to the front tyres, so
steering under throttle pushed wide.

## Adding more cars

The player car is a single global setup today:

- the body mesh is generated in `ux` from the fixed dimensions `v6`;
- `x5` reads `car.spec` for dimensions, but mass, grip, engine and gearbox come from the global
  constants `Ox`, `kx`, `Ax`, which `$x`, `Vx` and `x5` read directly.

To offer a choice of cars, turn those constants into a per-car profile, e.g.
`{spec, chassis: Ox, engine: kx, gearbox: Ax}`. Pass it into `x5` and down into `$x` and `Vx`
instead of reading the globals, and give `ux` a body/colour parameter. Traffic already builds other
body shapes (search `spec:{length:n.L`), which is a good source of meshes.
