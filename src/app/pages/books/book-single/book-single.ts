import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { DomSanitizer } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { AuthenticatedComponent } from '@components/authenticated.component';
import { DialogFormComponent, FormDataType } from '@components/dialog-form/dialog-form.component';
import { PhotoGallery } from '@components/photo-gallery/photo-gallery';
import { SideMenu } from '@components/side-menu/side-menu';
import { Statusbar } from '@components/statusbar/statusbar';
import { AuthService } from '@services/auth.service';
import { FileService } from '@services/file.srv';
import { type BasicDataType, FirestoreService } from '@services/firestore.service';
import { FullscreenService } from '@services/fullscreen.service';
import { IndicatorService } from '@services/indicator.service';
import { LocationService } from '@services/location.service';
import { ShareSrv } from '@services/share.service';
import { getUrlQueryParams } from '@tools/UrlUtil';
import { Unsubscribe } from 'firebase/firestore';
import { Subscription } from 'rxjs';
import { ImageGalleryType } from 'types/fieldsTypes';
import { MenuOptionType } from 'types/StatusBar';

const MODEL_NAME = "book";
const PAGE_SIZE = 10;

export interface BookDataType extends BasicDataType {
  description: string;
  gallery: ImageGalleryType[];
};

@Component({
  selector: 'app-book-single',
  standalone: true,
  imports: [
    CommonModule,
    MatButtonModule,
    Statusbar,
    PhotoGallery,
    SideMenu,
  ],
  templateUrl: './book-single.html',
  styleUrl: './book-single.scss',
})
export class BookSingle extends AuthenticatedComponent implements OnInit, OnDestroy {
  menuOptions: MenuOptionType[] = [];
  notes: BookDataType[] = [];
  liveSubscription: Unsubscribe | null = null;
  liveMode: boolean = true;
  searchable: string = "";
  collection: BasicDataType | null = null;
  cardActions: string[] = [];
  hasMore: boolean = false;
  private top: number = PAGE_SIZE;
  private addOption: MenuOptionType;
  private authSubscriptionLocal: Subscription;

  constructor(
    private indicatorSrv: IndicatorService,
    public override authSrv: AuthService,
    private http: HttpClient,
    private fileSrv: FileService,
    private firestoreSrv: FirestoreService,
    public override cdr: ChangeDetectorRef,
    public locationSrv: LocationService,
    private dialog: MatDialog,
    public override sanitizer: DomSanitizer,
    public shareSrv: ShareSrv,
    private router: Router,
    public override fullScreenSrv: FullscreenService,
  ) {
    super(sanitizer, fullScreenSrv, authSrv, cdr);

    if (!this.isMobile()) {
      this.cardActions = ['location_on'];
    }

    this.addOption = {
      label: "Agregar capítulo",
      icon: "add",
      visible: false,
      children: [],
      callback: () => {
        this.openDialog({});
      },
    };
    this.menuOptions.push(this.addOption);

    this.menuOptions.push({
      label: "Regresar a biblioteca",
      icon: "arrow_back",
      children: [],
      callback: () => {
        this.router.navigate([`books_gallery/all`], {
          queryParams: {}
        });
      },
    });

    this.authSubscriptionLocal = this.authSrv.authState$.subscribe(() => this.updateMenu());
  }

  override ngOnDestroy(): void {
    super.ngOnDestroy();
    this.authSubscriptionLocal.unsubscribe();
    this.liveSubscription?.();
  }

  // The backend refuses the chapters of anybody else
  isOwner(): boolean {
    if (!this.user || !this.collection) {
      return false;
    }
    const { owners, author } = this.collection;
    return (owners ?? [author]).includes(this.user.uid);
  }

  private updateMenu() {
    this.addOption.visible = this.isOwner();
    this.cdr.markForCheck();
  }

  getTitle(): string {
    if (!this.collection) {
      return "Book";
    } else {
      return this.collection.title;
    }
  }

  ngOnInit(): void {
    this.loadCollection();
    this.setRefreshMethod(true);
  }

  async loadCollection() {
    const params = getUrlQueryParams();
    const col = params.get("col");
    const id = params.get("id");
    if (col && id) {
      const temp = await this.firestoreSrv.readById(col, id);
      if (temp) {
        this.collection = temp as BasicDataType;
      } else {
        this.collection = null;
      }
      this.updateMenu();
      this.cdr.detectChanges();
    }
  }

  getCollectionName() {
    const params = getUrlQueryParams();
    const id = params.get("id");
    if (!id) {
      throw new Error("Missed parent");
    }
    return `book_collection/${id}/${MODEL_NAME}`;
  }

  async openDialog(payload: any) {
    if (!this.isOwner()) {
      return;
    }
    let model: any = null;
    if (payload) {
      model = payload.model;
    }
    const formConfig: FormDataType = {
      title: model ? "Actualizar" : "Crear",
      autoAuthor: true,
      modelName: this.getCollectionName(),
      searchFields: [],
      fields: [
        { label: "Descripción", type: "contenteditable", key: "description" },
        {
          label: "", type: "image-gallery", key: "gallery", required: false, gallery: {
            thumbnailMaxSizePixels: 100,
            template: "book/${user.uid}/${date.year}-${date.month}-${date.day}/${random}.jpg",
          }
        },
      ],
      model: {}
    };
    if (model) {
      formConfig.model = model;
    }
    const dialogRef = this.dialog.open(DialogFormComponent, {
      width: '1200px',
      panelClass: 'custom-emoji-picker',
      autoFocus: !this.isMobile(),
      data: formConfig,
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        if (!model) {
          // Creation
          if (!this.liveMode) {
            this.pageNotes(true);
          }
        } else {
          // Update
          // mix objects
          Object.assign(model, result);
          this.cdr.detectChanges();
        }
      }
    });
  }

  async deleteNote({ model }: { model: any }) {
    await this.firestoreSrv.delete(this.getCollectionName(), model.id);
    // If all is ok, just remove from the list
    const index = this.notes.indexOf(model);
    if (index >= 0) {
      this.notes.splice(index, 1);
      this.cdr.detectChanges();
    }
  }

  async pageNotes(startover: boolean = false) {
    if (startover && this.notes.length > 0) {
      this.notes.splice(0, this.notes.length);
    }
    const searchable: string | undefined = this.searchable == "" ? undefined : this.searchable;
    const page = (await this.firestoreSrv.paging({
      collectionName: this.getCollectionName(),
      searchText: searchable,
    }));
    this.notes.push(...(page as BookDataType[]));
    this.cdr.detectChanges();
  }

  seeMore() {
    this.top += PAGE_SIZE;
    this.setRefreshMethod(true);
  }

  setRefreshMethod(live: boolean) {
    this.liveMode = live;
    if (this.liveSubscription != null) {
      this.liveSubscription();
    }
    if (live) {
      // One more than what is shown, to know if there are more
      this.liveSubscription = this.firestoreSrv.livePaging(this.getCollectionName(), (page: any) => {
        this.hasMore = page.length > this.top;
        this.notes.splice(0, this.notes.length);
        this.notes.push(...(page as BookDataType[]).slice(0, this.top));
        this.cdr.detectChanges();
      }, "created", "desc", this.top + 1);
    } else {
      this.pageNotes(true);
    }
  }
}
