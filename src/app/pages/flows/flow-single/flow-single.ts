import { ChangeDetectorRef, Component, HostListener, OnDestroy, ViewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthenticatedComponent } from '@components/authenticated.component';
import { DialogFormComponent } from '@components/dialog-form/dialog-form.component';
import { FlowEditor } from '@components/flow-editor/flow-editor';
import { SideMenu } from '@components/side-menu/side-menu';
import { Statusbar } from '@components/statusbar/statusbar';
import { AuthService } from '@services/auth.service';
import { ConfirmDialogService } from '@services/confirm-dialog.service';
import { FirestoreService } from '@services/firestore.service';
import { FullscreenService } from '@services/fullscreen.service';
import { FunctionCatalogService } from '@services/function-catalog.service';
import { IndicatorService } from '@services/indicator.service';
import { UINotificationSrv } from '@services/uinotifications.service';
import { FlowDataType, getDesign, loadDesign } from '@tools/FlowTools';
import { FlowCanvasExecution, sortify } from 'ejfdelgado-common-ts';
import { Subscription, firstValueFrom } from 'rxjs';
import { MenuOptionType } from 'types/StatusBar';
import type { UnsavedChangesPage } from 'src/app/guards/unsaved-changes.guard';
import { FLOW_COLLECTION, FLOW_SAVE_CONFIG, getFlowForm } from '../flow-form';

type PageState =
  | 'loading'
  | 'signedOut'
  // Firestore doesn't say if it doesn't exist or belongs to another person
  | 'notFound'
  // Its design can't be loaded
  | 'broken'
  | 'failed'
  | 'ready';

// Edits a flow of the user
@Component({
  selector: 'app-flow-single',
  standalone: true,
  imports: [MatButtonModule, MatIcon, Statusbar, SideMenu, FlowEditor],
  templateUrl: './flow-single.html',
  styleUrl: './flow-single.scss',
})
export class FlowSingle extends AuthenticatedComponent implements OnDestroy, UnsavedChangesPage {
  @ViewChild(FlowEditor) editor?: FlowEditor;

  state: PageState = 'loading';
  menuOptions: MenuOptionType[] = [];
  flow: FlowDataType | null = null;
  canvas: FlowCanvasExecution | null = null;
  dirty: boolean = false;
  saving: boolean = false;

  // The options that need the diagram
  private designOptions: MenuOptionType[];
  // The options that need the document
  private flowOptions: MenuOptionType[];
  // To know if there are changes
  private savedDesign: string = '';
  private lastRequest = 0;
  private subscriptions = new Subscription();
  private previousCatalog: FlowCanvasExecution;

  constructor(
    private indicatorSrv: IndicatorService,
    public override authSrv: AuthService,
    private firestoreSrv: FirestoreService,
    public override cdr: ChangeDetectorRef,
    private dialog: MatDialog,
    private confirmSrv: ConfirmDialogService,
    private notifSrv: UINotificationSrv,
    private catalogSrv: FunctionCatalogService,
    public override sanitizer: DomSanitizer,
    private router: Router,
    private route: ActivatedRoute,
    public override fullScreenSrv: FullscreenService,
  ) {
    super(sanitizer, fullScreenSrv, authSrv, cdr);
    this.previousCatalog = catalogSrv.canvas;

    const save = { label: 'Guardar', icon: 'save', callback: () => this.save() };
    const addNode = { label: 'Agregar nodo', icon: 'add', callback: () => this.editor?.addNode() };
    const initialData = {
      label: 'Datos iniciales',
      icon: 'data_object',
      callback: () => this.editor?.editInitialData(),
    };
    const check = {
      label: 'Revisar',
      icon: 'fact_check',
      callback: () => this.editor?.toggleProblems(true),
    };
    const editData = { label: 'Editar datos', icon: 'edit', callback: () => this.editData() };
    const remove = { label: 'Eliminar', icon: 'delete_forever', callback: () => this.remove() };
    const back = { label: 'Regresar a flujos', icon: 'arrow_back', callback: () => this.goBack() };
    this.designOptions = [save, addNode, initialData, check];
    this.flowOptions = [editData, remove];
    this.menuOptions.push({
      label: 'OPCIONES',
      children: [...this.designOptions, ...this.flowOptions, back],
    });
    this.setState('loading');

    // The page is reused if only the id changes
    this.subscriptions.add(
      this.route.queryParamMap.subscribe((params) => this.onIdChange(params.get('id'))),
    );
    this.subscriptions.add(
      this.authSrv.authState$.subscribe((user) => {
        if (user && this.flow && user.uid !== this.flow.author) {
          this.goBack();
        }
      }),
    );
  }

