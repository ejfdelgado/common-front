import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  signal,
  effect,
  untracked,
  computed,
  ViewChild,
  Inject,
} from '@angular/core';
import { IndicatorService } from '@services/indicator.service';
import { CameraCaptureComponent } from '@components/camera-capture/camera-capture';
import { CommonModule } from '@angular/common';
import { Subject } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { environment } from 'environments/environment';
import { FileService, StorageType } from '@services/file.srv';
import { FirestoreService } from '@services/firestore.service';
import { LocationService } from '@services/location.service';
import { AuthService } from '@services/auth.service';
import { FormSimpleWithout } from '@components/form-simple/form-simple-without';
import { FlatJsonDataType } from '@components/form-simple/form-simple';
import {
  AllFieldsDataType,
  CustomDate,
  CustomDateTime,
  CustomLocation,
  FilePickedDataType,
  ImageGalleryType,
} from 'types/fieldsTypes';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import {
  CompositeConditionDataType,
  ConditionType,
  DynamicVariableRef,
  LeafConditionDataType,
  MyTemplate,
} from 'ejfdelgado-common-ts';
import { JsonEditorComponent } from '@components/json-editor/json-editor.component';
import { FormsModule } from '@angular/forms';
import { ConfigService } from '@services/config.service';
import { MoneyDisplayComponent, MoneyPipe, MoneyService } from '@ejflab/common-angular';
import { LeaderBoardService } from '@services/leaderboard.service';
import { Leaderboard } from '@components/leaderboard/leaderboard';
import { AvatarService } from 'src/app/services/avatar.service';
import { Point3D } from 'src/types/BodyTypes';
import { SnapshotType } from 'src/types/ActionGameTypes';
import { PhotoGallery } from 'src/app/components/photo-gallery/photo-gallery';
import { LocationFieldComponent } from '@components/fields/location-field/location-field';
import { DateFieldComponent } from '@components/fields/date-field/date-field';
import { DateTimeFieldComponent } from '@components/fields/date-time-field/date-time-field';
import { describeCustomDateTime } from '@components/fields/date-time-field/custom-date-time.utils';

// Helpers to write the sample composite condition: a path inside model.raw, a constant and a leaf
const variable = (path: string): DynamicVariableRef => ({ type: 'VAR', variable: path, constant: null });
const constant = (value: any): DynamicVariableRef => ({ type: 'CONS', variable: '', constant: value });
const leaf = (a: DynamicVariableRef, type: ConditionType, b: DynamicVariableRef): LeafConditionDataType => ({
  kind: 'LEAF',
  negated: false,
  a,
  type,
  b,
});

// Sample value of the "Raw composite condition" field, true with model.raw:
// person.age >= 18
//   AND (person.colors CONTAINS "red" OR person.passion.experience > 20)
//   AND NOT (person.profession == "Doctor" OR person.age < 18)
const SAMPLE_COMPOSITE_CONDITION: CompositeConditionDataType = {
  kind: 'GROUP',
  negated: false,
  list: [
    leaf(variable('person.age'), '>=', constant(18)),
    {
      kind: 'GROUP',
      operator: 'AND',
      negated: false,
      list: [
        leaf(variable('person.colors'), 'CONTAINS', constant('red')),
        { ...leaf(variable('person.passion.experience'), '>', constant(20)), operator: 'OR' },
      ],
    },
    {
      kind: 'GROUP',
      operator: 'AND',
      negated: true,
      list: [
        leaf(variable('person.profession'), '==', constant('Doctor')),
        { ...leaf(variable('person.age'), '<', constant(18)), operator: 'OR' },
      ],
    },
  ],
};

@Component({
  selector: 'app-index',
  standalone: true,
  imports: [
    CommonModule,
    CameraCaptureComponent,
    FormSimpleWithout,
    FormsModule,
    MoneyPipe,
    MoneyDisplayComponent,
    Leaderboard,
    PhotoGallery,
    LocationFieldComponent,
    DateFieldComponent,
    DateTimeFieldComponent,
  ],
  templateUrl: './index.html',
  styleUrl: './index.scss',
})
export class Index implements AfterViewInit {
  @ViewChild('camera_capture_bucket') cameraBucket!: CameraCaptureComponent;
  @ViewChild('camera_capture_harddrive') cameraHarddrive!: CameraCaptureComponent;
  @ViewChild(Leaderboard) leaderboard?: Leaderboard;

