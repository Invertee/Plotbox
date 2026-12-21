const { parse } = require('acorn');
const drawland = require('drawland');

// Interpret only drawing expressions. Never evaluate pasted JavaScript in Node.
const calls = new Set(drawland.FUNCTIONS.filter(name =>
  !['features.json', 'features.geojson', 'burin.script', 'burin.terrain', 'paint'].includes(name)));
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
  const vars = new Map([['region', region]]);
  let viewsUsed = 0;
  let currentLine = 1;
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
        const name = c.type === 'Identifier' ? c.name :
          c.type === 'MemberExpression' && !c.computed && c.object.type === 'Identifier' ? c.object.name + '.' + c.property.name : '';
        if (!calls.has(name)) throw new Error('Unsupported drawing call ' + (name || 'expression'));
        const args = node.arguments.map(value);
        currentLine = node.loc.start.line;
        if (name === 'view' && (!views.has(args[1]) || ++viewsUsed > 4)) throw new Error('Use up to four built-in paper views, such as "city-grain".');
        if (name === 'output') args[0] = { ...region, ...args[0] };
        const [group, method] = name.split('.');
        return method ? graph[group][method](...args) : graph[group](...args);
      }
    }
    throw new Error('Unsupported expression ' + node.type);
  }

  try {
    for (const statement of program.body) {
      currentLine = statement.loc.start.line;
      if (statement.type === 'VariableDeclaration') {
        for (const variable of statement.declarations) {
          if (variable.id.type !== 'Identifier' || !variable.init) throw new Error('Declare a named value with an initializer.');
          vars.set(variable.id.name, value(variable.init));
        }
      } else if (statement.type === 'ExpressionStatement') value(statement.expression);
      else if (statement.type !== 'EmptyStatement') throw new Error('Use declarations and Drawland calls.');
    }
    const result = graph.finish();
    checkFrame(result);
    return JSON.stringify(result);
  } catch (error) {
    throw new Error('Line ' + currentLine + ' · ' + error.message);
  }
};
