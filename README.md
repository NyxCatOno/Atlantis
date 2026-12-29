# Atlantis

Explore an imagined Atlantis on foot, from the air, or aboard a sailing ship. Follow the central avenue to the Temple of Poseidon, dive below the bridges, or take the canal from the outer harbor to the open sea. A day lasts two minutes.

![A ship leaving the harbor, the temple at dusk, a weaver's stall and a garden](art/materials/frames.jpg)

## Run locally

Use Node.js 22.12 or later and a browser with hardware acceleration and WebGL 2. The models, textures, lighting data and reference galleries ship with the project.

```sh
git clone https://github.com/NyxCatOno/Atlantis.git
cd Atlantis
npm ci
npm run dev
```

Open the local URL printed by Vite. On macOS, after installing dependencies, you can also double-click `Atlantis.command` to launch the built preview. Run `npm run build` again after editing the source.

## Sail out of the city

Press **B** to board a ship. Drag to look around, scrub the timeline, switch between **1×**, **8×** and **32×**, or choose **Skip to sea**. The ship steers itself. Move in any direction to leave it.

Harbor traffic changes with daylight. Boats slow at the bridge, pass through separate arches and steer around occupied berths. Beyond the breakwaters, each departure takes a heading toward open water and fades at its own distance. Inbound ships appear on separate approaches. The camera rises clear of the rigging and lets the ship sail away.

Board again to draw a new schedule. Rewinding preserves the current voyage, so you can photograph the same encounter from another angle. Reloading also changes the occupied docks, sail patterns and traffic around the rings.

[![The route from the harbor bridge to the open sea](art/canal/passage.jpg)](art/canal/sea-gate.jpg)

## Find a view

Select the place name in the lower left and search by number or name. The 185 viewpoints have Ancient Greek names and English subtitles.

| View | What to look for |
| --- | --- |
| 9 | The three rings from above |
| 51 | Worn flagstones and glazed pottery along the market lane |
| 69 | The temple interior and its evening lamps |
| 96 | A residential side street with shaded doorways and planted jars |
| 104 | The city, canal and coastline |
| 159 | The voyage from the outer harbor |
| 163 | The helmsman at the steering oar |
| 166 | The full length of the sea canal |
| 167 | The towpath above the cargo landings |
| 169 | The submerged gate foundations |
| 170 | Passing sails at the sea gate |
| 171 | Departures spreading out beyond the breakwaters |
| 172 | Walkers on both canal banks and stevedores on the lower wharves |
| 173 | A stone well, a wooden pail and a bench under a tree |
| 174 | A walk through the coastal market and the workshops next to the square |
| 175 | Swell, spray and receding foam at the foot of the harbor beacon |
| 176 | Overlapping clay covers along the ridge of a repaired roof |
| 177 | The three harbors, the canal and the mountains above the plain |
| 178 | Courtyard walls, shaded loggias and rooftop drying racks |
| 179 | Sunlight passing through petals at the edge of a garden bed |
| 180 | Spray breaking against a bronze mooring ring |
| 181 | Slender shoots and silver leaves above the garden path |
| 182 | Backlit olive leaves and the small veins branching from each midrib |
| 183 | Water breaking against the quay and draining from the stone |
| 184 | A view through the crown of a garden tree, among its twisting branches |
| 185 | A downward view of droplets falling back into the sea beside the breakwater |

At 50% texture quality or above, try 184 at 09:00 and move through the garden. Individual leaves give way to folded twigs, then to curved sprays attached to the same branches. The last layer reaches up to 17 m at Medium and 27 m at higher settings. In the outer districts, views 142 and 172 show clusters of leaves around fixed trunks. Trees beyond the geometry budget use shaded side and overhead images.

On desktop at Medium or above, play 183 to watch a wave hit the stone and 185 to see the drops land. Nearby droplets can deflect, merge or split. Faster impacts can produce smaller drops if there is enough energy to form new surfaces. The solver tracks their trajectories, subsequent collisions and individual ripple footprints. At 75% and above, large drops refract a live view of the quay and sea.

Near either exposed breakwater, a 5.4 m wide volume follows the camera. WebGL 2 advances liquid fraction and velocity in three dimensions at 40 steps per second. A pressure solve redirects flow around the posts and the round beacon, and a surface mesh follows the crest as it curls back. Medium uses 48 × 24 × 48 cells. Higher settings use 64 × 32 × 64 cells.

This is a local approximation. The grid exchanges water with the underlying wave surface. The airborne model shares the wave forcing but uses separate breakup and collision rules. Distant water, aerial views and devices without floating-point render targets use the ocean wave model. Select Minimum to release the local fluid buffers.

Try **City and Plain** at 16:00 and **Blossom** at 09:00. Press **C** to save a photograph without the controls. GitHub and [luckyfish.app](https://www.luckyfish.app/) are in the header on wide screens and in the controls guide on smaller ones.

Start at 174 to walk around the coastal market. From 154 or 155, press F to land on the same street. The walkable square spans 82 by 82 scene units. Switch to flight to cross the residential blocks between the market and the canal towpath.

![The two raised canal paths in the morning](art/canal/banks.jpg)

To open Canal Banks directly, append `?view=172&hour=10&hold=1&population=100&quality=0` to the local URL. This holds the morning light while traffic continues to move. If your device requests reduced motion, start the voyage with the play button.

## Controls

| Action | Input |
| --- | --- |
| Look around | Drag or use the arrow keys |
| Move | W, A, S, D |
| Move faster | Hold Shift |
| Walk or fly | F |
| Dive or rise in flight | Q or E |
| Jump underwater | V |
| Board a ship | B |
| Zoom | Hold Z |
| Hold or resume daylight | P |
| Change the time of day | L |
| Hide controls | H |
| Save a clean PNG | C |
| Show controls and shortcuts | ? |

On a touch screen, drag to look around, use the left stick to move and the arrows on the right to change depth or altitude.

## Performance

Open **Settings** using the gear in the upper right. You can adjust the two sliders independently. The browser remembers your choices locally. URL parameters such as `?population=0&quality=0` apply to that visit without overwriting saved settings.

- **Texture quality** starts at **50% (Medium)**. Five levels adjust image resolution, shadow maps, water reflections, post-processing and frame rate. At 0%, most surface textures are limited to 128 pixels on the long edge. Original images still load so you can raise quality without reloading the page.
- **Population density** starts at **50% (Half)** and ranges from 0% to 100%. At zero, pedestrians, spectators, horses, chariots and sailing traffic stop. The 36 moored boats, fish and statues remain. You can still follow the voyage as a camera path.

At Medium or above on desktop, nearby surfaces exchange a second bounce of light in screen space. The same settings enable spray close to the breakwaters. High-resolution photographs use multiple samples. Devices with limited memory, touch devices and the two lowest quality levels cap the long edge at 1920 pixels. Other configurations support up to 3840 pixels, subject to GPU limits.

## Design references

The city's proportions draw on [Plato's Critias, sections 115–118](https://classics.mit.edu/Plato/critias.html). One stadium corresponds to 100 scene units. The central island spans five stadia. Moving outward, the widths of the alternating water and land rings are one, two, two, three and three stadia. A fifty-stadium canal links the outer harbor to the sea.

The sanctuary contains a chariot drawn by six winged horses and a hundred Nereids riding dolphins. The central figure adapts the [Artemision bronze scan](https://commons.wikimedia.org/wiki/File:Poseidon_eller_Zeus_fra_Artemision_-_KAS2100.stl) from the Statens Museum for Kunst. The pediment and roof details take cues from the [Temple of Zeus at Olympia](https://static.perseus.tufts.edu/Olympics/site_5.html) and [Parthenon roof ornaments](https://www.theacropolismuseum.gr/en/parthenon-antefix). The harbor engineering, street plan, ship traffic, scenery and lighting are artistic interpretations.

[Temple details](art/materials/poseidon.jpg) · [Ships and rigging](art/materials/fleet.jpg) · [City gallery](art/materials/voyage.jpg) · [Asset credits and third-party licenses](public/credits.txt)

## Build and verify

```sh
npm test -- --test-concurrency=2
npm run build
npm run preview -- --port 4186
```

For browser checks, keep the preview running and open a second terminal. The scripts use a local Chrome installation and Playwright Core.

```sh
workdir=$(mktemp -d)
npm install --prefix "$workdir" playwright-core
export NODE_PATH="$workdir/node_modules"
node scripts/checkPassage.mjs
node scripts/checkViews.mjs
node scripts/checkStartup.mjs
```

The checks exercise boarding, replay, quality changes and saved preferences, read back every viewpoint on desktop and emulated mobile, and verify that the loading screen stays in place when a texture is delayed or fails.

To check droplet contacts against the moving wave surface, use the development server (`npm run dev`) and the same Playwright setup. The probe reads particle positions from WebGL2 and compares the main and reflected views. It checks that merged drops produce only one landing, that the ripple field clears between crests and that seeking and resolution changes reproduce the same field. The counts include repeated observations of each contact over time. The flow probe reads the three-dimensional grid before and after pressure projection. It checks for flow through solid walls, validates the surface crossings and verifies that moving the camera on a paused frame preserves the overlapping cells.

```sh
node scripts/checkDrops.mjs http://127.0.0.1:5173/
node scripts/checkFlow.mjs http://127.0.0.1:5173/
```

<details>
<summary>Reproduce the canal gallery and lighting data</summary>

With the development server running on port 5173, use the Playwright setup above to capture frames from the live scene. The recording script fixes the seeds for ships and pedestrians along the canal for repeatable images.

```sh
CANAL=1 SAMPLE=1 node scripts/recordTour.mjs http://127.0.0.1:5173/ "$workdir/frames"
```

To rebuild indirect lighting after geometry changes, export the scene and run the offline sampler. The precomputed data is already included for normal use.

```sh
python3 -m venv "$workdir/env"
"$workdir/env/bin/python" -m pip install numpy==2.5.5 embreex==4.4.0.post1
node scripts/transport.mjs "$workdir/tri"
"$workdir/env/bin/python" scripts/irradiance.py "$workdir/tri"
node scripts/bakeSilver.mjs http://127.0.0.1:5173/
npm run build
```

</details>
