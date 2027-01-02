// Functions of the flow pages that don't need Angular, so FlowTools.test.ts can run them in Node:
// import the services only with "import type".
import {
  FlowAnchor,
  FlowAnchorSide,
  FlowArrow,
  FlowArrowSpec,
  FlowCanvasExecution,
  FlowNode,
  FlowNodeSpec,
  FlowValidationProblem,
  FunctionType,
  Point2D,
  SimpleObj,
  dynamicVariableToText,
} from 'ejfdelgado-common-ts';
import type { BasicDataType } from '@services/firestore.service';

// The Firestore document of a flow
export interface FlowDataType extends BasicDataType {
  // FlowDesign as JSON text. A new flow doesn't have it yet.
  flow?: string;
}

// What is saved of a flow. canvas.getJson() also has the state of a run, which must not be saved:
// it may point to deleted nodes, or keep starting at a node that is no longer the start.
export interface FlowDesign {
  id: string;
  nodes: FlowNodeSpec[];
  arrows: FlowArrowSpec[];
  // Initial data of the flow
  model: any;
}

export interface Box extends Point2D {
  width: number;
  height: number;
}

export interface ArrowPath {
  // Attribute d of the SVG path
  d: string;
  // Where the text of the arrow goes
  label: Point2D;
}

export type ArrowEnd = 'origin' | 'destination';

// Where an end of an arrow is drawn. It has no normal while it is being dragged outside the nodes.
export type EndPoint = Point2D & { normal?: Point2D };

// The nodes and sides that an arrow connects
export type ArrowEnds = Pick<
  FlowArrow,
  'originNodeId' | 'originAnchor' | 'destinationNodeId' | 'destinationAnchor'
>;

/* ========= Design ========= */

export function getDesign(canvas: FlowCanvasExecution): FlowDesign {
  const { id, nodes, arrows, model } = canvas.getJson();
  return { id, nodes, arrows, model };
}

// Replaces the content of the canvas. Without text it is left empty. If it throws, the canvas keeps
// its previous content.
export async function loadDesign(canvas: FlowCanvasExecution, id: string, text?: string | null) {
  const design = text ? JSON.parse(text) : {};
  if (typeof design !== 'object' || design === null || Array.isArray(design)) {
    throw new Error('The design of the flow is not an object');
  }
  const { nodes = [], arrows = [], model = {} } = design;
  await canvas.loadJson({ id, nodes, arrows, model });
}

/* ========= Drawing ========= */

// Space between an arrow that goes around its node and the node
const LOOP_MARGIN = 40;
const LOOP_RADIUS = 12;
// Space between arrows with the same ends
const PARALLEL_GAP = 36;

// The rectangle with all the nodes, null if there are none
export function getBounds(canvas: FlowCanvasExecution): Box | null {
  if (canvas.nodes.length === 0) {
    return null;
  }
  const x = Math.min(...canvas.nodes.map((node) => node.x));
  const y = Math.min(...canvas.nodes.map((node) => node.y));
  const right = Math.max(...canvas.nodes.map((node) => node.x + node.width));
  const bottom = Math.max(...canvas.nodes.map((node) => node.y + node.height));
  return { x, y, width: right - x, height: bottom - y };
}

// The path of each arrow by id. They are computed together to separate the ones with the same ends.
// Other arrows can be given to see how they would look.
export function getArrowPaths(
  canvas: FlowCanvasExecution,
  allArrows: (ArrowEnds & { id: string })[] = canvas.arrows,
): Map<string, ArrowPath> {
  const groups = new Map<string, typeof allArrows>();
  for (const arrow of allArrows) {
    const key = arrowEnds(arrow).sort().join(' ');
    groups.set(key, [...(groups.get(key) ?? []), arrow]);
  }
  const paths = new Map<string, ArrowPath>();
  for (const arrows of groups.values()) {
    arrows.forEach((arrow, i) => {
      const origin = canvas.getNode(arrow.originNodeId);
      const destination = canvas.getNode(arrow.destinationNodeId);
      if (!origin || !destination) {
        return;
      }
      const from = origin.getAnchor(arrow.originAnchor);
      const to = destination.getAnchor(arrow.destinationAnchor);
      if (origin === destination) {
        paths.set(arrow.id, getLoopPath(origin, from, to, LOOP_MARGIN + (i * PARALLEL_GAP) / 2));
        return;
      }
      // Arrows in opposite directions are separated to the same side of the line
      const [end1, end2] = arrowEnds(arrow);
      const direction = end1 < end2 ? 1 : -1;
      const offset = (i - (arrows.length - 1) / 2) * PARALLEL_GAP * direction;
      paths.set(arrow.id, getCurvePath(from, to, offset));
    });
  }
  return paths;
}