  openCamera$ = new Subject<void>();
  html: SafeHtml = '';
  state = signal(0);
  twice = computed(() => {
    return this.state() * 2;
  });

  config = {
    name: 'demo',
    enabled: true,
    settings: {
      retries: 3,
    },
    list: [{ name: 'Edgar' }],
  };

  // Leaderboard test sections
  lbWriteRoomId = 'example_room';
  lbPoints = 10;
  lbDisplayName = 'Tester';
  lbWriteStatus = '';
  lbReadRoomId = 'example_room';
  // Room shown by <app-leaderboard>; set on "Read" so typing doesn't fetch on every keystroke.
  lbActiveRoomId = '';

  firestoreTemporal: any = { count: 0 };
  pageList: any[] = [];
  bbox: Point3D | null = null;
  snapshotUrls: Array<string | null> = [];
  gallery: ImageGalleryType[] = [];
  fields: AllFieldsDataType[] = [
    { label: 'Título', type: 'text', key: 'title', required: true },
    { label: 'Numero', type: 'number', key: 'age', required: true },
    {
      label: 'Color',
      type: 'select',
      key: 'color',
      required: true,
      select: {
        options: [
          { txt: 'Rojo', val: 'red' },
          { txt: 'Amarillo', val: 'yellow' },
        ],
      },
    },
    { label: 'Raw', type: 'json_raw', key: 'raw', required: false },
    {
      label: 'Raw path',
      type: 'json_path',
      key: 'rawPath',
      required: false,
      jsonPath: { jsonKey: 'raw' },
    },
    {
      label: 'Raw variable',
      type: 'dynamic_variable',
      key: 'rawVariable',
      required: false,
      dynamicVariable: { jsonKey: 'raw' },
    },
    {
      label: 'Raw condition',
      type: 'condition',
      key: 'rawCondition',
      required: false,
      condition: { jsonKey: 'raw' },
    },
    {
      label: 'Este es mi composite',
      type: 'composite_condition',
      key: 'rawCompositeCondition',
      required: false,
      compositeCondition: { jsonKey: 'raw' },
    },
    { label: 'Camera', type: 'camera-picker', key: 'camera', required: false },
    { label: 'Mic', type: 'mic-picker', key: 'mic', required: false },
    // CustomLocation edited inside a form: read-only text + pencil that opens the map dialog
    { label: 'Location', type: 'location', key: 'location', required: false },
    // CustomDate edited inside a form: year / month / day selects + calendar, limited to 2026
    {
      label: 'Event date',
      type: 'date',
      key: 'eventDate',
      required: false,
      date: {
        minDate: { yearMonthDay: '2026-01-15' },
        maxDate: { yearMonthDay: '2026-12-31' },
      },
    },
    // CustomDateTime inside a form, no limits; the stored zone is used (runtime zone when missing)
    { label: 'Meeting', type: 'datetime', key: 'meeting', required: false },
    {
      label: '3d Model',
      type: 'file',
      key: 'document',
      required: false,
      file: {
        template:
          'prueba/${user.uid}/${date.year}-${date.month}-${date.day}/${random}.${extension}',
        mimeTypes: ['.glb'],
        maxSizeMB: 60,
        postProcess: (data) => this.postProcessFile(data),
      },
    },
    /*
    { label: "Descripción", type: "md", key: "document", md: { maxHeight: "30em", minHeight: "3em" } },
    { label: "Descripción", type: "contenteditable", key: "description" },
    {
      label: "", type: "image-gallery", key: "gallery", required: true, gallery: {
        template: "voyage_note/${user.uid}/${date.year}-${date.month}-${date.day}/${random}.jpg",
      }
    },
    { label: "Título", type: "text", key: "title", required: true },
    {
      label: "Imagen", type: "image", key: "image", image: {
        template: "voyage_note/${user.uid}/${date.year}-${date.month}-${date.day}/${random}.jpg",
      }
    },
    { label: "Descripción", type: "contenteditable", key: "description" },
    { label: "Habilitado", type: "toggle", key: "enabled" },
    { label: "Calificación", type: "rating", key: "rate" },
    { label: "Teléfono", type: "phone", key: "phone", required: false },
    { label: "Categorías", type: "chip", key: "cathegory", required: false, chip: { stringOptions: ["Manzana", "Pera"] } },
    */
  ];
  model: FlatJsonDataType = {
    gallery: [],
    raw: {
      person: {
        name: 'Edgar',
        age: 41,
        profession: 'Engineer',
        men: true,
        passion: {
          name: 'tec',
          experience: 10,
        },
        colors: ['red', 'green'],
      },
    },
    rawCompositeCondition: SAMPLE_COMPOSITE_CONDITION,
    camera: null,
    document: null,
    location: {
      formattedAddress: 'Plaza de Bolívar, Bogotá, Colombia',
      complement: 'Frente a la Catedral',
      lat: 4.598056,
      lng: -74.075833,
    } as CustomLocation,
    eventDate: { yearMonthDay: '2026-02-28' } as CustomDate,
    // No timeZone: the field falls back to getCurentIANAZone()
    meeting: { epoch: Date.parse('2026-12-24T19:30:00Z') } as CustomDateTime,
  };

