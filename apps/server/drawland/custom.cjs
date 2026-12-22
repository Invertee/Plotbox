const { parse } = require('acorn');
const drawland = require('drawland');

// Interpret only drawing expressions. Never evaluate pasted JavaScript in Node.
const calls = new Set(drawland.FUNCTIONS.filter(name =>
  !['features.json', 'burin.script', 'burin.terrain', 'paint'].includes(name)));
const views = new Set(['city-grain', 'napkin-sketch', 'beton-brut', 'tree-line', 'lead-line', 'salt-and-stone']);
const blocked = new Set(['__proto__', 'constructor', 'prototype', 'file', 'url', 'source', 'screen', 'slices', 'warp']);

function checkFrame(graph) {
  const { width, height, scale, lat, lng, tileZoom } = graph.output;
  const ratio = Number(String(scale).replace(/^1:/, ''));
  if (!(width > 0 && height > 0 && width <= 1000 && height <= 1000 && ratio > 0 &&
    Math.max(width, height) * ratio <= 50000000 && Math.abs(lat) <= 85 && Math.abs(lng) <= 180 &&
    (tileZoom == null || tileZoom <= 14))) throw new Error('Use a paper map up to 50 km across and tile zoom 14 or lower.');
  for (const view of graph.views ?? []) checkFrame(view.graph);
}

module.exports = function customGraph(script, region) {
  const program = parse(script, { ecmaVersion: 2022, locations: true });
  const graph = new drawland.Graph();
  let vars = new Map([['region', region]]);
  let iterations = 0;
  let viewsUsed = 0;
  let currentLine = 1;
  function iterate(node) {
    const items = value(node.callee.object);
    const [fn] = node.arguments;
    if (!Array.isArray(items) || node.arguments.length !== 1 || fn?.type !== 'ArrowFunctionExpression' ||
        fn.async || fn.params.length > 2 || fn.params.some(p => p.type !== 'Identifier')) {
      throw new Error('Use an array and an arrow function with optional item and index parameters.');
    }
    // Charge nested calls against the same per-script budget.
    iterations += items.length;
    if (iterations > 1000) throw new Error('Use at most 1000 array iterations per script.');
    const outer = vars;
    const run = (item, index) => {
      vars = new Map(outer);
      if (fn.params[0]) vars.set(fn.params[0].name, item);
      if (fn.params[1]) vars.set(fn.params[1].name, index);
      try {
        return fn.expression ? value(fn.body) : statements(fn.body.body, true);
      } finally {
        vars = outer;
      }
    };
    return node.callee.property.name === 'map' ? items.map(run) : items.forEach(run);
  }

  function value(node) {
    currentLine = node.loc.start.line;
    switch (node.type) {
      case 'Literal':
        if (!node.regex && !node.bigint) return node.value;
        break;
      case 'Identifier':
        if (vars.has(node.name)) return vars.get(node.name);
        throw new Error('Unknown name ' + node.name);
      case 'ObjectExpression': {
        const result = {};
        for (const p of node.properties) {
          const key = p.key?.name ?? p.key?.value;
          if (p.type !== 'Property' || p.computed || p.kind !== 'init' || typeof key !== 'string' || blocked.has(key)) {
            throw new Error('Unsupported property ' + (key ?? 'or spread'));
          }
          result[key] = value(p.value);
          if (key === 'projection' && result[key] !== 'webmercator') throw new Error('Use webmercator projection.');
        }
        return result;
      }
      case 'TemplateLiteral':
        return node.quasis.map((q, i) => q.value.cooked + (i < node.expressions.length ? String(value(node.expressions[i])) : '')).join('');
      case 'ArrayExpression': return node.elements.map(value);
      case 'UnaryExpression':
        if (node.operator === '-') return -value(node.argument);
        break;
      case 'BinaryExpression': {
        const a = value(node.left), b = value(node.right);
        if (node.operator === '+') return a + b;
        if (node.operator === '-') return a - b;
        if (node.operator === '*') return a * b;
        if (node.operator === '/') return a / b;
        break;
      }
      case 'MemberExpression': {
        const base = node.object.name;
        const obj = base === 'world' || base === 'page' ? graph[base] : value(node.object);
        const key = node.computed ? value(node.property) : node.property.name;
        if (obj != null && Object.hasOwn(obj, key) && typeof obj[key] !== 'function') return obj[key];
        throw new Error('Unknown drawing property ' + key);
      }
      case 'CallExpression': {
        const c = node.callee;
        if (c.type === 'MemberExpression' && !c.computed && ['map', 'forEach'].includes(c.property.name)) {
          return iterate(node);
        }
        const name = c.type === 'Identifier' ? c.name :
          c.type === 'MemberExpression' && !c.computed && c.object.type === 'Identifier' ? c.object.name + '.' + c.property.name : '';
        if (!calls.has(name)) throw new Error('Unsupported drawing call ' + (name || 'expression'));
        const args = node.arguments.map(value);
        currentLine = node.loc.start.line;
        if (name === 'features.geojson' && (args.length !== 1 || args[0]?.type !== 'FeatureCollection' ||
            !Array.isArray(args[0].features))) throw new Error('Use an inline GeoJSON FeatureCollection.');
        if (name === 'view' && (!views.has(args[1]) || ++viewsUsed > 4)) throw new Error('Use up to four built-in paper views, such as "city-grain".');
        if (name === 'output') args[0] = { ...region, ...args[0] };
        const [group, method] = name.split('.');
        return method ? graph[group][method](...args) : graph[group](...args);
      }
    }
    throw new Error('Unsupported expression ' + node.type);
  }

  function statements(body, inCallback = false) {
    for (const statement of body) {
      currentLine = statement.loc.start.line;
      if (inCallback && statement.type === 'ReturnStatement') return statement.argument ? value(statement.argument) : undefined;
      if (statement.type === 'VariableDeclaration') {
        for (const { id, init } of statement.declarations) {
          if (init && id.type === 'Identifier') vars.set(id.name, value(init));
          else if (init && id.type === 'ArrayPattern' && id.elements.every(e => e?.type === 'Identifier')) {
            const items = value(init);
            if (!Array.isArray(items)) throw new Error('Expected an array to destructure.');
            id.elements.forEach((e, i) => vars.set(e.name, items[i]));
          } else throw new Error('Declare a named value with an initializer.');
        }
      } else if (statement.type === 'ExpressionStatement') value(statement.expression);
      else if (statement.type !== 'EmptyStatement') throw new Error('Use declarations and Drawland calls.');
    }
  }

  try {
    statements(program.body);
    const result = graph.finish();
    checkFrame(result);
    return JSON.stringify(result);
  } catch (error) {
    throw new Error('Line ' + currentLine + ' · ' + error.message);
  }
};
