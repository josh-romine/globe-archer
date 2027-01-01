# Longshot

Turn to face a distant city, judge how far it is, and shoot an arrow over the horizon. It is free and needs no
account or server. Built from Phases 1 and 2 of [SPEC.md](SPEC.md):

- **The game** opens first. It has a daily challenge, three other challenges, practice shots and a passport.
- **Explore mode** shows what lies in the direction you point, and what is at any distance along that line. Open it from
  the main screen.

## Put it online (GitHub Pages)

There is no build step: GitHub serves these files as they are.

1. On GitHub, open **Settings → Pages** in this repository.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Pick the branch that holds the app and the folder **/ (root)**, then **Save**.
4. After a minute or two it is live at <https://josh-romine.github.io/globe-archer/>.

Every push to that branch updates the site. Phones may keep an old copy for about 10 minutes.

## Try it on your phone

Use **Safari on iPhone** or **Chrome on Android**, not a browser inside another app.

1. Open the link. The welcome scroll appears on your first visit. Read it, or close it with the X.
2. Tap **Take a practice shot**, then **Use my location** (or type a city).
3. Tap **Turn on the compass** and allow it.
4. Hold the phone flat, point its top edge at the city and tap **Lock my aim**.
5. Pull the bow down, fine-tune with the buttons, then tap **Shoot**.
6. Play today's challenge, and check with a friend that your four cities match. Reload and check that your passport and
   score are still there.

To check the compass, open **explore mode** and compare its heading with your phone's own compass app set to true north.
If it is off, move away from metal and magnetic cases, or use **Adjust the compass**.

To check the numbers, open explore mode from Denver with heading 267 and 2,000 miles. San Francisco should be listed at
about 950 miles, and the landing spot should be the North Pacific Ocean near 33° N, 140° W.

If you refused a permission: on iPhone, close the tab and open the link again; on Android, tap the icon beside the
address, then Permissions.

## For developers

- `npm test` runs the geometry, sensor and data tests (no install needed, Node 22+).
- `npm start` serves the site at <http://localhost:8080>. Phones need HTTPS for the sensors, so use Pages for those.
- `npm install && npm run build-data` rebuilds `data/` and `vendor/`. Landmarks live in `scripts/landmarks.txt`.
- The daily cities come from the date and the city data. Rebuilding the data or changing `js/game-core.js` can change
  that day's cities for people who have already played.
- The magnetic north model in `vendor/wmm.js` is valid to late 2029.

## Credits

Cities: [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), filtered and
trimmed. Shapes: [Natural Earth](https://www.naturalearthdata.com/) (public domain). Map:
[MapLibre](https://maplibre.org/) (BSD-3-Clause). Font: IM Fell English by Igino Marini (OFL).