  // CustomDate edited standalone with [(ngModel)] and its own range (both ends included)
  birthDate: CustomDate | null = { yearMonthDay: '1984-02-29' };
  birthMinDate: CustomDate = { yearMonthDay: '1920-01-01' };
  birthMaxDate: CustomDate = { yearMonthDay: '2026-12-23' };

  // CustomDateTime standalone with [(ngModel)]. Value, min and max use three different
  // zones on purpose: the field compares them by epoch and shows them in the selected zone.
  flightDeparture: CustomDateTime | null = {
    epoch: Date.parse('2026-12-23T15:30:00+01:00'),
    timeZone: 'Europe/Madrid',
  };
  // 1 Dec 2026, 8:00 AM in Bogotá
  flightMinDate: CustomDateTime = {
    epoch: Date.parse('2026-12-01T08:00:00-05:00'),
    timeZone: 'America/Bogota',
  };
  // 31 Jan 2027, 11:59:59 PM in Tokyo
  flightMaxDate: CustomDateTime = {
    epoch: Date.parse('2027-01-31T23:59:59+09:00'),
    timeZone: 'Asia/Tokyo',
  };

  describeDateTime(value: CustomDateTime | null): string {
    return value ? describeCustomDateTime(value) : '';
  }

  // CustomLocation edited standalone with [(ngModel)]; null shows the empty state
  standaloneLocation: CustomLocation | null = null;

  constructor(
    private indicatorSrv: IndicatorService,
    public authSrv: AuthService,
    private http: HttpClient,
    private fileSrv: FileService,
    private firestoreSrv: FirestoreService,
    public cdr: ChangeDetectorRef,
    public locationSrv: LocationService,
    public sanitizer: DomSanitizer,
    public configSrv: ConfigService,
    public moneySrv: MoneyService,
    private leaderBoardSrv: LeaderBoardService,
    private avatarSrv: AvatarService,
    @Inject('appVersion') public appVersion: string,
  ) {
    console.log(this.moneySrv.format(45600));
    this.authSrv.authState$.subscribe((user) => {
      if (user) {
        console.log('Logged in:', user.displayName);
      } else {
        console.log('Logged out');
      }
    });
    this.model['camera'] = this.configSrv.getCamera();
    this.model['mic'] = this.configSrv.getMic();

    effect(() => {
      untracked(() => {
        console.log('twice:' + this.twice());
      });
      console.log('state:' + this.state());
    });

    this.state.set(3);
  }

  increment() {
    this.state.update((old) => {
      return old + 1;
    });
  }

  ngAfterViewInit(): void {
    this.cameraBucket.getResult$().subscribe({
      next: async (blob) => {
        try {
          const response = await this.fileSrv.upload('prueba/archivo.jpg', blob, 'bucket');
        } catch (err) {}
      },
      error: (err) => console.error('Camera error', err),
      complete: () => console.log('Camera closed'),
    });
    this.cameraHarddrive.getResult$().subscribe({
      next: async (blob) => {
        try {
          const response = await this.fileSrv.upload('prueba/archivo.jpg', blob, 'hard_drive');
        } catch (err) {}
      },
      error: (err) => console.error('Camera error', err),
      complete: () => console.log('Camera closed'),
    });
  }

  callPublic() {
    this.http.get(`${environment.apiUrl}public/health`).subscribe((res) => {
      console.log(res);
    });
  }

  callPrivate() {
    this.http.get(`${environment.apiUrl}check_user`).subscribe((res) => {
      console.log(res);
    });
  }

  async deleteFile(type: StorageType) {
    await this.fileSrv.delete('prueba/archivo.jpg', type);
  }

  async openFile(type: StorageType) {
    await this.fileSrv.open('prueba/archivo.jpg', type);
  }

