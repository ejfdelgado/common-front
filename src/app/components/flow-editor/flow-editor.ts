import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import {
  JsonNodeDialog,
  JsonNodeDialogData,
} from '@components/json-editor/json-leaf-editor/json-node-dialog/json-node-dialog';
import { UINotificationSrv } from '@services/uinotifications.service';
import {
  ArrowEnd,
  EndPoint,
  executionToText,
  getArrowPaths,
  getBounds,
  getCurvePath,
  getDesign,
  getDropEnds,
  getDropSide,
  getEndPoints,
  getKnownVariables,
  getNodeAt,
  loadDesign,
  newNodeName,
  problemToText,
  setArrowEnds,
} from '@tools/FlowTools';
import { isTextEntry } from '@tools/HtmlUtil';
import {
  FLOW_CONTROL_IDS,
  FlowAnchor,
  FlowArrow,
  FlowCanvasExecution,
  FlowControlId,
  FlowNode,
  FlowValidationProblem,
  FlowValidationSeverity,
  Point2D,
  compositeConditionToText,
} from 'ejfdelgado-common-ts';
import { firstValueFrom } from 'rxjs';
import { FlowArrowDialog, FlowArrowDialogData, FlowArrowValue } from './arrow-dialog/arrow-dialog';
import { FlowHistory } from './flow-history';
import { FlowNodeDialog, FlowNodeDialogData, FlowNodeValue } from './node-dialog/node-dialog';

interface View extends Point2D {
  scale: number;
}

interface Selection {
  type: 'node' | 'arrow';
  id: string;
}

// What the pointer is doing since it went down
type GestureKind =
  | { kind: 'pan'; view: View }
  // offset: from the corner of the node to the pointer
  | { kind: 'move'; node: FlowNode; offset: Point2D }
  | { kind: 'resize'; node: FlowNode; control: FlowControlId }
  | { kind: 'connect'; node: FlowNode; anchor: FlowAnchor; point: Point2D }
  | { kind: 'select'; id: string }
  // Drags an end of an arrow to another side or node
  | { kind: 'reconnect'; arrow: FlowArrow; end: ArrowEnd; point: Point2D }
  // Two fingers
  | { kind: 'pinch'; view: View; distance: number };

type Reconnection = Extract<GestureKind, { kind: 'reconnect' }>;

type Gesture = GestureKind & { pointerId: number; start: Point2D };

interface NodeView {
  node: FlowNode;
  // Texts of the functions that fit in the box
  lines: string[];
  // How many don't fit
  hidden: number;
  severity?: FlowValidationSeverity;
}

interface ArrowView {
  arrow: FlowArrow;
  d: string;
  label: Point2D;
  ends: Record<ArrowEnd, EndPoint>;
  text: string;
  severity?: FlowValidationSeverity;
}

interface ProblemView {
  problem: FlowValidationProblem;
  text: string;
}

const GRID = 10;
const NODE_SIZE = { width: 200, height: 100 };
const MIN_SCALE = 0.2;
const MAX_SCALE = 2.5;
const ZOOM_STEP = 1.25;
// Space around the diagram when it is shown whole
const FIT_PADDING = 60;
// Pixels the pointer must move to be a drag and not a click
const DRAG_THRESHOLD = 4;
// Pixels around a node where the end of an arrow can also be dropped
const DROP_MARGIN = 24;
const DOUBLE_TAP_MILLIS = 400;
// Same measures as in flow-editor.scss
const NODE_HEADER_HEIGHT = 34;
const NODE_LINE_HEIGHT = 18;

// Draws the flow of a canvas and edits it. The canvas is modified in place.
@Component({
  selector: 'app-flow-editor',
  standalone: true,
  imports: [NgTemplateOutlet, MatButtonModule, MatIcon],
  templateUrl: './flow-editor.html',
  styleUrl: './flow-editor.scss',
})
export class FlowEditor implements OnInit, AfterViewInit, OnDestroy {
  @Input({ required: true }) canvas!: FlowCanvasExecution;
  // After each change of the flow. Not while something is being dragged.
  @Output() changed = new EventEmitter<void>();

  @ViewChild('viewport') viewportRef!: ElementRef<HTMLElement>;

