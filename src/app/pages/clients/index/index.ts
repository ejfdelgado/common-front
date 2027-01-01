import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { DomSanitizer } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { AuthenticatedComponent } from '@components/authenticated.component';
import { CardDoc, CardDocDataType } from '@components/card-doc/card-doc';
import { DialogFormComponent, FormDataType } from '@components/dialog-form/dialog-form.component';
import { SideMenu } from '@components/side-menu/side-menu';
import { Statusbar } from '@components/statusbar/statusbar';
import { AuthService } from '@services/auth.service';
import { FirestoreService, PageDataType } from '@services/firestore.service';
import { FullscreenService } from '@services/fullscreen.service';
import { IndicatorService } from '@services/indicator.service';
import { LocationService } from '@services/location.service';
import { ShareSrv } from '@services/share.service';
import { UINotificationSrv } from '@services/uinotifications.service';
import { Unsubscribe } from 'firebase/firestore';
import { Subscription } from 'rxjs';
import { AssistantDataType } from 'types/ragTypes';
import { MenuOptionType } from 'types/StatusBar';

const MODEL_NAME = 'client';

// pro-client [] owners, DESC updated, DESC __name__

@Component({
  selector: 'app-client-index',
  standalone: true,
  imports: [CommonModule, MatButtonModule, Statusbar, CardDoc, SideMenu],
  templateUrl: './index.html',
  styleUrl: './index.scss',
})
export class ClientIndexComponent extends AuthenticatedComponent implements OnInit, OnDestroy {
  menuOptions: MenuOptionType[] = [];
  notes: AssistantDataType[] = [];
  liveSubscription: Unsubscribe | null = null;
  searchable: string = '';
  authSubscriptionLocal: Subscription | null = null;
  cardConfig: CardDocDataType = {
    shareLink: true,
    shareQR: true,
    hasImage: true,
    showAuthorImg: true,
  };

  constructor(
    private indicatorSrv: IndicatorService,
    public override authSrv: AuthService,
    private firestoreSrv: FirestoreService,
    private notifSrv: UINotificationSrv,
    public override cdr: ChangeDetectorRef,
    public locationSrv: LocationService,
    private dialog: MatDialog,
    public override sanitizer: DomSanitizer,
    public shareSrv: ShareSrv,
    private router: Router,
    public override fullScreenSrv: FullscreenService,
  ) {
    super(sanitizer, fullScreenSrv, authSrv, cdr);

    this.menuOptions.push({
      label: 'Add client',
      icon: 'add',
      children: [],
      callback: this.openDialog.bind(this),
    });

    this.menuOptions.push({
      label: 'Go back',
      icon: 'arrow_back',
      children: [],
      callback: () => {
        this.router.navigate([`alterego/land`], {
          queryParams: {},
        });
      },
    });

    this.authSubscriptionLocal = this.authSrv.authState$.subscribe((user) => {
      if (!user) {
        this.notes = [];
        try {
          this.cdr.detectChanges();
        } catch (err) {}
      } else {
        this.pageNotes(true);
      }
    });
  }

  override ngOnDestroy(): void {
    super.ngOnDestroy();
    this.authSubscriptionLocal?.unsubscribe();
  }

  ngOnInit(): void {}

  async openDialog(payload: any) {
    let model: any = null;
    if (payload) {
      model = payload.model;
    }
    const formConfig: FormDataType = {
      title: model ? 'Update' : 'Create',
      autoAuthor: true,
      modelName: MODEL_NAME,
      searchFields: ['title', 'description'],
      fields: [
        { label: 'Name', type: 'text', key: 'title', required: true },
        {
          label: 'Imagen',
          type: 'image',
          key: 'image',
          image: {
            thumbnailMaxSizePixels: 200,
            squareMaxSizePixels: 800, //For social
            template: 'alterego/${user.uid}/${date.year}-${date.month}-${date.day}/${random}.jpg',
          },
        },
        { label: 'Email', type: 'text', key: 'email', required: true },
        { label: 'Person Name', type: 'text', key: 'person', required: true },
        { label: 'Company Name', type: 'text', key: 'company', required: true },
        {
          label: 'Description',
          type: 'contenteditable',
          key: 'description',
          contenteditable: { minHeight: '10em', maxHeight: '20em' },
        },
      ],
      model: {
        title: '',
        description: '',
      },
    };
    if (model) {
      formConfig.model = model;
    }
    const dialogRef = this.dialog.open(DialogFormComponent, {
      width: '800px',
      panelClass: 'custom-emoji-picker',
      autoFocus: !this.isMobile(),
      data: formConfig,
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result) {
        this.pageNotes(true);
      }
    });
  }

  async deleteNote({ model }: { model: any }) {
    await this.firestoreSrv.delete(MODEL_NAME, model.id);
    const index = this.notes.indexOf(model);
    if (index >= 0) {
      this.notes.splice(index, 1);
      this.cdr.detectChanges();
    }
  }

  async pageNotes(startover: boolean = false) {
    const indicator = this.indicatorSrv.start();
    try {
      if (startover && this.notes.length > 0) {
        this.notes.splice(0, this.notes.length);
      }
      const searchable: string | undefined = this.searchable == '' ? undefined : this.searchable;
      const pagingOptions: PageDataType = {
        collectionName: MODEL_NAME,
        searchText: searchable,
        orderColumn: 'updated',
        orderDirection: 'desc',
        owner: this.user?.uid,
        top: 20,
      };
      if (!startover) {
        if (this.notes.length > 0) {
          pagingOptions.lastDoc = this.notes[this.notes.length - 1];
        }
      }
      const page = await this.firestoreSrv.paging(pagingOptions);
      this.notes.push(...(page as AssistantDataType[]));
      this.cdr.detectChanges();
    } catch (err) {
      console.error(err);
      this.notifSrv.show('The clients could not be loaded');
    } finally {
      indicator.done();
    }
  }

  async search(text: string) {
    this.searchable = text;
    this.pageNotes(true);
  }

  async localShare({ model, type }: { model: any; type: 'link' | 'qr' }) {
    const { id, title, description, updated, emoji } = model;
    this.shareSrv.share(
      {
        collection: MODEL_NAME,
        path: '/clients/main',
        id,
        title,
        description,
        updated,
        emoji,
      },
      type,
    );
  }

  async openDocument(model: any) {
    this.router.navigate([`clients/main`], {
      queryParams: { col: MODEL_NAME, id: model.id },
    });
  }
}
