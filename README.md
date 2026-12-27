# Plotbox

Plotbox is a local-first browser application for turning generated artwork, raster images and linocut vectors into machine-ready G-code. Its canonical artwork format is vector geometry measured in millimetres; the preview and G-code exporter consume that same geometry.

- Local project list with A5, A4, A3, A2 and custom paper sizes, portrait/landscape orientation and a 10 mm default safe margin
- SQLite project persistence and debounced autosave
- Zoomable/pannable SVG preview with pen-colour and physical line-width rendering
- Viewport zoom that scales and pans the entire sheet while keeping plot geometry unchanged
- Editable pen, paint and linocut passes, including Z up/down, feed rates, brush width, paint-well calibration and fixed-blade direction indexing
- Paint G-code with FluidNC XY position capture, configurable dip depth/dwell, distance-based reloading and optional variable-Z brush pressure
- Combined or per-pass G-code with configurable origin, park position and pen-change pause. **Flip horizontally** and **Flip vertically** reflect the exported artwork across the centre of the sheet.
- A built-in physical test pattern
- Raster preprocessing: brightness, contrast, gamma, blur, threshold and inversion
- Raster contain, cover and stretch fitting with independent scale and millimetre offsets
- Worker-based edge, contour-tracing, hatch, crosshatch, adaptive crosshatch, dither, stipple, tonal-dash and scanline vectorisation
- Continuous spiroglyph image rendering with adjustable line spacing, wave frequency, smoothing, tone thresholds, amplitude, shape and placement
- **Raster → Vectorisation → Linear blocks** renders image tone along straight lines that fold at adjustable breakpoints, like a pleated sheet. Choose 1–12 columns or rows, move each breakpoint as a percentage of the visible image, and use alternating, shared, individual or seeded random angles. Random angle variation controls how far the folds depart from the regular pattern; **New angles** changes the seed. Blocks and waves share frequency (cycles per 10 mm), line block width, line spacing, minimum gap, smoothing and tone controls. The default three alternating sections match a chevron layout. Angles are limited to ±75° from horizontal for columns or from vertical for rows; spacing is measured across the sheet, and width is capped to retain the perpendicular gap at the steepest angle. Paths follow image placement within the safe area, taper at folds, and lift across clipped edges or optional white gaps. Settings autosave, and preview and G-code use the same geometry.
- Continuous scribble image rendering: a drifting, irregular looping path over a tone-weighted point cloud, with loose highlight coverage and overlapping shadows. Loop density accounts for the selected pen width; smaller loops follow tonal boundaries without a visible tile grid. Covers the placed image within safe margins; accepts up to 2400-pixel source resolution. Fine detail size is in millimetres, so pen width and plot size determine the smallest visible features. Extremely dense jobs report a point-budget error instead of leaving an incomplete drawing. Preview paths are cached in bounded chunks, and fine pens display at their actual width.
- **Linear blocks → Section layout → Mosaic** divides the visible image into 2–100 irregular polygon tiles, each drawing its own angled blocks or waves. Tile count, irregularity, gap and layout seed control the mosaic; base angle, angle spread, line variation seed and setting variation independently control the marks. Zero setting variation retains shared spacing, frequency and width; higher values vary them while keeping width broadly proportional to spacing. Optionally mix blocks and waves. Under **Individual tile settings**, click the numbered tile map or select a tile to override its angle, style, spacing, frequency and width; reset one or all overrides to resume shared settings. Tile numbers and overrides follow the seeded layout's row order. Positions remain unchanged while adjusting line variation. All settings autosave. Strokes are clipped to each convex tile and preserve pen lifts across tile edges and white gaps in G-code. Very small tiles may be empty when the tile gap or line spacing is large. Run `node --import tsx scripts/preview-linear-blocks.ts` to reproduce the grayscale test artwork and mosaic sample PNGs/SVGs in `artifacts/linear-blocks`.
- **Linear blocks → Section layout → Shapes** repeats circles, equilateral triangles, regular hexagons or squares in aligned or staggered rows. Staggered circles use closer packing, triangles interlock, hexagons form a honeycomb, and squares form a brick pattern. Shape size is the circle diameter, triangle or square side length, or hexagon width across flats in millimetres, with a separate shape gap. Partial sections are clipped at every placed image edge; honeycomb hexagons and either square arrangement cover the full image when the shape gap is zero. The same wave/block, angle, frequency, width, tone and section-variation controls apply. Entering Shapes starts with waves. All shapes share automatic alternating/random pen patterns and individual section overrides. Changing a gap preserves section numbers, including edge sections that become empty. Very dense shape grids report an error asking for a larger shape size.
- **Mosaic and shape pen assignments:** use **Section pen assignment** to keep the default pass, alternate through enabled passes in their **Pens & passes** order, or randomise the pass per section. Randomised uses a separate **Pen pattern seed** and **Shuffle pens** button, so changing the colour pattern leaves tile positions, angles and waves unchanged. Right-click inside a section on the plot preview to override its pass, or choose **Section pen pass** in the individual tile settings. Overrides stay pinned when changing or shuffling the automatic pattern; choose **Use automatic** in the menu or sidebar to remove just the pen override and retain that section's other settings. The menu shows the automatic pass for that section. The selected section gets a temporary dashed outline. Hit detection uses the exact rendered section polygons, works while zoomed or panned, and includes blank sections when white areas are skipped. Gaps between sections show the normal browser menu. Assignments autosave, colour the normal preview, and are used by combined and separate G-code export. Automatic patterns skip disabled passes and update when a pass is enabled or disabled. Explicitly assigned disabled passes remain assigned and are omitted from preview/export; a deleted override falls back to the current automatic assignment.
- Straight line sketch rendering: short, independently plotted lines build darkness from the source image and turn along local tonal edges. White areas remain blank. An optional definition pass overlaps shadows and detail using a separately selected pen pass, so it can use a different colour. Lines, tone contrast, fine detail size, line length and each pass's pen width control the result.
- Optional continuous-scribble under-colour passes: separates the source palette into solid, clipped colour fills for thicker pens, orders those passes before the fine scribble pass, and leaves pale paper blank when requested.
- Paint-aware pressure scribble and scanline image modes map source tone to a calibrated brush-contact Z range.
- **Drawland map** includes 18 [Drawland paper styles](https://github.com/piLeoni/drawland/tree/main/crates/drawland/styles), Postcard and Pen Atlas. Open **Drawing settings** to adjust the selected style, then download or draw again. Settings are saved per style in the project. All styles use the region picker. Choose **Use original map** on the nine location-specific designs to restore their original geography and data. Local Rush Hour uses mapped transport infrastructure, Red Pencil highlights buildings and land use, and Cookie Cutter follows the land inside the selection. The progress panel shows completed renderer stages and elapsed time. Stop cancels the render and preserves the previous drawing. Drawland caches downloaded data on the server.
- **Custom script** in the map style menu opens a Drawland editor. Use `output(region)` for the selected map or supply an output object with your own coordinates. **Regen** renders the current text. Projects retain the script, and **Load** and **Save** exchange JavaScript files. The interpreter accepts declarations, literals, basic arithmetic, drawing calls and up to four named views (city-grain, napkin-sketch, beton-brut, tree-line, lead-line and salt-and-stone).
  - The [Norwich pub map](tests/fixtures/norwich.js) shows how to unpack coordinates with `const [x, y]`, draw markers with `forEach` and build an inline GeoJSON FeatureCollection with `map`. Both array methods take an arrow function with optional item and index parameters and share a limit of 1,000 iterations per script. General loops, external data sources, files and arbitrary JavaScript are unsupported.
- **Generative → Insectdraw** creates reproducible specimens from a name and one of 18 body plans. Adjust weirdness to borrow other insects’ features, change hatch spacing and optionally plot the name. The first pen draws the outlines. Use up to three additional colour passes or apply a palette. [Insectdraw by Tom Fisher](https://github.com/fishertom/insectdraw) · [License](apps/web/public/insectdraw-LICENSE.txt)
- **Export G-code → Remove overlaps within each pen pass** sends visible pen paths to the local Plotbox server for [deoverlap](https://github.com/piLeoni/deoverlap). It trims strokes within 10° of parallel using a configurable tolerance (default 0.1 mm). Each enabled pen pass is processed separately. Paint, blade and rotary passes bypass cleanup.
- Seeded flow-field, Truchet and guilloché generators
- **Generative → Generator → Text design** plots multiline messages and headings using 25 bundled stroke typefaces. Set the capital height in millimetres, align each line and position the text block on the page. Text wraps and scales down when needed to fit the safe margins. [Font credits and licenses](apps/web/public/stroke-fonts-LICENSE.txt)
- **Generative → Isometric 3D maze** builds connected terrace cities with stairways, optional towers and dead-end obelisks or stepped pyramids. Set 4–24 rows/columns, branching, extra connections, terrace levels and height exaggeration. A fixed seed preserves the map while adjusting rotation or viewing elevation; **Plan view** shows the complete overhead map. Zero extra connections gives a unique start-to-exit route. Optional S/E markers and a dashed solution use separate pen passes: architecture uses the first, landmarks the second, and the solution the third, falling back to available passes. Exact vector hidden-line removal is shared by preview and export; use plan view to see routes hidden behind tall buildings. All settings autosave with the project.
- Standard TurtleToy script execution through the `turtletoy` package in a disposable worker
- SVG import with named-group decomposition, transform flattening and editable per-layer treatments
- Linocut projects import SVG cuts and group them into configurable straight-blade direction steps. The tool lifts and parks before each group, then emits a mandatory pause and angle instruction for manual blade rotation; opposite travel directions share one blade axis.
- Engraving projects fit raster artwork to a tile, with tonal area fills, independent colour tonal passes, and colour-separated dense pockets for later enamel filling. Rotary tool passes use configurable bit width, clearance and engraving Z, feeds, manual power pauses or controller M3/M5 with spin-up dwell. Colour passes can be exported as separate G-code files.
- Map place search and bounded feature import with classified OpenStreetMap roads, railways, buildings, water, parks and boundaries
- OpenStreetMap-only, terrain-only, or combined downloads, with plot-ready contours at selectable 5–200 m intervals and separate index-contour layers
- Rectangle, square and circle region selections in both map modes. Square and round standard maps are centred without stretching; circles clip roads and closed fill areas to the selected footprint. Choose the shape before downloading a region.
- Isometric topography projects retain real elevation data and render adjustable rotation, viewing elevation, vertical exaggeration, contour interval and a flat cut base. An optional visible-depth limit trims oversized side walls while leaving the terrain surface unchanged. Six editable pen passes separate low/middle/high elevation fills, slope shading, water and contours. Surface-following hatch strokes and hidden-slope removal are shared by the preview and G-code. Choose OSM + terrain to include mapped water; terrain-only downloads omit water. Elevation grids are capped at 241 samples per side and circular selections appear as disks viewed in perspective.
- Large-area map selection beyond 50 mi²; OpenStreetMap detail automatically scales from local streets and buildings to regional roads, railways, water, waterways and administrative boundaries
- Per-layer outline, hatch, crosshatch and stipple treatments with independent pen-pass assignment
- Shared path optimisation before G-code generation
- Glyphbox Cityscape collection: 18 residential, commercial and industrial buildings (1–11 storeys), 15 connected road tiles with signs, arrows, signals and zebra crossings, five tree-lined road shapes, plus 10 plot-ready trees, parks, gardens and green spaces. A consistent six-colour SVG style shares its exact vertices with the plotted artwork.
- Isometric artwork colours map to editable pen passes, with outline or hatched surface treatments. Pale surfaces reserve the paper; foreground shapes and windows clip underlying pen paths. Select **Use whole Cityscape collection** to use all its buildings and roads together. Existing projects retain their snapshots until **Reload glyphs** is selected; uploaded glyphs survive the library upgrade.
- Rebuilt parks share the buildings' stonework and fine outlines, with leafy trees, raised planters, slatted benches, a pergola, reflecting pool, timber playground, community garden and café kiosk. **Green spaces per city block** mixes zero, one or two green lots into building blocks rather than reserving whole districts for parks. **Tree-lined avenues** uses five connected leafy road shapes along continuous streets; canopies stay upright when rotated. Buildings have paved aprons and pedestrians. **Coasts & lakes** adds 12 tiles: open water, beaches, bay corners, quays, reed banks, fishing docks, cargo ships, fishing boats, sailing yachts, sharks and whales.
- Choose **Coastal town** or **Lakeside city** in the isometric scene generator for connected water regions and matching shores; roads stop at the waterfront. Water extent and automatic boats/marine life are adjustable.
- Use **Edit tiles** above the canvas to drag tiles between grid cells, swap occupied cells, or choose a tile from the placement menu and click to place/replace it. Select a tile to duplicate, delete or rotate ground tiles. Arrow keys move a selection; R rotates; Delete removes; Ctrl/Cmd+Z undoes (Shift redoes). Alt-drag pans and the wheel zooms. Manual layouts autosave with the project and are used for the plot preview and G-code. **Return to generated layout** reapplies the generator; **Reload glyphs** updates the artwork while retaining tile positions.

## Greeting card mode

For an A5 project, enable **Greeting card mode** under **Paper & safe area**. The editor shows the A5 front. PNG and G-code export at full scale on a 210 × 297 mm A4 sheet, with the design centred below the fold. Fold the blank half behind the printed half. Portrait designs turn 90° clockwise to fit the lower panel. Use **Sheet rotation** in G-code export if you load the A4 sheet sideways.

## Hand-drawn pen strokes

Open **Post processing** and enable **Hand-drawn pen strokes**. The project saves the controls and seed separately from the source geometry. Toggle the effect to compare, or use **Try next seed** for a different drawing with the same amounts.

| Starting point | Straight-line bow | Drift | Tremor | Spacing |
| --- | ---: | ---: | ---: | ---: |
| Dense hatching | 0.05 mm | 0.02 mm | 0 mm | 8 mm |
| Architectural outlines | 0.15 mm | 0.08 mm | 0 mm | 12 mm |
| Loose sketch | 0.35 mm | 0.15 mm | 0.05 mm | 18 mm |

Bow bends nearly straight runs while keeping corners fixed. Drift adds a slow sideways motion along the stroke. Tremor adds finer texture and can increase file size. The effects add together, so keep their combined movement small compared with the gap between adjacent lines. The preview, PNG and plot share these pen paths. Titles, annotations and borders retain their original shapes.

**Z lift variation** applies to all pen strokes in G-code only, including frames and lettering. It starts at zero by default. Try 0.05 mm on scrap with a compliant pen holder and check that the tip stays in contact. The motion eases from drawing Z toward pen-up by at most the selected amount or half the calibrated travel, whichever is smaller. Spacing also controls how quickly pressure changes. Brush pressure, blade and rotary passes keep their existing behaviour.

## Map provider configuration

Map imports are initiated only when the user submits a place search or chooses a result. Search responses, Overpass extracts and requested elevation tiles are cached in SQLite. Plotbox identifies its requests, limits public Nominatim traffic to one request per second, bounds imports to 1,000 km²/60 km across, and displays attribution for the selected sources. Regions up to 25 km² retain full OSM detail; larger requests omit buildings, paths and minor roads, with overview-scale requests retaining major roads, railways, water, waterways and administrative boundaries. Terrain contours are generated locally from keyless [Mapzen Terrain Tiles on AWS Open Data](https://registry.opendata.aws/terrain-tiles/); the source is a global bare-earth elevation mosaic whose resolution varies by location.

Provider endpoints can be changed without rebuilding the app:

```bash
NOMINATIM_URL=https://your-nominatim.example
OVERPASS_URL=https://your-overpass.example/api/interpreter
TERRAIN_TILE_URL=https://your-terrain.example/terrarium/{z}/{x}/{y}.png
PLOTBOX_USER_AGENT="Plotbox/0.2 (your contact URL or email)"
```

Review the [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/), [Overpass API guidance](https://wiki.openstreetmap.org/wiki/Overpass_API), and [Terrain Tiles source attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) before distributing or operating Plotbox for multiple users. A self-hosted or commercial provider is recommended beyond light personal use of OSM services.

## MCP projects

Choose **New project → MCP** or let an agent create one. Connect a Streamable HTTP client to `http://HOST:8787/mcp` with authentication set to **None**. The editor shows the server URL and project ID. Keep access restricted to trusted clients. Anyone who can reach this endpoint can edit or delete MCP projects.

Describe a drawing, paper and pens in chat. The agent can use `scene_guide` and `compose_scene` to draw directly in Plotbox, inspect `preview_project`, then revise named SVG elements with `get_scene` and `edit_scene`. Each project has one editable scene. Hex colours map to pens, later fills mask earlier strokes and `fill="paper"` cuts out negative space. Use `data-overlay="true"` for transparent hatching. Repeated motifs and single-stroke lettering are supported.

For tracing, attach a PNG, JPEG or WebP in chat or add a reference in Plotbox. Use `trace_image` with `paletteOnly` to map colours to existing pens. Retracing keeps the scene and manual shapes unless `replaceArtwork` is set.

`draw_shapes` accepts outlines, solid fills, hatching and crosshatching, with a separate optional outline pass. Supply SVG path data in millimetres from the top left, close filled contours with Z and use nested contours for holes. Set pass order, feeds and widths with `set_pass`. Set `pathOrder` to `asDrawn` for explicit routes. Regenerate fills after changing pen widths. Review the drawing and export G-code in Plotbox.

## Run locally

Requirements: Node.js 24 or newer and npm 11 or newer.

```bash
npm install
npm run dev
```

Open <http://localhost:5173>. The API runs at <http://127.0.0.1:8787> and creates `data/plotter.sqlite` on first use.

## Validation

```bash
npm test
npm run typecheck
npm run build
```

The production server serves `apps/web/dist` after a build:

```bash
npm run build
npm start
```

Open <http://127.0.0.1:8787>.

## Home Assistant add-on

This repository is also a Home Assistant add-on repository. Add the repository URL in **Settings → Apps → App store → ⋮ → Repositories**, then install **Plotbox**. The add-on stores its SQLite database in Home Assistant's persistent `/data` volume, so projects survive upgrades and restarts.

Plotbox publishes TCP port `8787` and does not use Home Assistant Ingress. Point your Home Assistant reverse proxy at the add-on's port, or use the add-on's **Open Web UI** button for a direct local URL. The app is served from `/`, so proxy it as its own host or location without a path prefix. WebSocket forwarding is needed for direct FluidNC control from the browser.

The add-on settings expose the Nominatim and Overpass endpoints and the identifying User-Agent used for map imports. Keep the defaults for light personal use, or set them to a self-hosted/commercial provider as described above.

## TurtleToy scripts

Plotbox accepts standard TurtleToy code using `Canvas`, `new Turtle()`, and an optional `walk(i)` function. The official-compatible `turtletoy` npm package captures the resulting lines directly into Plotbox geometry. Scripts are intended for trusted local use and run in a disposable Web Worker so a new render can terminate the previous job.

## Repository layout

```text
apps/web          React/Vite editor and render worker
apps/server       Fastify API and SQLite persistence
packages/core     Project and canonical geometry types
packages/geometry Geometry processing and path ordering
packages/algorithms Seeded vector generators and algorithm metadata
packages/gcode    Deterministic machine output
tests             Core algorithm and G-code tests
```


### Colour separation for flat artwork

In a raster project, select **Vectorisation → Colour separation**. Start with 6–8 palette colours, then use **Colours & pieces** to set a treatment and pen pass for each colour. Every detected colour gets an automatic pass; set its physical pen colour, width and calibration under **Pens & passes**. Individual connected pieces can override the colour treatment or use a separate pass. Selecting a piece highlights it in the preview; choose the empty option to see all pieces normally.

Treatments include hatching, crosshatching, dense fill, outline only and no fill, with optional outlines. Hatch spacing and angle are independent per colour or piece. Dense fill uses spacing of 85% of the assigned pen width. Existing combined and split G-code exports support these passes, and intentional gaps are preserved during path optimisation.

The algorithm uses deterministic, weighted CIELAB palette clustering, conservative edge cleanup and four-connected component separation. It intersects hatch lines with each region’s boundaries using even–odd filling, so interior holes remain unfilled. Segments are clipped to the paper’s safe area. Transparent pixels and, optionally, pale neutral paper remain blank. Grayscale preprocessing is bypassed. Images use the editor’s existing maximum processing dimension of 1000 pixels; minimum region size is measured at that resolution.

This separates connected colour shapes rather than recognising semantic objects. Small omitted regions become blank; thin details may require a smaller pen or denser hatching. Outlines follow pixel boundaries; dense fill is a pen-line approximation, and real coverage depends on the pen and paper. Changing palette/segmentation settings or replacing the source resets colour treatments and automatic pens, so finish separation before calibrating those pens. Placement changes retain treatments.

### Engraving tiles and glass

Create an **Engraving** project, enter the tile dimensions and safe margin, and import a raster image. **Tonal area fill** makes nested hatching for light and dark regions. **Colour tonal area fill** keeps each detected colour in a separate pass. **Colour separation** defaults to dense engraved pockets with outlines, giving each colour a separate area that can be filled with enamel after engraving; edit individual colours and pieces under **Colours & pieces**. The detected palette is a machining plan, not a promise that the final enamel will match the image exactly.

Under **Rotary tool & passes**, set the measured bit mark width, surface-relative engraving Z, clearance Z and feeds for the mounted head. The default rotary power setting inserts pauses so a manually switched Dremel can be turned on and off while lifted. Select controller power only when the machine has a wired spindle relay or speed controller; that option emits M3 with the configured speed, a spin-up dwell, and M5 before parking. Use split G-code when engraving enamel colours independently. Establish Z zero at the material surface and verify a shallow test cut and clearance on scrap before running a full tile.