  async firestoreCreateUpdate() {
    const data = {
      id: 'dog',
      name: 'Laica',
      created: Date.now(),
    };
    const conf: any = {
      autoAuthor: true,
    };
    await this.firestoreSrv.createUpdate('animals', data, conf);
  }

  async firestoreCreateUpdate2() {
    const conf: any = {
      autoAuthor: true,
    };
    const response = await this.firestoreSrv.createUpdate('animals', this.firestoreTemporal, conf);
    this.firestoreTemporal.id = response.id;
    this.firestoreTemporal.count += 1;
  }

  async firestorePaginate() {
    this.pageList = await this.firestoreSrv.paging({
      collectionName: 'animals',
    });
    this.cdr.detectChanges();
  }

  async leaderboardWrite() {
    this.lbWriteStatus = '';
    try {
      const displayName = this.authSrv.isLoggedIn() ? undefined : this.lbDisplayName;
      await this.leaderBoardSrv.write(this.lbWriteRoomId, Number(this.lbPoints), displayName);
      this.lbWriteStatus = `Saved ${this.lbPoints} points in ${this.lbWriteRoomId}`;
    } catch (err: any) {
      this.lbWriteStatus = `Error: ${err?.error?.message || err?.message || err}`;
    }
    this.cdr.detectChanges();
  }

  leaderboardRead() {
    if (this.lbActiveRoomId === this.lbReadRoomId) {
      // Same room: the input doesn't change, so ask the component to refetch.
      this.leaderboard?.reload();
    } else {
      this.lbActiveRoomId = this.lbReadRoomId;
    }
  }

  async leaderboardDialog() {
    await this.leaderBoardSrv.openDialog(this.lbReadRoomId);
  }

  async login() {
    this.authSrv.login();
  }

  async logout() {
    this.authSrv.logout();
  }

  async loadTemplate() {
    const contenido = await this.fileSrv.getText('/assets/templates/emails/chat_history_orig.html');

    const renderer = new MyTemplate();
    const text = renderer.render(
      contenido, //template
      {
        tool: {
          args: [
            {
              type: 'STRING',
              desc: '',
              name: 'User contact info',
              val: 'edgar@gmail.com',
            },
          ],
          to: 'edgar.jose.fernando.delgado@gmail.com',
          name: 'Notify user contact information',
        },
        history: [
          {
            role: 'user',
            parts: [
              {
                text: 'Do you provide immigration services?',
              },
            ],
          },
          {
            role: 'model',
            parts: [
              {
                text: 'The response',
              },
            ],
          },
        ],
      },
    );

    // Safe: the template is ours and the data is the one above
    this.html = this.sanitizer.bypassSecurityTrustHtml(text);
    this.cdr.detectChanges();
  }

  async anonymousScore() {
    this.leaderBoardSrv.openSaveDialog(10, false);
  }

  async postProcessFile(data: FilePickedDataType) {
    const BIG_SIZE = 256;
    const SMALL_SIZE = 128;
    const imageType = 'image/png';
    const fronts: SnapshotType[] = [
      {
        front: {
          x: 0.5,
          y: 0.5,
          z: -2,
        },
        canvasSize: {
          x: BIG_SIZE,
          y: BIG_SIZE,
        },
        imageType: imageType,
        compression: 100,
      },
      {
        front: {
          x: -1.9821,
          y: 0.5,
          z: 0.567,
        },
        canvasSize: {
          x: BIG_SIZE,
          y: BIG_SIZE,
        },
        imageType: imageType,
        compression: 100,
      },
      {
        front: {
          x: 1.4821,
          y: 0.5,
          z: 1.433,
        },
        canvasSize: {
          x: BIG_SIZE,
          y: BIG_SIZE,
        },
        imageType: imageType,
        compression: 100,
      },
    ];
    const { bbox, snapshotUrls } = await this.avatarSrv.postProcess3DModel(data.blob, fronts);
    // Release the previous snapshot before replacing it
    this.snapshotUrls.forEach((url) => {
      if (url) {
        URL.revokeObjectURL(url);
      }
    });
    this.snapshotUrls = snapshotUrls;
    this.gallery = this.getGalleryModel();
    this.bbox = bbox;
    this.cdr.detectChanges();
  }

  getGalleryModel(): ImageGalleryType[] {
    return this.snapshotUrls
      .filter((e) => e != null)
      .map((el: string, index) => {
        return {
          id: `${index}`,
          image: el,
          description: `${index + 1}`,
        };
      });
  }
}
