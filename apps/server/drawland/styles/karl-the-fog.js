title("Karl the Fog")
output(frame)

// Use the built-in City Grain so the renderer never downloads code.
const city = view({ id: "city" }, "city-grain")

// ═══════════════════════════════════════════════════════════════════════════
// CLOUDS
// ═══════════════════════════════════════════════════════════════════════════
// Cumulus over the city, seen from above (penfill `clouds`): puffs heaped on
// a body that rises and falls, stippled where it turns from the sun. The sky
// is fixed to the ground (`anchor: "ground"`): move the card a little and the
// same clouds slide by; take it elsewhere and there is another sky. What
// they cover clears the city under them; the same footprint, moved down-sun,
// is their shadow, stippled over the city.

/** The pen's nib (mm), City Grain's: every length below is `pen(k)` = k × PEN. */
const PEN = 0.2
/** @param {number} k @returns {number} */
const pen = (k) => PEN * k
/** @type {Stroke} */
const STROKE = { style: "solid", width: pen(1), cap: "round" }

/** @type {FillStyle} */
const CLOUDS = {
  pattern: "clouds",
  spacing: settings.puff,        // a puff: 5 mm
  cell: settings.cell,          // the masses and the clear gaps between them
  coverage: settings.coverage,
  light_angle: settings.sun,        // the sun, from the top left
  light_elevation: settings.height,
  seed: settings.seed,
  anchor: "ground",        // one sky over the world: these clouds over this bay, others elsewhere
}
/** How far the shadow falls from its cloud, mm: the clouds' height above the ground. */
const SHADOW_DROP = settings.shadow
/** @type {FillStyle} */
const FILL_SHADOW = { pattern: "stipple", spacing: pen(2.6), mark: pen(0.6) }

const sky = page.frame
const cloudCover = fills.cover({ in: sky, ...CLOUDS })
const sun = (CLOUDS.light_angle * Math.PI) / 180
const cast = areas.move(cloudCover, [-Math.cos(sun) * SHADOW_DROP, -Math.sin(sun) * SHADOW_DROP])
const cloudShadow = areas.difference(areas.intersect(cast, sky), cloudCover)

draw({ id: "cloud_shadow", from: fills.fill({ in: cloudShadow, ...FILL_SHADOW }), stroke: STROKE })
draw({ id: "clouds", from: fills.fill({ in: sky, ...CLOUDS }), stroke: STROKE })
compose.mask({ name: "mask_under_clouds", from: cloudCover, occludes: [city] })
