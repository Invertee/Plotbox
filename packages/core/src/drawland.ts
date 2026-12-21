export const DRAWLAND_STYLES = {
  'postcard': 'Postcard',
  'city-grain': 'City Grain',
  'karl-the-fog': 'Karl the Fog',
  'napkin-sketch': 'Napkin Sketch',
  'beton-brut': 'Béton Brut',
  'tree-line': 'Tree Line',
  'salt-and-stone': 'Salt and Stone',
  'lead-line': 'Lead Line',
  'dead-reckoning': 'Dead Reckoning',
  'square-one': 'Square One',
  'looking-glass': 'Looking Glass',
  'true-north': 'True North',
  'red-pencil': 'Red Pencil',
  'rush-hour': 'Rush Hour',
  'schoolroom-atlas': 'Schoolroom Atlas',
  'sixty-five-north': 'Sixty-Five North',
  'cookie-cutter': 'Cookie Cutter',
  'afghan-rug': 'Afghan Rug',
  'shaky-ground': 'Shaky Ground',
  'pen-atlas': 'Pen Atlas',
} as const;

export type DrawlandStyle = keyof typeof DRAWLAND_STYLES;
export type DrawlandValues = Record<string, number>;

export const fixedMaps: Partial<Record<DrawlandStyle, string>> = {
  'looking-glass': 'Japan',
  'true-north': 'Arctic',
  'red-pencil': 'Paris districts',
  'rush-hour': 'Boston transit',
  'schoolroom-atlas': 'Cape Cod',
  'sixty-five-north': 'Iceland',
  'cookie-cutter': 'California',
  'afghan-rug': 'Afghanistan',
  'shaky-ground': 'World earthquakes',
};

function control(key: string, label: string, initial: number, min: number, max: number, step: number) {
  return { key, label, initial, min, max, step };
}