  view: View = { x: 0, y: 0, scale: 1 };
  nodeViews: NodeView[] = [];
  arrowViews: ArrowView[] = [];
  problems: ProblemView[] = [];
  errorCount = 0;
  problemsOpened = false;
  // By id, because undo creates new objects
  selection: Selection | null = null;
  gesture: Gesture | null = null;
  history!: FlowHistory;

  readonly controlIds = FLOW_CONTROL_IDS;
  readonly arrowEnds: ArrowEnd[] = ['origin', 'destination'];

  // Where each finger or the mouse is, in pixels of the screen
  private pointers = new Map<number, Point2D>();
  private moved = false;
  private lastTap = { key: '', time: 0 };
  private severities = new Map<string, FlowValidationSeverity>();
  // The changes of the canvas are async and can't overlap
  private queue: Promise<void> = Promise.resolve();
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    private cdr: ChangeDetectorRef,
    private dialog: MatDialog,
    private notifSrv: UINotificationSrv,
  ) {}

  ngOnInit(): void {
    this.history = new FlowHistory(this.snapshot());
    this.refresh();
  }

  ngAfterViewInit(): void {
    // The first time it has a size
    this.resizeObserver = new ResizeObserver(() => {
      if (this.viewportRef.nativeElement.clientWidth > 0) {
        this.resizeObserver?.disconnect();
        this.fit();
        this.cdr.markForCheck();
      }
    });
    this.resizeObserver.observe(this.viewportRef.nativeElement);
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
  }

  /* ========= Changes ========= */

  private snapshot(): string {
    return JSON.stringify(getDesign(this.canvas));
  }

  // Ends a change of the canvas
  private commit() {
    if (this.history.push(this.snapshot())) {
      this.refresh();
      this.changed.emit();
    }
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(task).catch((error) => {
      console.error(error);
      this.notifSrv.show('No se pudo hacer el cambio');
    });
    return this.queue;
  }

  undo() {
    this.restore(() => this.history.undo());
  }

  redo() {
    this.restore(() => this.history.redo());
  }

  private restore(getState: () => string) {
    if (this.gesture) {
      return;
    }
    this.enqueue(async () => {
      await loadDesign(this.canvas, this.canvas.id, getState());
      this.refresh();
      this.changed.emit();
    });
  }

  private refresh() {
    // An empty flow is not a mistake
    const problems = this.canvas.nodes.length > 0 ? this.canvas.validate() : [];
    const rank = (problem: FlowValidationProblem) => (problem.severity === 'error' ? 0 : 1);
    problems.sort((a, b) => rank(a) - rank(b));
    this.problems = problems.map((problem) => ({
      problem,
      text: problemToText(problem, this.canvas),
    }));
    this.errorCount = problems.filter(({ severity }) => severity === 'error').length;
    this.severities.clear();
    for (const { severity, arrowId, nodeId } of problems) {
      const id = arrowId ?? nodeId;
      // The errors go first
      if (id && !this.severities.has(id)) {
        this.severities.set(id, severity);
      }
    }
    this.updateViews();
    if (this.selection && !this.selectedNode() && !this.selectedArrow()) {
      this.selection = null;
    }
    this.cdr.markForCheck();
  }

  // What is drawn. Also while something is being dragged.
  private updateViews() {
    this.nodeViews = this.canvas.nodes.map((node) => {
      const space = Math.max(Math.floor((node.height - NODE_HEADER_HEIGHT) / NODE_LINE_HEIGHT), 0);
      const total = node.executions.length;
      // The last line says how many are hidden
      const shown = total > space ? Math.max(space - 1, 0) : total;
      return {
        node,
        lines: node.executions.slice(0, shown).map(executionToText),
        hidden: space > 0 ? total - shown : 0,
        severity: this.severities.get(node.id),
      };
    });
    this.updateArrowViews();
  }

  private updateArrowViews() {
    const { canvas, gesture } = this;
    const dragged = gesture?.kind === 'reconnect' && this.moved ? gesture : null;
    const dropEnds = dragged && this.dropEnds(dragged);
    // The dragged arrow is drawn as it would be if it is dropped now
    const arrows = canvas.arrows.map((arrow) =>
      arrow === dragged?.arrow && dropEnds ? { id: arrow.id, ...dropEnds } : arrow,
    );
    const paths = getArrowPaths(canvas, arrows);
    this.arrowViews = canvas.arrows.flatMap((arrow, i) => {
      let path = paths.get(arrow.id);
      const ends = getEndPoints(canvas, arrows[i]);
      if (!path || !ends) {
        return [];
      }
      if (arrow === dragged?.arrow && !dropEnds) {
        // There is no node to drop it, so that end follows the pointer
        ends[dragged.end] = dragged.point;
        path = getCurvePath(ends.origin, ends.destination);
      }
      const text = compositeConditionToText(arrow.conditions);
      return [{ arrow, ...path, ends, text, severity: this.severities.get(arrow.id) }];
    });
  }

  /* ========= Selection ========= */

  isSelected(type: Selection['type'], id: string): boolean {
    return this.selection?.type === type && this.selection.id === id;
  }

  selectedNode(): FlowNode | null {
    const { selection } = this;
    return (selection?.type === 'node' && this.canvas.getNode(selection.id)) || null;
  }

  selectedArrow(): ArrowView | null {
    const { selection } = this;
    return (
      (selection?.type === 'arrow' &&
        this.arrowViews.find(({ arrow }) => arrow.id === selection.id)) ||
      null
    );
  }

  editSelection() {
    const node = this.selectedNode();
    const arrow = this.selectedArrow()?.arrow;
    if (node) {
      this.editNode(node);
    } else if (arrow) {
      this.editArrow(arrow);
    }
  }

  removeSelection() {
    const { selection } = this;
    if (!selection || this.gesture) {
      return;
    }
    this.enqueue(async () => {
      if (selection.type === 'node') {
        await this.canvas.removeNode(selection.id);
      } else {
        await this.canvas.removeArrow(selection.id);
      }
      this.commit();
    });
  }

  /* ========= Nodes, arrows and data ========= */

  // In the center of what is visible, or with its center at a point
  addNode(center?: Point2D) {
    const { clientWidth, clientHeight } = this.viewportRef.nativeElement;
    const { x, y } = center ?? this.toDiagram({ x: clientWidth / 2, y: clientHeight / 2 });
    const corner = this.snap({ x: x - NODE_SIZE.width / 2, y: y - NODE_SIZE.height / 2 });
    return this.enqueue(async () => {
      // Not exactly over another one
      while (this.canvas.nodes.some((node) => node.x === corner.x && node.y === corner.y)) {
        corner.x += GRID * 2;
        corner.y += GRID * 2;
      }
      const node = await this.canvas.addNode({
        type: '',
        name: newNodeName(this.canvas),
        ...corner,
        ...NODE_SIZE,
        isStart: this.canvas.nodes.length === 0,
      });
      this.selection = { type: 'node', id: node.id };
      this.commit();
    });
  }

  private async editNode({ id, name, isStart, isEnd, executions }: FlowNode) {
    const value = await this.openDialog<FlowNodeDialogData, FlowNodeValue>(FlowNodeDialog, {
      value: { name, isStart, isEnd, executions },
      json: getKnownVariables(this.canvas),
    });
    const node = this.canvas.getNode(id);
    if (value && node) {
      Object.assign(node, value);
      this.commit();
    }
  }

  private async editArrow({ id, kind, conditions, originNodeId, destinationNodeId }: FlowArrow) {
    const value = await this.openDialog<FlowArrowDialogData, FlowArrowValue>(FlowArrowDialog, {
      value: { kind, conditions },
      originName: this.canvas.getNode(originNodeId)?.name ?? '',
      destinationName: this.canvas.getNode(destinationNodeId)?.name ?? '',
      json: getKnownVariables(this.canvas),
    });
    const arrow = this.canvas.getArrow(id);
    if (value && arrow) {
      Object.assign(arrow, value);
      this.commit();
    }
  }

  async editInitialData() {
    const result = await this.openDialog<JsonNodeDialogData, { value: any }>(JsonNodeDialog, {
      value: this.canvas.model,
      title: 'Datos iniciales',
    });
    if (result) {
      this.canvas.model = result.value;
      this.commit();
    }
  }

  private openDialog<D, R>(component: new (...args: any[]) => unknown, data: D) {
    // Without disableClose, a click outside would lose the edition
    const config = { width: '600px', maxWidth: '95vw', autoFocus: false, disableClose: true, data };
    return firstValueFrom(this.dialog.open<unknown, D, R>(component, config).afterClosed());
  }

  /* ========= Problems ========= */

  toggleProblems(opened = !this.problemsOpened) {
    this.problemsOpened = opened;
    this.cdr.markForCheck();
  }

  showProblem({ nodeId, arrowId }: FlowValidationProblem) {
    const node = nodeId && !arrowId ? this.canvas.getNode(nodeId) : undefined;
    if (node) {
      this.selection = { type: 'node', id: node.id };
      this.centerAt({ x: node.x + node.width / 2, y: node.y + node.height / 2 });
    } else if (arrowId) {
      this.selection = { type: 'arrow', id: arrowId };
      const arrow = this.selectedArrow();
      if (arrow) {
        this.centerAt(arrow.label);
      }
    }
  }

  /* ========= View ========= */

  // From pixels of the viewport to the diagram
  private toDiagram({ x, y }: Point2D): Point2D {
    return { x: (x - this.view.x) / this.view.scale, y: (y - this.view.y) / this.view.scale };
  }

  // From pixels of the screen to pixels of the viewport
  private toViewport({ x, y }: Point2D): Point2D {
    const rect = this.viewportRef.nativeElement.getBoundingClientRect();
    return { x: x - rect.left, y: y - rect.top };
  }

  private snap({ x, y }: Point2D): Point2D {
    return { x: Math.round(x / GRID) * GRID, y: Math.round(y / GRID) * GRID };
  }

  // Changes the scale keeping the diagram in place at a point of the viewport
  private zoomAt(point: Point2D, scale: number) {
    const { x, y } = this.toDiagram(point);
    const limited = Math.min(Math.max(scale, MIN_SCALE), MAX_SCALE);
    this.view = { x: point.x - x * limited, y: point.y - y * limited, scale: limited };
  }

  zoom(direction: 1 | -1) {
    const { clientWidth, clientHeight } = this.viewportRef.nativeElement;
    const factor = direction > 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
    this.zoomAt({ x: clientWidth / 2, y: clientHeight / 2 }, this.view.scale * factor);
  }

  // Shows the whole diagram, without enlarging it
  fit() {
    const { clientWidth, clientHeight } = this.viewportRef.nativeElement;
    const bounds = getBounds(this.canvas);
    if (!bounds) {
      this.view = { x: 0, y: 0, scale: 1 };
      return;
    }
    const scale = Math.min(
      clientWidth / (bounds.width + FIT_PADDING * 2),
      clientHeight / (bounds.height + FIT_PADDING * 2),
      1,
    );
    this.view.scale = Math.max(scale, MIN_SCALE);
    this.centerAt({ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 });
  }

  private centerAt({ x, y }: Point2D) {
    const { clientWidth, clientHeight } = this.viewportRef.nativeElement;
    const { scale } = this.view;
    this.view = { x: clientWidth / 2 - x * scale, y: clientHeight / 2 - y * scale, scale };
  }

  onWheel(event: WheelEvent) {
    event.preventDefault();
    // Firefox counts lines instead of pixels with a mouse
    const delta = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 20 : event.deltaY;
    const point = this.toViewport({ x: event.clientX, y: event.clientY });
    this.zoomAt(point, this.view.scale * Math.exp(-delta * 0.0015));
  }

  /* ========= Gestures ========= */

  onBackgroundDown(event: PointerEvent) {
    this.begin(event, { kind: 'pan', view: this.view });
  }

  onNodeDown(event: PointerEvent, node: FlowNode) {
    const { x, y } = this.pointOf(event);
    const offset = { x: x - node.x, y: y - node.y };
    if (this.begin(event, { kind: 'move', node, offset })) {
      this.selection = { type: 'node', id: node.id };
    }
  }

  onArrowDown(event: PointerEvent, { id }: FlowArrow) {
    if (this.begin(event, { kind: 'select', id })) {
      this.selection = { type: 'arrow', id };
    }
  }

  // Without moving it is like a click on the arrow
  onArrowEndDown(event: PointerEvent, arrow: FlowArrow, end: ArrowEnd) {
    if (this.begin(event, { kind: 'reconnect', arrow, end, point: this.pointOf(event) })) {
      this.selection = { type: 'arrow', id: arrow.id };
    }
  }

  onControlDown(event: PointerEvent, node: FlowNode, control: FlowControlId) {
    this.begin(event, { kind: 'resize', node, control });
  }

  onAnchorDown(event: PointerEvent, node: FlowNode, anchor: FlowAnchor) {
    this.begin(event, { kind: 'connect', node, anchor, point: anchor });
  }

  private pointOf(event: PointerEvent): Point2D {
    return this.toDiagram(this.toViewport({ x: event.clientX, y: event.clientY }));
  }

  // Returns false if the pointer can't start it
  private begin(event: PointerEvent, gesture: GestureKind): boolean {
    // What is under the pointer must not start another gesture
    event.stopPropagation();
    if (event.button !== 0) {
      return false;
    }
    const { pointerId } = event;
    const start = { x: event.clientX, y: event.clientY };
    this.pointers.set(pointerId, start);
    // To get the events also outside the viewport
    this.viewportRef.nativeElement.setPointerCapture(pointerId);
    if (!this.gesture) {
      this.moved = false;
      this.gesture = { ...gesture, pointerId, start };
      return true;
    }
    // A second finger, unless the first one is already dragging something
    if (this.pointers.size === 2 && (this.gesture.kind === 'pan' || !this.moved)) {
      const { center, distance } = this.fingers();
      this.moved = true;
      this.gesture = { kind: 'pinch', pointerId, start: center, view: this.view, distance };
    }
    return false;
  }

  private fingers(): { center: Point2D; distance: number } {
    const [a, b] = [...this.pointers.values()];
    return {
      center: this.toViewport({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }),
      distance: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1),
    };
  }

  onPointerMove(event: PointerEvent) {
    const { gesture } = this;
    if (!gesture || !this.pointers.has(event.pointerId)) {
      return;
    }
    const pointer = { x: event.clientX, y: event.clientY };
    this.pointers.set(event.pointerId, pointer);
    if (gesture.kind === 'pinch') {
      const { center, distance } = this.fingers();
      this.view = gesture.view;
      this.zoomAt(gesture.start, (gesture.view.scale * distance) / gesture.distance);
      this.view = {
        ...this.view,
        x: this.view.x + center.x - gesture.start.x,
        y: this.view.y + center.y - gesture.start.y,
      };
      return;
    }
    if (event.pointerId !== gesture.pointerId) {
      return;
    }
    const delta = { x: pointer.x - gesture.start.x, y: pointer.y - gesture.start.y };
    if (!this.moved && Math.hypot(delta.x, delta.y) < DRAG_THRESHOLD) {
      return;
    }
    this.moved = true;
    const point = this.pointOf(event);
    switch (gesture.kind) {
      case 'pan':
        this.view = { ...this.view, x: gesture.view.x + delta.x, y: gesture.view.y + delta.y };
        break;
      case 'move':
        gesture.node.setXY(
          this.snap({ x: point.x - gesture.offset.x, y: point.y - gesture.offset.y }),
        );
        this.updateViews();
        break;
      case 'resize':
        gesture.node.dragControl(gesture.control, this.snap(point));
        this.updateViews();
        break;
      case 'connect':
        gesture.point = point;
        break;
      case 'reconnect':
        gesture.point = point;
        this.updateArrowViews();
        break;
    }
  }

  onPointerUp(event: PointerEvent) {
    const gesture = this.release(event);
    if (!gesture) {
      return;
    }
    if (!this.moved) {
      this.onTap(gesture, event);
      return;
    }
    // Two taps with a drag in between are not a double tap
    this.lastTap.key = '';
    if (gesture.kind === 'move' || gesture.kind === 'resize') {
      this.commit();
    } else if (gesture.kind === 'connect') {
      this.connect(gesture.node, gesture.anchor, this.pointOf(event));
    } else if (gesture.kind === 'reconnect') {
      this.reconnect({ ...gesture, point: this.pointOf(event) });
    }
  }

  // The system took the pointer. What was already moved stays.
  onPointerCancel(event: PointerEvent) {
    const gesture = this.release(event);
    if (this.moved && (gesture?.kind === 'move' || gesture?.kind === 'resize')) {
      this.commit();
    } else if (gesture?.kind === 'reconnect') {
      this.updateArrowViews();
    }
  }

  // The gesture that ends with this pointer, if any
  private release(event: PointerEvent): Gesture | null {
    const { gesture } = this;
    const pressed = this.pointers.delete(event.pointerId);
    if (!pressed || !gesture) {
      return null;
    }
    if (gesture.kind === 'pinch' || event.pointerId === gesture.pointerId) {
      this.gesture = null;
      return gesture;
    }
    return null;
  }

  // The events click and dblclick are not used: with the pointer captured, their target is always
  // the viewport
  private onTap(gesture: Gesture, event: PointerEvent) {
    let key = 'background';
    if (gesture.kind === 'move') {
      key = gesture.node.id;
    } else if (gesture.kind === 'select') {
      key = gesture.id;
    } else if (gesture.kind === 'reconnect') {
      key = gesture.arrow.id;
    } else if (gesture.kind !== 'pan') {
      return;
    }
    const isDouble = this.lastTap.key === key && event.timeStamp - this.lastTap.time < DOUBLE_TAP_MILLIS;
    this.lastTap = { key: isDouble ? '' : key, time: event.timeStamp };
    if (gesture.kind === 'pan') {
      this.selection = null;
      if (isDouble) {
        this.addNode(this.pointOf(event));
      }
    } else if (isDouble) {
      this.editSelection();
    }
  }

  private connect(origin: FlowNode, { side }: FlowAnchor, point: Point2D) {
    const destination = getNodeAt(this.canvas, point);
    if (!destination) {
      return;
    }
    const except = destination === origin ? side : undefined;
    this.enqueue(async () => {
      const arrow = await this.canvas.addArrow({
        originNodeId: origin.id,
        originAnchor: side,
        destinationNodeId: destination.id,
        destinationAnchor: getDropSide(destination, point, except).side,
      });
      this.selection = { type: 'arrow', id: arrow.id };
      this.commit();
    });
  }

  private dropEnds({ arrow, end, point }: Reconnection) {
    return getDropEnds(this.canvas, arrow, end, point, DROP_MARGIN / this.view.scale);
  }

  // Outside the nodes, the arrow goes back to where it was
  private reconnect(reconnection: Reconnection) {
    const ends = this.dropEnds(reconnection);
    if (ends) {
      setArrowEnds(this.canvas, reconnection.arrow, ends);
    }
    this.updateArrowViews();
    this.commit();
  }

  // The arrow that is being drawn
  previewPath(): string | null {
    const { gesture } = this;
    if (gesture?.kind !== 'connect' || !this.moved) {
      return null;
    }
    const target = getNodeAt(this.canvas, gesture.point);
    const end =
      target && target !== gesture.node ? getDropSide(target, gesture.point) : gesture.point;
    return getCurvePath(gesture.anchor, end).d;
  }

  /* ========= Keyboard ========= */

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent) {
    const target = event.target as HTMLElement;
    if (
      event.defaultPrevented ||
      this.dialog.openDialogs.length > 0 ||
      isTextEntry(target) ||
      target.closest('.cdk-overlay-container')
    ) {
      return;
    }
    const key = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey) {
      if (key === 'z' || key === 'y') {
        event.preventDefault();
        if (key === 'y' || event.shiftKey) {
          this.redo();
        } else {
          this.undo();
        }
      }
    } else if (key === 'delete' || key === 'backspace') {
      event.preventDefault();
      this.removeSelection();
    } else if (key === 'escape') {
      if (this.gesture?.kind === 'connect' || this.gesture?.kind === 'reconnect') {
        this.gesture = null;
        this.updateArrowViews();
      } else if (!this.gesture) {
        this.selection = null;
      }
    }
  }
}
