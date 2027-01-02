// Plain script, as the project has no test runner:
// npx esbuild src/app/tools/FlowTools.test.ts --bundle --platform=node --format=esm --tsconfig=tsconfig.json --outfile=/tmp/flow-tools.mjs && node /tmp/flow-tools.mjs
import { FlowCanvasExecution } from 'ejfdelgado-common-ts';
import {
  executionToText,
  getArrowPaths,
  getBounds,
  getDesign,
  getDropEnds,
  getDropSide,
  getEndPoints,
  getKnownVariables,
  getNodeAt,
  isVariablePath,
  listPaths,
  loadDesign,
  newNodeName,
  problemToText,
  setArrowEnds,
} from './FlowTools';

let failures = 0;

function check(name: string, actual: any, expected: any) {
  const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== b) {
    failures++;
    console.error(`FAIL ${name}\n  actual:   ${a}\n  expected: ${b}`);
  }
}

const variable = (path: string) => ({ type: 'VAR' as const, variable: path, constant: null });

const increment = (from: string, to: string) => ({
  name: 'increment',
  inputs: [{ name: 'in', source: variable(from) }],
  outputs: to ? [{ name: 'out', source: variable(to) }] : [],
});

// a (start) -> b (end), with a loop in a
async function sample(): Promise<FlowCanvasExecution> {
  const canvas = new FlowCanvasExecution('f');
  const size = { type: '', width: 200, height: 100 };
  await loadDesign(
    canvas,
    'f',
    JSON.stringify({
      nodes: [
        { ...size, id: 'a', name: 'A', x: 0, y: 0, isStart: true, executions: [increment('n', 'n')] },
        { ...size, id: 'b', name: 'B', x: 400, y: 50, isEnd: true },
      ],
      arrows: [
        { id: 'loop', originNodeId: 'a', originAnchor: 'bottom', destinationNodeId: 'a', destinationAnchor: 'top' },
        { id: 'ab', originNodeId: 'a', originAnchor: 'right', destinationNodeId: 'b', destinationAnchor: 'left' },
      ],
      model: { n: 0 },
    }),
  );
  return canvas;
}

async function reload(canvas: FlowCanvasExecution): Promise<FlowCanvasExecution> {
  const copy = new FlowCanvasExecution('other');
  await loadDesign(copy, 'f', JSON.stringify(getDesign(canvas)));
  return copy;
}