function arrowEnds(arrow: ArrowEnds): string[] {
  return [
    `${arrow.originNodeId}:${arrow.originAnchor}`,
    `${arrow.destinationNodeId}:${arrow.destinationAnchor}`,
  ];
}

export function getEndPoints(
  canvas: FlowCanvasExecution,
  { originNodeId, originAnchor, destinationNodeId, destinationAnchor }: ArrowEnds,
): Record<ArrowEnd, EndPoint> | null {
  const origin = canvas.getNode(originNodeId)?.getAnchor(originAnchor);
  const destination = canvas.getNode(destinationNodeId)?.getAnchor(destinationAnchor);
  return origin && destination ? { origin, destination } : null;
}

// A curve that leaves and enters following the normals
export function getCurvePath(from: EndPoint, to: EndPoint, offset = 0): ArrowPath {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  const reach = Math.min(Math.max(distance / 2, 30), 200);
  const normal1 = from.normal ?? { x: 0, y: 0 };
  const normal2 = to.normal ?? { x: 0, y: 0 };
  // Perpendicular to the line between both ends
  const side = distance > 0 ? { x: -dy / distance, y: dx / distance } : { x: 0, y: 0 };
  // The middle of the curve moves 3/4 of what its control points do
  const shift = (offset * 4) / 3;
  const control1 = {
    x: from.x + normal1.x * reach + side.x * shift,
    y: from.y + normal1.y * reach + side.y * shift,
  };
  const control2 = {
    x: to.x + normal2.x * reach + side.x * shift,
    y: to.y + normal2.y * reach + side.y * shift,
  };
  return {
    d: `M ${print(from)} C ${print(control1)}, ${print(control2)}, ${print(to)}`,
    label: {
      x: (from.x + 3 * control1.x + 3 * control2.x + to.x) / 8,
      y: (from.y + 3 * control1.y + 3 * control2.y + to.y) / 8,
    },
  };
}

// An arrow from a node to itself, around the node
function getLoopPath(node: FlowNode, from: FlowAnchor, to: FlowAnchor, margin: number): ArrowPath {
  const away = (anchor: FlowAnchor) => ({
    x: anchor.x + anchor.normal.x * margin,
    y: anchor.y + anchor.normal.y * margin,
  });
  if (from.side === to.side) {
    // The editor doesn't create them, but a loaded flow may have them
    const { x, y } = from.normal;
    const tip = away({ ...from, x: from.x + x * margin, y: from.y + y * margin });
    const control1 = { x: tip.x + y * margin, y: tip.y + x * margin };
    const control2 = { x: tip.x - y * margin, y: tip.y - x * margin };
    return {
      d: `M ${print(from)} C ${print(control1)}, ${print(control2)}, ${print(to)}`,
      label: { x: from.x + x * margin * 1.5, y: from.y + y * margin * 1.5 },
    };
  }
  const start = away(from);
  const end = away(to);
  const vertical = (anchor: FlowAnchor) => anchor.normal.x === 0;
  let corners: Point2D[];
  let label: Point2D;
  if (vertical(from) !== vertical(to)) {
    corners = [vertical(from) ? { x: end.x, y: start.y } : { x: start.x, y: end.y }];
    label = corners[0];
  } else if (vertical(from)) {
    const x = node.x + node.width + margin;
    corners = [{ x, y: start.y }, { x, y: end.y }];
    // Not at the side of the node, where other arrows usually leave
    label = { x: (start.x + x) / 2, y: start.y };
  } else {
    const y = node.y + node.height + margin;
    corners = [{ x: start.x, y }, { x: end.x, y }];
    label = { x: (start.x + end.x) / 2, y };
  }
  return { d: getRoundedPath([from, start, ...corners, end, to]), label };
}

