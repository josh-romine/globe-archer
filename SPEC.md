# Point-and-See App: Ideas and Build Spec

Prepared by Claude · December 30, 2026

## The idea in one line

Point your phone in any direction and find out what lies that way, however far, then test how well you know it by shooting arrows at distant cities.

## Your ideas, organized

| Mode | What you do | What you see |
| --- | --- | --- |
| Look | Point at the horizon | Cities and landmarks that way, with distance, over the camera view |
| Reach | Enter a distance, such as 2,000 miles | Where you would be, such as “Pacific Ocean” |
| Journey | Tap to hop onward | The next place on the line, until you come all the way back to yourself |
| Arrow game | Turn toward a named city, then set a distance and shoot | Where your arrow landed, how far off you were, and a score |
| Through the Earth | Point down | The core, then the place where the line comes out |
| Sky | Point up, then tap farther out | Planets, stars and galaxies along that line |

## What already exists

The basic pointer has been built several times. This list comes from a quick search, and I have not tried the apps.

| App | What it covers |
| --- | --- |
| [What’s That Way](https://github.com/kuiske/whatsthatway) | Open-source web app that shows the nearest city in the direction you point |
| [City Pointer](https://citypointer.app/) | Phone app listing cities ahead with distance and population |
| [ARange](https://apps.apple.com/us/app/arange/id1670365387) | AR camera view with distances to cities |
| [Capitalibrate](https://dlegames.io/game/capitalibrate) | Daily game: set a compass direction and a distance from one capital to another |
| [GeoguessAR](https://apps.apple.com/fi/app/geoguessar/id1579883089?l=fi) | Scored game of locating places by looking through the Earth |
| [Glass Earth](https://casparwre.de/blog/glass-earth/) | Android app showing cities through the planet, plus Sun, Moon and planets above |

**The opening:** I did not find one that combines physically turning your body, shooting a distance, and traveling along the line. Make that feel great and the pointer becomes the foundation rather than the whole product.

## Spec for Opus 5.6

Give Opus this whole document and ask for one phase at a time. Test each phase on a real phone before asking for the next.

> Build the phase I name from this spec, and only that phase. Keep earlier phases working. Before writing code, tell me anything in the spec that is wrong or risky. Include tests for the geometry and simple steps for deploying and testing on my phone.

### Product and platform

- A fun project to play with friends. Free, with no payments, accounts, leaderboards or server. Put playable ahead of polished.
- A mobile browser web app for iPhone Safari and Android Chrome. No install.
- A static site served over HTTPS (GitHub Pages, Netlify or Vercel), since the sensors and camera need it.
- The look is an old explorer’s map: parchment, ink lines and a compass rose.
- Location stays on the device. Ask for each permission only when a feature needs it, after a tap.
- Miles by default, with a kilometer toggle.
- Without a compass (desktop, or permission denied), the user drags a dial to set the direction and can enter a starting city.

### Geometry rules

- **Along the surface** means a great circle from the user’s position at the starting heading. Treat Earth as a sphere with radius 6,371 km.
- Destination for start (φ1, λ1), heading θ and angular distance δ = d/R: φ2 = asin(sin φ1 cos δ + cos φ1 sin δ cos θ), and λ2 = λ1 + atan2(sin θ sin δ cos φ1, cos δ − sin φ1 sin φ2).
- **On the line:** compute each place’s along-track distance (0 to one full circumference) and cross-track distance. Include it if it falls within a cone of ±7° (user adjustable), with a minimum width of 25 km near the start and the opposite side of the globe. This must keep working past halfway around.
- **Through the Earth:** pointing at an angle β (radians) below level comes out at surface distance 2Rβ on the same heading. The straight tunnel is 2R sin β long.

### Sensors

- Work out where the back camera faces from the full device orientation, not from one raw angle. The phone may be upright or flat.
- iOS needs `DeviceOrientationEvent.requestPermission()` and provides `webkitCompassHeading`. Android uses `deviceorientationabsolute`.
- Correct magnetic north to true north.
- Smooth jitter, show compass confidence, and offer a manual calibration offset.
- Always draw a cone, never a razor-thin line. A 10° compass error is roughly 300 miles at 2,000 miles out.

### Data

- Cities: GeoNames `cities15000`, credited as its license requires.
- Countries, states, land and ocean names: Natural Earth polygons.
- A hand-picked list of about 200 landmarks.
- Maps: MapLibre with a free tile source, styled as an old explorer’s map, plus an “Open in Google Maps” link. This avoids a paid API key.

### Phase 1: Point and reach

- A compass screen showing the heading and the places on the line, nearest and most notable first.
- A distance field that names the spot (country, state or ocean, and nearest city) and shows it on a map.
- **Done when:** from Denver at heading 267°, San Francisco appears at about 950 miles, and 2,000 miles lands in the Pacific near 33° N, 140° W.

### Phase 2: Arrow game

- Show a target city. The player stands, turns to aim and locks the heading. Drag-to-aim is always available.
- Set the distance by pulling back a bow, with buttons to fine-tune it, then release to shoot.
- Shots start from the player’s real location.
- Three levels: famous capitals, major cities and obscure places.
- One arrow per city, with no warmer or colder hints.
- Hide the heading readout and all place labels until the arrow lands.
- Animate the arrow on a globe, then show the landing point, the correct path and the miss distance.
- Five rounds per game. Each round scores 5,000 × e^(−miss in km / 2,000) distance points, plus a flat 1,000 for landing in the target’s country.
- Daily challenge: the same five cities for everyone, picked from the date so no server is needed, with a score to share with friends.
- A passport that records each country hit, saved on the device.
- Later extra: rounds that place you somewhere else, such as “You’re standing in Cairo.”
- **Done when:** a full game works on both phones, a perfect shot scores 6,000, two phones get the same daily cities, and the passport survives a reload.

### Phase 3: AR view and journey

- Camera feed with labels placed by heading and tilt. No WebXR.
- Tap to fly to the next major city or landmark on the line, with a progress bar for the full trip of about 24,900 miles back to the start.
- **Done when:** labels stay steady while panning, and hopping forward ends where it began.

### Phase 4: Through the Earth

- Pointing below level switches to a see-through globe with a tunnel to the exit point.
- Show depth, the layers passed through (crust, mantle, outer core, inner core) and the exit location.
- **Done when:** pointing straight down from Denver exits near 39.7° S, 75° E in the southern Indian Ocean.

### Phase 5: Sky and space

- Pointing above level shows the Sun, Moon, planets and bright stars for the current time and place. Use the Astronomy Engine library and a bright-star catalog.
- Add a short list of galaxies and nebulae.
- Tap to travel outward along the line, showing distance and light travel time. Space is mostly empty, so say when nothing known is close to the line and label near misses by their angle.
- **Done when:** the Moon and visible planets line up with the real sky within compass accuracy.

## Still open

- **Name.** “Arrow” or “Thataway” could suit it.
- **Country bonus.** Flat for now. If big countries feel too easy, give small ones more.