  override ngOnDestroy(): void {
    super.ngOnDestroy();
    this.subscriptions.unsubscribe();
    this.lastRequest++;
    this.catalogSrv.canvas = this.previousCatalog;
  }

  private setState(state: PageState) {
    this.state = state;
    this.designOptions.forEach((option) => (option.visible = state === 'ready'));
    this.flowOptions.forEach((option) => (option.visible = state === 'ready' || state === 'broken'));
    this.cdr.markForCheck();
  }

  getTitle(): string {
    return `${this.dirty ? '• ' : ''}${this.flow?.title ?? 'Flujo'}`;
  }

  private async onIdChange(id: string | null) {
    // The guard of the route doesn't run when the page is reused
    if ((!id || id !== this.flow?.id) && (await this.canLeave())) {
      this.load(id);
    }
  }

  reload() {
    this.load(this.route.snapshot.queryParamMap.get('id'));
  }

  private async load(id: string | null) {
    const request = ++this.lastRequest;
    // False when another load started, or the page was left, in the meantime
    const isCurrent = () => request === this.lastRequest;
    this.flow = null;
    this.canvas = null;
    this.dirty = false;
    this.setState('loading');
    // A saved session takes a moment to be ready
    const hasSession =
      !!this.authSrv.token() ||
      (await this.authSrv.waitForToken()) ||
      (isCurrent() && (await this.authSrv.loginAndWait()));
    if (!isCurrent()) {
      return;
    }
    if (!hasSession) {
      this.setState('signedOut');
      return;
    }
    const indicator = this.indicatorSrv.start();
    try {
      const flow = id ? await this.read(id) : null;
      if (!isCurrent()) {
        return;
      }
      if (!flow) {
        this.setState('notFound');
        return;
      }
      this.flow = flow;
      const canvas = new FlowCanvasExecution(flow.id);
      try {
        await loadDesign(canvas, flow.id, flow.flow);
      } catch (err) {
        console.error(err);
        if (isCurrent()) {
          // Without a canvas it can't be saved: an empty one would erase the flow
          this.setState('broken');
        }
        return;
      }
      if (isCurrent()) {
        this.canvas = canvas;
        // The function dialogs offer the functions of this flow
        this.catalogSrv.canvas = canvas;
        this.savedDesign = sortify(getDesign(canvas));
        this.setState('ready');
      }
    } catch (err) {
      console.error(err);
      if (isCurrent()) {
        this.setState('failed');
      }
    } finally {
      indicator.done();
    }
  }

  // null if it doesn't exist or belongs to another person: Firestore refuses both the same way
  private async read(id: string): Promise<FlowDataType | null> {
    try {
      return (await this.firestoreSrv.readById(FLOW_COLLECTION, id)) as FlowDataType | null;
    } catch (err: any) {
      if (err?.code === 'permission-denied') {
        return null;
      }
      throw err;
    }
  }

  /* ========= Save ========= */

  onChanged() {
    this.dirty = !!this.canvas && sortify(getDesign(this.canvas)) !== this.savedDesign;
  }