function getRoundedPath(points: Point2D[]): string {
  const parts = [`M ${print(points[0])}`];
  for (let i = 1; i < points.length - 1; i++) {
    const before = towards(points[i], points[i - 1]);
    const after = towards(points[i], points[i + 1]);
    parts.push(`L ${print(before)} Q ${print(points[i])}, ${print(after)}`);
  }
  parts.push(`L ${print(points[points.length - 1])}`);
  return parts.join(' ');
}

function towards(from: Point2D, to: Point2D): Point2D {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const ratio = distance > 0 ? Math.min(LOOP_RADIUS, distance / 2) / distance : 0;
  return { x: from.x + (to.x - from.x) * ratio, y: from.y + (to.y - from.y) * ratio };
}

function print({ x, y }: Point2D): string {
  return `${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`;
}

/* ========= Texts ========= */

// E.g. counter = increment(counter)
export function executionToText(execution: FunctionType): string {
  const text = dynamicVariableToText({
    type: 'FUN',
    constant: null,
    variable: '',
    func: execution,
  });
  const outputs = outputPaths(execution);
  return outputs.length > 0 ? `${outputs.join(', ')} = ${text}` : text;
}

// The library describes the problems in English and names the nodes by id
export function problemToText(
  { code, message, nodeId, arrowId, executionIndex, connector }: FlowValidationProblem,
  canvas: FlowCanvasExecution,
): string {
  const nodeName = (id?: string) => `"${(id && canvas.getNode(id)?.name) || 'sin nombre'}"`;
  const arrow = arrowId ? canvas.getArrow(arrowId) : undefined;
  let place = '';
  if (arrow) {
    place = `Flecha de ${nodeName(arrow.originNodeId)} a ${nodeName(arrow.destinationNodeId)}: `;
  } else if (nodeId) {
    const name = canvas.getNode(nodeId)?.executions[executionIndex ?? -1]?.name;
    const position = executionIndex === undefined ? '' : `, función ${executionIndex + 1}`;
    place = `Nodo ${nodeName(nodeId)}${position}${name ? ` (${name})` : ''}: `;
  }
  switch (code) {
    case 'noStartNode':
      return 'Ningún nodo está marcado como inicio';
    case 'unreachableNode':
      return `${place}no se llega a él desde el inicio`;
    case 'deadEnd':
      return `${place}el flujo termina aquí, pero no está marcado como fin`;
    case 'unknownFunction':
      return `${place}usa una función que no existe`;
    case 'unknownInput':
      return `${place}la función no tiene la entrada "${connector}"`;
    case 'unknownOutput':
      return `${place}la función no tiene la salida "${connector}"`;
    case 'missingInput':
      return `${place}falta el valor de la entrada "${connector}"`;
    case 'invalidInputType':
      return `${place}el valor de la entrada "${connector}" es de otro tipo`;
    case 'noOutput':
      return `${place}usa como valor una función que no devuelve nada`;
    default:
      // A newer library may have other problems
      return message;
  }
}

/* ========= Variables ========= */

// Keys separated by dots, like "person.name"
export function isVariablePath(path: string): boolean {
  return /^[^.\s]+(\.[^.\s]+)*$/.test(path) && !path.split('.').includes('__proto__');
}

function outputPaths(execution: FunctionType): string[] {
  return (execution.outputs ?? []).map(({ source }) => source?.variable).filter((path) => !!path);
}

