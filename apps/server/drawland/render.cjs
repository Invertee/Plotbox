// Drawland writes native progress to stderr. A process per job keeps logs
// separate and lets us stop native work when the browser disconnects.
const drawland = require('drawland');
const { text } = require('node:stream/consumers');

async function render() {
  const script = await text(process.stdin);
  let options = { script };
  if (process.argv.includes('--custom')) {
    const { source, region } = JSON.parse(script);
    try {
      options = { graph: require('./custom.cjs')(source, region) };
    } catch (error) {
      return { error: error.message.slice(0, 400) };
    }
  }
  const map = await drawland.draw({ ...options, progress: true });
  const strokes = map.groups.reduce((sum, group) => sum + group.strokes, 0);
  if (!strokes) return { error: 'No strokes here. Choose another style or location.' };
  const svg = map.svg;
  if (strokes > 120_000 || svg.length > 12_000_000) {
    return { error: 'This map is too detailed. Zoom in or choose a simpler style.' };
  }
  return { svg };
}

render().then(result => process.stdout.write(JSON.stringify(result))).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