  async save() {
    const { flow, canvas } = this;
    if (!flow || !canvas || this.saving) {
      return;
    }
    this.saving = true;
    try {
      if (!(await this.authSrv.loginAndWait()) || this.authSrv.user()?.uid !== flow.author) {
        return;
      }
      const data: Partial<FlowDataType> = { id: flow.id };
      const stored = await this.withIndicator(this.read(flow.id));
      if (!stored) {
        // The backend would create it again without these fields
        Object.assign(data, { title: flow.title, description: flow.description });
      }
      if (!(await this.confirmOverwrite(flow, stored))) {
        return;
      }
      const design = getDesign(canvas);
      data.flow = JSON.stringify(design);
      await this.withIndicator(
        this.firestoreSrv.createUpdate(FLOW_COLLECTION, data, FLOW_SAVE_CONFIG),
      );
      flow.flow = data.flow;
      this.savedDesign = sortify(design);
      this.onChanged();
      this.notifSrv.show('Guardado');
    } catch (err: any) {
      console.error(err);
      this.notifSrv.show(`No se guardó: ${err.message}`);
    } finally {
      this.saving = false;
      this.cdr.markForCheck();
    }
  }

  // The indicator covers the dialogs, so it can't be shown while asking something
  private async withIndicator<T>(work: Promise<T>): Promise<T> {
    const indicator = this.indicatorSrv.start();
    try {
      return await work;
    } finally {
      indicator.done();
    }
  }

  // Asks if what is stored is not what was loaded here
  private async confirmOverwrite(flow: FlowDataType, stored: FlowDataType | null) {
    if (!stored) {
      return this.confirmSrv.confirm({
        title: 'El flujo ya no existe',
        message: 'Lo eliminaron en otra pestaña o dispositivo. ¿Quieres crearlo de nuevo?',
        acceptText: 'Crear',
      });
    }
    if ((stored.flow ?? '') !== (flow.flow ?? '')) {
      return this.confirmSrv.confirm({
        title: 'El flujo cambió',
        message:
          'Lo guardaron en otra pestaña o dispositivo después de abrirlo aquí. ¿Quieres reemplazar esos cambios por los tuyos?',
        acceptText: 'Reemplazar',
      });
    }
    return true;
  }

  // Also with the focus on a field, so the browser doesn't offer to save the page
  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (this.dialog.openDialogs.length === 0) {
        this.save();
      }
    }
  }

  /* ========= Data of the card ========= */

  async editData() {
    const { flow } = this;
    if (!flow || !(await this.authSrv.loginAndWait())) {
      return;
    }
    const dialogRef = this.dialog.open(DialogFormComponent, {
      width: '800px',
      panelClass: 'custom-emoji-picker',
      autoFocus: !this.isMobile(),
      data: getFlowForm(flow),
    });
    const result = await firstValueFrom(dialogRef.afterClosed());
    if (result) {
      // Only has the fields that changed
      flow.title = result.title ?? flow.title;
      flow.description = result.description ?? flow.description;
      this.cdr.markForCheck();
    }
  }

  async remove() {
    const { flow } = this;
    if (!flow) {
      return;
    }
    const confirmed = await this.confirmSrv.confirm({
      title: '¿Eliminar el flujo?',
      message: 'Al borrar no se podrá deshacer',
      acceptText: 'Eliminar',
    });
    if (!confirmed || !(await this.authSrv.loginAndWait())) {
      return;
    }
    try {
      await this.firestoreSrv.delete(FLOW_COLLECTION, flow.id);
    } catch (err: any) {
      console.error(err);
      this.notifSrv.show(`No se pudo eliminar: ${err.message}`);
      return;
    }
    // Nothing left to save
    this.dirty = false;
    this.goBack();
  }

  /* ========= Leave ========= */

  goBack() {
    this.router.navigate(['flows/all']);
  }

  canLeave(): boolean | Promise<boolean> {
    return (
      !this.dirty ||
      this.confirmSrv.confirm({
        title: 'Hay cambios sin guardar',
        message: '¿Quieres salir y perderlos?',
        acceptText: 'Salir',
      })
    );
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent) {
    if (this.dirty) {
      event.preventDefault();
    }
  }
}