// The JSON for the variable pickers, which only offer the paths that exist in it: the initial data,
// plus what the functions and the engine write. It is a copy.
export function getKnownVariables(canvas: FlowCanvasExecution): any {
  let known = structuredClone(canvas.model ?? {});
  const add = (path: string, value: any) => {
    if (isVariablePath(path) && SimpleObj.getValue(known, path) === undefined) {
      known = SimpleObj.recreate(known, path, value);
    }
  };
  for (const node of canvas.nodes) {
    node.executions.flatMap(outputPaths).forEach((path) => add(path, null));
  }
  // The engine writes it when a node fails
  add(FlowCanvasExecution.ERROR_VARIABLE, { nodeId: '', errorMessage: '', timestamp: 0 });
  return known;
}

// All the paths of a JSON, to suggest them
export function listPaths(json: any, max = 200): string[] {
  const paths: string[] = [];
  const visit = (value: any, prefix: string) => {
    if (typeof value !== 'object' || value === null) {
      return;
    }
    for (const key of Object.keys(value)) {
      if (paths.length >= max) {
        return;
      }
      const path = prefix ? `${prefix}.${key}` : key;
      paths.push(path);
      visit(value[key], path);
    }
  };
  visit(json, '');
  return paths;
}

/* ========= Edition ========= */

// The first "Nodo N" that no node has
export function newNodeName(canvas: FlowCanvasExecution): string {
  const names = new Set(canvas.nodes.map((node) => node.name));
  let i = 1;
  while (names.has(`Nodo ${i}`)) {
    i++;
  }
  return `Nodo ${i}`;
}

// The node at a point, the one on top if there are several. With a margin, also around the node.
export function getNodeAt(
  canvas: FlowCanvasExecution,
  { x, y }: Point2D,
  margin = 0,
): FlowNode | undefined {
  return [...canvas.nodes]
    .reverse()
    .find(
      (node) =>
        x >= node.x - margin &&
        x <= node.x + node.width + margin &&
        y >= node.y - margin &&
        y <= node.y + node.height + margin,
    );
}

// The side where an arrow enters when it is dropped at a point of a node. An arrow to the same node
// needs another side.
export function getDropSide(node: FlowNode, point: Point2D, except?: FlowAnchorSide): FlowAnchor {
  const distance = (anchor: FlowAnchor) => Math.hypot(anchor.x - point.x, anchor.y - point.y);
  return node.anchors
    .filter(({ side }) => side !== except)
    .reduce((best, anchor) => (distance(anchor) < distance(best) ? anchor : best));
}

// What an arrow would connect if one of its ends is dropped at a point, null if there is no node. The
// margin makes it possible to drop it a bit outside, because the sides are at the border.
export function getDropEnds(
  canvas: FlowCanvasExecution,
  arrow: ArrowEnds,
  end: ArrowEnd,
  point: Point2D,
  margin = 0,
): ArrowEnds | null {
  // Being inside a node is better than being close to another one
  const node = getNodeAt(canvas, point) ?? getNodeAt(canvas, point, margin);
  if (!node) {
    return null;
  }
  const { originNodeId, originAnchor, destinationNodeId, destinationAnchor } = arrow;
  if (end === 'origin') {
    const except = node.id === destinationNodeId ? destinationAnchor : undefined;
    const { side } = getDropSide(node, point, except);
    return { originNodeId: node.id, originAnchor: side, destinationNodeId, destinationAnchor };
  }
  const except = node.id === originNodeId ? originAnchor : undefined;
  const { side } = getDropSide(node, point, except);
  return { originNodeId, originAnchor, destinationNodeId: node.id, destinationAnchor: side };
}

// Changes what an arrow connects. It keeps its id, kind and conditions. Each node has a list of its
// arrows, which the library only updates when they are added or removed.
export function setArrowEnds(canvas: FlowCanvasExecution, arrow: FlowArrow, ends: ArrowEnds) {
  canvas.getNode(arrow.originNodeId)?.removeArrowOrigin(arrow.id);
  canvas.getNode(arrow.destinationNodeId)?.removeArrowDestination(arrow.id);
  Object.assign(arrow, ends);
  canvas.getNode(arrow.originNodeId)?.addArrowAsOrigin(arrow.id);
  canvas.getNode(arrow.destinationNodeId)?.addArrowAsDestination(arrow.id);
}
