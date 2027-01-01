import { ChangeDetectorRef, Component, OnDestroy } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { AuthenticatedComponent } from '@components/authenticated.component';
import { CardDoc, CardDocDataType } from '@components/card-doc/card-doc';
import { DialogFormComponent } from '@components/dialog-form/dialog-form.component';
import { SearchInputComponent } from '@components/search-input/search-input';
import { SideMenu } from '@components/side-menu/side-menu';
import { Statusbar } from '@components/statusbar/statusbar';
import { AuthService } from '@services/auth.service';
import { FirestoreService } from '@services/firestore.service';
import { FullscreenService } from '@services/fullscreen.service';
import { IndicatorService } from '@services/indicator.service';
import { UINotificationSrv } from '@services/uinotifications.service';
import type { FlowDataType } from '@tools/FlowTools';
import { Subscription, firstValueFrom } from 'rxjs';
import { MenuOptionType } from 'types/StatusBar';
import { FLOW_COLLECTION, getFlowForm } from '../flow-form';

const PAGE_SIZE = 20;

// The flows of the user
@Component({
  selector: 'app-flow-collection',
  standalone: true,
  imports: [MatButtonModule, MatIcon, Statusbar, SearchInputComponent, CardDoc, SideMenu],
  templateUrl: './flow-collection.html',
  styleUrl: './flow-collection.scss',
})
export class FlowCollection extends AuthenticatedComponent implements OnDestroy {
  menuOptions: MenuOptionType[] = [];
  flows: FlowDataType[] = [];
  searchable: string = '';
  // null while the first page is loading
  hasMore: boolean | null = null;
  failed: boolean = false;
  cardConfig: CardDocDataType = {
    shareLink: false,
    shareQR: false,
    showAuthorImg: true,
    hasImage: false,
  };
  private authSubscriptionLocal: Subscription;
  // To ignore the answer of a search when there is a newer one
  private lastRequest = 0;

  constructor(
    private indicatorSrv: IndicatorService,
    public override authSrv: AuthService,
    private firestoreSrv: FirestoreService,
    public override cdr: ChangeDetectorRef,
    private dialog: MatDialog,
    public override sanitizer: DomSanitizer,
    private notifSrv: UINotificationSrv,
    private router: Router,
    public override fullScreenSrv: FullscreenService,
  ) {
    super(sanitizer, fullScreenSrv, authSrv, cdr);

    this.menuOptions.push({
      label: 'Agregar flujo',
      icon: 'add',
      children: [],
      callback: () => this.openDialog(),
    });

    this.authSubscriptionLocal = this.authSrv.authState$.subscribe(() => this.loadFlows(true));
  }

  override ngOnDestroy(): void {
    super.ngOnDestroy();
    this.authSubscriptionLocal.unsubscribe();
  }

  async signIn() {
    await this.authSrv.loginAndWait();
  }

  async openDialog(flow?: FlowDataType) {
    // The backend would also create it without a session, but then nobody could open it
    if (!(await this.authSrv.loginAndWait())) {
      return;
    }
    const dialogRef = this.dialog.open(DialogFormComponent, {
      width: '800px',
      panelClass: 'custom-emoji-picker',
      autoFocus: !this.isMobile(),
      data: getFlowForm(flow),
    });
    const result = await firstValueFrom(dialogRef.afterClosed());
    if (!result) {
      return;
    }
    if (flow) {
      this.loadFlows(true);
    } else {
      this.openDocument(result);
    }
  }

  async deleteFlow({ model }: { model: FlowDataType }) {
    try {
      await this.firestoreSrv.delete(FLOW_COLLECTION, model.id);
    } catch (err: any) {
      console.error(err);
      this.notifSrv.show(`No se pudo eliminar: ${err.message}`);
      return;
    }
    this.flows = this.flows.filter((flow) => flow !== model);
    this.cdr.markForCheck();
  }

  async loadFlows(startover: boolean) {
    const request = ++this.lastRequest;
    if (startover) {
      this.flows = [];
      this.hasMore = null;
    }
    this.failed = false;
    this.cdr.markForCheck();
    // Without an author, the rules of Firestore refuse the search
    const author = this.user?.uid;
    if (!author) {
      return;
    }
    const indicator = this.indicatorSrv.start();
    try {
      const page = await this.firestoreSrv.paging({
        collectionName: FLOW_COLLECTION,
        searchText: this.searchable || undefined,
        author,
        orderColumn: 'updated',
        orderDirection: 'desc',
        top: PAGE_SIZE,
        lastDoc: this.flows[this.flows.length - 1],
      });
      if (request === this.lastRequest) {
        this.flows = [...this.flows, ...page];
        this.hasMore = page.length === PAGE_SIZE;
      }
    } catch (err) {
      // It also says how to create an index that is missing
      console.error(err);
      if (request === this.lastRequest) {
        this.failed = true;
      }
    } finally {
      indicator.done();
      this.cdr.markForCheck();
    }
  }

  search(text: string) {
    this.searchable = text;
    this.loadFlows(true);
  }

  openDocument({ id }: { id: string }) {
    this.router.navigate(['flows/this'], { queryParams: { col: FLOW_COLLECTION, id } });
  }
}