export const drawlandControls: Record<DrawlandStyle, ReturnType<typeof control>[]> = {
  'postcard': [
    control('park', 'Park dots · mm', 0.45, 0.25, 3, 0.05),
    control('water', 'Wave spacing · mm', 0.75, 0.3, 4, 0.05),
    control('roof', 'Roof spacing · mm', 0.5, 0.25, 3, 0.05),
  ],
  'city-grain': [
    control('pen', 'Nib · mm', 0.2, 0.15, 0.6, 0.01),
    control('roof', 'Roof angle · °', 45, 0, 180, 1),
    control('roads', 'Arterial width', 1.5, 0.5, 4, 0.1),
  ],
  'karl-the-fog': [
    control('coverage', 'Cloud coverage', 0.38, 0.05, 0.95, 0.01),
    control('puff', 'Puff size · mm', 5, 2, 12, 0.25),
    control('cell', 'Cloud cell · mm', 44, 15, 100, 1),
    control('sun', 'Light angle · °', 225, 0, 360, 1),
    control('height', 'Light elevation · °', 30, 5, 85, 1),
    control('shadow', 'Shadow offset · mm', 8, 0, 30, 0.5),
    control('seed', 'Sky seed', 4, 0, 999, 1),
  ],
  'napkin-sketch': [
    control('pen', 'Nib · mm', 0.2, 0.15, 0.6, 0.01),
    control('trees', 'Tree coverage', 0.8, 0.1, 1, 0.05),
    control('merge', 'Block merge · mm', 1, 0.2, 5, 0.1),
  ],
  'beton-brut': [
    control('pen', 'Nib · mm', 0.5, 0.25, 1, 0.05),
    control('hair', 'Core line · mm', 0.04, 0.01, 0.12, 0.01),
    control('clear', 'Road clearance · mm', 0.3, 0.1, 2, 0.05),
  ],
  'tree-line': [
    control('interval', 'Contour interval · m (0 auto)', 0, 0, 200, 1),
    control('bands', 'Height bands', 12, 2, 24, 1),
    control('dash', 'Dash length · mm', 1.2, 0.3, 5, 0.1),
    control('labels', 'Label spacing · mm', 60, 20, 160, 5),
  ],
  'salt-and-stone': [
    control('sea', 'Sea sparsity', 1.7, 0.7, 4, 0.1),
    control('coast', 'Coast inset · mm', 0.15, 0, 1, 0.05),
    control('wave', 'Wave strength', 0.8, 0, 1, 0.05),
  ],
  'lead-line': [
    control('blur', 'Depth smoothing', 6, 0, 15, 1),
    control('land', 'Land hatching · mm', 1.1, 0.3, 5, 0.1),
    control('labels', 'Label spacing · mm', 80, 20, 160, 5),
  ],
  'dead-reckoning': [
    control('pad', 'Inset · mm', 8, 4, 15, 1),
    control('lines', 'Grid line limit', 8, 3, 20, 1),
  ],
  'square-one': [
    control('index', 'Index width · mm', 80, 35, 110, 1),
    control('cell', 'Minimum cell · mm', 25, 15, 55, 1),
    control('sea', 'Water hatching · mm', 0.9, 0.3, 4, 0.1),
  ],
  'looking-glass': [
    control('near', 'Near distance · km', 120, 40, 400, 10),
    control('far', 'Far distance · km', 1300, 600, 2500, 50),
    control('step', 'Grid step · °', 2, 1, 8, 1),
  ],
  'true-north': [
    control('sea', 'Sea hatching · mm', 0.9, 0.3, 4, 0.1),
    control('angle', 'Hatch angle · °', 0, 0, 180, 1),
    control('dash', 'Arctic circle dash · mm', 1.2, 0.3, 5, 0.1),
  ],
  'red-pencil': [
    control('water', 'Water hatching · mm', 0.7, 0.3, 4, 0.1),
    control('park', 'Park dots · mm', 0.9, 0.3, 4, 0.1),
    control('data', 'District hatching · mm', 2.2, 0.4, 6, 0.1),
  ],
  'rush-hour': [
    control('passes', 'Line passes', 5, 1, 9, 1),
    control('station', 'Station radius · mm', 0.95, 0.5, 2, 0.05),
    control('train', 'Train radius · mm', 1.5, 0.5, 3, 0.1),
  ],
  'schoolroom-atlas': [
    control('lines', 'Grid line limit', 3, 2, 10, 1),
    control('blur', 'Depth smoothing', 18, 2, 30, 1),
  ],
  'sixty-five-north': [
    control('gutter', 'Gutter · mm', 1.2, 0.5, 5, 0.1),
    control('margin', 'Margin · mm', 5, 2, 10, 0.5),
    control('hatch', 'Letter hatching · mm', 0.24, 0.2, 0.8, 0.02),
  ],
  'cookie-cutter': [
    control('angle', 'Hatch angle · °', -45, -90, 90, 1),
    control('blur', 'Belt smoothing', 6, 0, 20, 1),
  ],
  'afghan-rug': [
    control('height', 'High ground · m', 2400, 1600, 4500, 100),
    control('dune', 'Dune spacing · mm', 1.5, 0.5, 4, 0.1),
    control('ridge', 'Ridge floor', 0.6, 0.1, 0.9, 0.05),
  ],
  'shaky-ground': [
    control('mag', 'Minimum label magnitude', 6.5, 4.5, 9, 0.1),
    control('sea', 'Sea hatching · mm', 1.1, 0.4, 5, 0.1),
  ],
  'pen-atlas': [
    control('angle', 'Roof angle · °', 45, 0, 180, 1),
    control('dash', 'Trail dash · mm', 0.5, 0.2, 3, 0.1),
  ],
};

export function drawlandDefaults(style: DrawlandStyle): DrawlandValues {
  return Object.fromEntries(drawlandControls[style].map(c => [c.key, c.initial]));
}
