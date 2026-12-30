# Globe Archer

Point your phone in any direction and find out what lies that way, however far. Free, no accounts, no server.
It has two modes, built from Phases 1 and 2 of [SPEC.md](SPEC.md):

- **Explore:** point, and see what lies on the line and what is at any distance along it.
- **Arrow game:** face a named city, pull the bow to set the distance, and shoot. Five arrows, up to 6,000 points each.

## Put it online (GitHub Pages)

There is no build step: GitHub serves these files as they are.

1. On GitHub, open **Settings → Pages** in this repository.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Pick the branch that holds the app and the folder **/ (root)**, then **Save**.
4. After a minute or two it is live at <https://josh-romine.github.io/globe-archer/>.

Every push to that branch updates the site. Phones may keep an old copy for about 10 minutes.

## Try it on your phone

Use **Safari on iPhone** or **Chrome on Android**, not a browser inside another app.

1. Open the link and tap **Use my location** (or type a city).
2. Tap **Turn on compass** and allow it.
3. Lay the phone flat for a moment, then raise it and turn around. The heading should follow you.
4. Compare with the phone's own compass app set to true north. If it is off, wave the phone in a figure of
   eight away from metal and magnetic cases, or use **Adjust the compass**.
5. Tap **Lock compass** to freeze the heading, then change the distance and read the list.

To check the numbers without a compass: choose Denver, enter heading 267 and 2,000 miles. San Francisco should be
listed at about 950 miles, and the landing spot should be the North Pacific Ocean near 33° N, 140° W.

### The arrow game

1. Open the **Arrow game** tab and start **today's challenge** or a level.
2. Tap **Aim by turning, with the compass**, face the city and tap **Lock my aim**. The dial goes blank on purpose.
   Or drag the dial instead.
3. Pull the bow down, let go, fine-tune with the buttons, then tap **Shoot**.
4. Check with a friend that today's five cities match, and that your passport is still there after a reload.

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
