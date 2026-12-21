output(frame)
const spacing = settings.spacing
const water = areas.polygons(features.tiles('water'));
const parks = areas.polygons(features.tiles('parks', 'forest', 'grass'));
const buildings = areas.polygons(features.tiles('buildings'));
const roads = modules.roads({ from: features.tiles('roads', 'paths') });
draw({ id: 'shore', from: lines.rings(water) });
draw({ id: 'water', from: fills.fill({ in: water, pattern: 'waves', spacing }) });
draw({ id: 'parks', from: fills.fill({ in: parks, pattern: 'dots', spacing }) });
draw({ id: 'streets', from: roads.outlines });
draw({ id: 'trails', from: roads.trails, stroke: { style: 'dash', dash: settings.dash, gap: '0.4mm' } });
draw({ id: 'buildings', from: lines.rings(buildings) });
draw({ id: 'roofs', from: fills.fill({ in: buildings, pattern: 'lines', angle: settings.angle, spacing }) });
compose.mask({ from: water, occludes: ['parks'] });
compose.mask({ from: roads.area, occludes: ['water', 'parks'] });
compose.mask({ from: buildings, occludes: ['water', 'parks', 'streets', 'trails'] });