async function main() {
  // Design
  const empty = new FlowCanvasExecution();
  await loadDesign(empty, 'doc');
  check('empty design', getDesign(empty), { id: 'doc', nodes: [], arrows: [], model: {} });
  check('empty bounds', getBounds(empty), null);

  let canvas = await sample();
  check('save and load', getDesign(await reload(canvas)), getDesign(canvas));
  check('keys', Object.keys(getDesign(canvas)), ['id', 'nodes', 'arrows', 'model']);

  await canvas.removeNode('a');
  check('without the start node', (await reload(canvas)).nodes.map((node) => node.id), ['b']);

  canvas = await sample();
  canvas.getNode('a')!.isStart = false;
  canvas.getNode('b')!.isStart = true;
  check('start moved', (await reload(canvas)).currentNodeIds.map((status) => status.nodeId), ['b']);

  canvas = await sample();
  for (const text of ['{', '[]', '3', '{"nodes":[{"type":"unknown"}]}']) {
    const error = await loadDesign(canvas, 'f', text).then(() => null, (e) => e);
    check(`invalid ${text}`, error instanceof Error, true);
  }
  check('kept after an error', canvas.nodes.length, 2);

  // Drawing
  check('bounds', getBounds(canvas), { x: 0, y: 0, width: 600, height: 150 });
  let paths = getArrowPaths(canvas);
  check('curve', paths.get('ab'), { d: 'M 200 50 C 303.1 50, 296.9 100, 400 100', label: { x: 300, y: 75 } });
  check('loop around the node', paths.get('loop')?.label, { x: 170, y: 140 });
  check('loop ends', /^M 100 100 .* L 100 0$/.test(paths.get('loop')?.d ?? ''), true);

  const [origin, destination] = [{ originNodeId: 'a', originAnchor: 'right' as const }, { destinationNodeId: 'b', destinationAnchor: 'left' as const }];
  await canvas.addArrow({ id: 'ab2', ...origin, ...destination });
  await canvas.addArrow({ id: 'ba', originNodeId: 'b', originAnchor: 'left', destinationNodeId: 'a', destinationAnchor: 'right' });
  await canvas.addArrow({ id: 'loop2', originNodeId: 'a', originAnchor: 'bottom', destinationNodeId: 'a', destinationAnchor: 'top' });
  await canvas.addArrow({ id: 'same', originNodeId: 'a', originAnchor: 'left', destinationNodeId: 'a', destinationAnchor: 'left' });
  paths = getArrowPaths(canvas);
  const labels = canvas.arrows.map((arrow) => JSON.stringify(paths.get(arrow.id)?.label));
  check('arrows with the same ends are separated', new Set(labels).size, canvas.arrows.length);
  check('no broken numbers', [...paths.values()].some(({ d }) => d.includes('NaN')), false);

  // Texts
  check('function', executionToText(increment('n', 'total')), 'total = increment(n)');
  check('function without output', executionToText(increment('n', '')), 'increment(n)');
  canvas = await sample();
  check('no problems', canvas.validate(), []);
  canvas.getNode('a')!.isStart = false;
  canvas.getNode('b')!.executions = [increment('', 'x'), { name: 'missing', inputs: [], outputs: [] }];
  const texts = canvas.validate().map((problem) => problemToText(problem, canvas));
  check('without start', texts.includes('Ningún nodo está marcado como inicio'), true);
  check('unknown function', texts.includes('Nodo "B", función 2 (missing): usa una función que no existe'), true);

  // Variables
  canvas = await sample();
  canvas.getNode('a')!.executions = [increment('n', 'result.total'), increment('n', 'n'), increment('n', '')];
  const known = getKnownVariables(canvas);
  check('known variables', known, { n: 0, result: { total: null }, lastError: { nodeId: '', errorMessage: '', timestamp: 0 } });
  check('the model is not changed', canvas.model, { n: 0 });
  check('paths', listPaths({ a: { b: [1] }, c: null }), ['a', 'a.b', 'a.b.0', 'c']);
  check('valid paths', ['a', 'a.b', 'a.0.b', 'ñ'].every(isVariablePath), true);
  check('invalid paths', ['', '.a', 'a.', 'a..b', 'a b', 'a.__proto__'].some(isVariablePath), false);

  // Edition
  check('first name', newNodeName(canvas), 'Nodo 1');
  await canvas.addNode({ type: '', name: 'Nodo 1' });
  check('next name', newNodeName(canvas), 'Nodo 2');
  check('node on top', getNodeAt(canvas, { x: 10, y: 10 })?.name, 'Nodo 1');
  check('no node there', getNodeAt(canvas, { x: -10, y: 10 }), undefined);
  const a = canvas.getNode('a')!;
  check('closest side', getDropSide(a, { x: 190, y: 50 }).side, 'right');
  check('another side', getDropSide(a, { x: 190, y: 50 }, 'right').side !== 'right', true);

  // Move the ends of an arrow
  canvas = await sample();
  await canvas.addNode({ type: '', id: 'c', name: 'C', x: 400, y: 300, width: 200, height: 100 });
  const ab = canvas.getArrow('ab')!;
  ab.kind = 'onError';
  const ends = { originNodeId: 'a', originAnchor: 'right', destinationNodeId: 'b', destinationAnchor: 'left' };
  check('to another side', getDropEnds(canvas, ab, 'destination', { x: 500, y: 60 }), { ...ends, destinationAnchor: 'top' });
  check('to another node', getDropEnds(canvas, ab, 'destination', { x: 410, y: 350 }), { ...ends, destinationNodeId: 'c' });
  check('the origin', getDropEnds(canvas, ab, 'origin', { x: 500, y: 390 }), { ...ends, originNodeId: 'c', originAnchor: 'bottom' });
  check('no node to drop it', getDropEnds(canvas, ab, 'destination', { x: 500, y: 250 }), null);
  check('close to a node', getDropEnds(canvas, ab, 'destination', { x: 500, y: 290 }, 20), { ...ends, destinationNodeId: 'c', destinationAnchor: 'top' });
  check('inside is better than close', getDropEnds(canvas, ab, 'destination', { x: 410, y: 149 }, 200)?.destinationNodeId, 'b');
  check('a loop has two sides', getDropEnds(canvas, ab, 'destination', { x: 199, y: 50 })?.destinationAnchor !== 'right', true);
  check('a loop has two sides, from the origin', getDropEnds(canvas, ab, 'origin', { x: 401, y: 100 })?.originAnchor !== 'left', true);

  const moved = { ...ends, destinationNodeId: 'c', destinationAnchor: 'top' } as const;
  const preview = getArrowPaths(canvas, [{ id: 'ab', ...moved } as any]).get('ab');
  setArrowEnds(canvas, ab, moved as any);
  check('drawn as it was shown', getArrowPaths(canvas).get('ab'), preview);
  const points = getEndPoints(canvas, ab);
  check('end points', [points?.origin.x, points?.origin.y, points?.destination.x, points?.destination.y], [200, 50, 500, 300]);
  check('only the ends change', canvas.getArrow('ab')!.getJson(), { ...ab.getJson(), id: 'ab', kind: 'onError', ...moved });
  check('same problems after loading it', canvas.validate(), (await reload(canvas)).validate());
  await canvas.removeNode('b');
  check('it is no longer of the old node', canvas.arrows.map(({ id }) => id), ['loop', 'ab']);
  await canvas.removeNode('c');
  check('it is of the new node', canvas.arrows.map(({ id }) => id), ['loop']);

  console.log(failures ? `${failures} failed` : 'All passed');
  process.exitCode = failures ? 1 : 0;
}

main();
