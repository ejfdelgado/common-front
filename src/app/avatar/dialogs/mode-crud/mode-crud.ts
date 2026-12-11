import { ChangeDetectorRef, Component, Inject } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { MatSelectModule } from '@angular/material/select';
import {
  GameController,
  GameControllerEnum,
  GameMode,
  MIRROR_OPTIONS,
  TYPE_OPTIONS,
  WorldAvatar,
} from 'src/types/WorldAvatar';
import { map2KeyValueArray } from 'src/app/tools/ArrayUtil';
import { MatCardModule } from '@angular/material/card';
import { firstValueFrom, Subscription } from 'rxjs';
import { ConfirmDialogService } from 'src/app/services/confirm-dialog.service';
import { EmojiInputComponent } from 'src/app/components/fields/emoji-input/emoji-input';
import { TranslateService } from 'src/app/services/translate.service';
import { translateSelectOptions } from 'src/app/tools/SelectOptionUtils';
import { TranslatePipe } from 'src/app/pipes/translate.pipe';
import { AsyncPipe } from '@angular/common';
import { MatTooltipModule } from '@angular/material/tooltip';
import { HttpClient } from '@angular/common/http';

export const CONTROLLERS_MAP: { [key: string]: GameController[] } = {
  preguntas: [
    // Caveat: also modify ./src/assets/scenarios/base.json
    { id: GameControllerEnum.ComparableController, params: {} },
    { id: GameControllerEnum.Stand2dController, params: {} },
    { id: GameControllerEnum.CubeController, params: { enabled: false } },
    { id: GameControllerEnum.QuestionaireController, params: {} },
  ],
  op_hands: [
    { id: GameControllerEnum.ComparableController, params: {} },
    { id: GameControllerEnum.Stand2dController, params: {} },
    //Here it is used only to say enabled false!
    { id: GameControllerEnum.CubeController, params: { enabled: false } },
    { id: GameControllerEnum.ArmsPointerController, params: {} },
    // This just help to guess clap when wrists are close together
    //{ id: GameControllerEnum.HandsCloseController, params: {} },
    { id: GameControllerEnum.HandPointerController, params: {} },
    //{ id: GameControllerEnum.HandsNavigationController, params: {} },
    { id: GameControllerEnum.HandsZoomRotationController, params: {} },
    { id: GameControllerEnum.HandsBackgroundController, params: {} },
  ],
  op_record: [
    { id: GameControllerEnum.ComparableController, params: {} },
    { id: GameControllerEnum.SimplePosesDetection, params: {} },
    { id: GameControllerEnum.Stand2dController, params: {} },
    { id: GameControllerEnum.CubeController, params: { enabled: false } },
    { id: GameControllerEnum.RecordPoseController, params: {} },
  ],
  op_walk: [
    { id: GameControllerEnum.ComparableController, params: {} },
    { id: GameControllerEnum.SimplePosesDetection, params: {} },
    { id: GameControllerEnum.TerrainElevationController, params: {} },
    { id: GameControllerEnum.CubeController, params: { enabled: false } },
    { id: GameControllerEnum.ArmsPointerController, params: {} },
    { id: GameControllerEnum.HandPointerController, params: {} },
    { id: GameControllerEnum.HandsWalkController, params: {} },
    { id: GameControllerEnum.Stand2dController, params: {} },
    { id: GameControllerEnum.AmbienceMusicController, params: {} },
  ],
  op_walk_old: [
    { id: GameControllerEnum.ComparableController, params: {} },
    { id: GameControllerEnum.SimplePosesDetection, params: {} },
    { id: GameControllerEnum.TerrainElevationController, params: {} },
    { id: GameControllerEnum.WalkController, params: {} },
    { id: GameControllerEnum.Stand2dController, params: {} },
    { id: GameControllerEnum.CubeController, params: { enabled: false } },
    { id: GameControllerEnum.AmbienceMusicController, params: {} },
  ],
  op_google_map: [
    { id: GameControllerEnum.ComparableController, params: {} },
    { id: GameControllerEnum.Stand2dController, params: {} },
    { id: GameControllerEnum.CubeController, params: { enabled: false } },
    { id: GameControllerEnum.ArmsPointerController, params: {} },
    { id: GameControllerEnum.HandPointerController, params: {} },
    { id: GameControllerEnum.HandsZoomRotationController, params: {} },
    { id: GameControllerEnum.HandsGoogleMapController, params: {} },
  ],
};

@Component({
  selector: 'app-mode-crud',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatCardModule,
    MatInputModule,
    MatIconModule,
    MatTabsModule,
    MatSelectModule,
    EmojiInputComponent,
    TranslatePipe,
    AsyncPipe,
    MatTooltipModule,
  ],
  templateUrl: './mode-crud.html',
  styleUrl: './mode-crud.scss',
})
export class ModeCrudComponent {
  originalModes: { key: string; value: GameMode }[] = [];
  readonly typeOptions = TYPE_OPTIONS;
  readonly mirrorOptions = MIRROR_OPTIONS;
  private keydownSub: Subscription;
  generalForm: FormGroup;

  constructor(
    private fb: FormBuilder,
    private dialogRef: MatDialogRef<ModeCrudComponent>,
    @Inject(MAT_DIALOG_DATA) public data: WorldAvatar,
    public confirmSrv: ConfirmDialogService,
    private cdr: ChangeDetectorRef,
    public translateSrv: TranslateService,
    private http: HttpClient,
  ) {
    this.originalModes = JSON.parse(JSON.stringify(map2KeyValueArray<GameMode>(data.modes)));
    // sort
    this.originalModes.sort((a, b) => {
      return a.value.order - b.value.order;
    });
    // Here, adjust data
    this.generalForm = this.fb.group({
      modes: this.fb.array((this.originalModes ?? []).map((step) => this.buildModeGroup(step))),
    });
    this.keydownSub = this.dialogRef.keydownEvents().subscribe((event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.cancel();
      }
    });
    translateSelectOptions(
      'avatar',
      this.typeOptions,
      this.cdr,
      this.translateSrv,
      'popup.modes.tabs.general.types.',
    );
    translateSelectOptions(
      'avatar',
      this.mirrorOptions,
      this.cdr,
      this.translateSrv,
      'popup.modes.tabs.general.avatar_side.',
    );
  }

  private buildModeGroup(mode: { key: string; value: GameMode }): FormGroup {
    return this.fb.group({
      id: [mode.key],
      name: [mode.value.menu.name ?? '', Validators.required],
      icon: [mode.value.menu.icon ?? '😀', Validators.required],
      type: [mode.value.type ?? '', Validators.required],
      mirror: [!!mode.value.mirror, Validators.required],
    });
  }

  get modes(): FormArray {
    return this.generalForm.get('modes') as FormArray;
  }

  async removeMode(index: number): Promise<any> {
    // ask confirm
    const confirm = await this.confirmSrv.confirm({
      title: 'confirm.sure',
      message: 'confirm.erase_cant_undo',
      langFolder: 'general',
    });
    if (!confirm || this.modes.length <= 1) {
      return;
    }
    this.modes.removeAt(index);
    this.cdr.detectChanges();
  }

  modeModeDown(index: number) {
    this.moveMode(index, index + 1);
  }

  modeModeUp(index: number) {
    this.moveMode(index, index - 1);
  }

  private moveMode(from: number, to: number) {
    if (to < 0 || to >= this.modes.length) {
      return;
    }
    const control = this.modes.at(from);
    this.modes.removeAt(from);
    this.modes.insert(to, control);
    this.cdr.detectChanges();
  }

  save(): void {
    if (this.generalForm.invalid) {
      this.generalForm.markAllAsTouched();
      return;
    }

    let defaultMode = this.data.defaultMode;
    const modesModified: { [key: string]: GameMode } = {};

    this.modes.controls.forEach((modeGroup, index) => {
      const id = modeGroup.get('id')?.value;
      if (index == 0) {
        // The default mode will be the first
        defaultMode = id;
      }

      const originalModePair = this.originalModes.find((el) => el.key == id);
      if (originalModePair && id) {
        const originalMode = originalModePair.value;
        originalMode.order = index;

        // Assign values
        const name = modeGroup.get('name')?.value;
        if (name) {
          originalMode.menu.name = name;
        }
        const icon = modeGroup.get('icon')?.value;
        if (icon) {
          originalMode.menu.icon = icon;
        }
        const mirror = modeGroup.get('mirror')?.value;
        if (typeof mirror == 'boolean') {
          originalMode.mirror = mirror;
        }
        const type = modeGroup.get('type')?.value;
        if (type) {
          originalMode.type = type;
          const controllers = CONTROLLERS_MAP[type];
          if (controllers) {
            originalMode.controllers = controllers;
          }
          if (['op_walk', 'op_walk_old'].indexOf(type) >= 0) {
            const DAFAULT_SCENARIO_NAME = 'scenario01';
            const DEFAULT_SCENARIO = {
              useComposer: true,
              background: {
                color: {
                  r: 0.5,
                  g: 0.5,
                  b: 1,
                },
              },
              characters: [],
              meshes: [
                {
                  id: "",
                  name: 'scenario_a',
                  url: '/assets/models/scenario.glb',
                  bbox: { x: 0, y: 0, z: 0 },
                  corner: { x: 0, y: 0, z: 0 },
                  gallery: [],
                  isTerrain: true,
                },
              ],
              mesheInstances: [],
            };
            if (!originalMode.scenarios) {
              originalMode.scenarios = {};
            }
            if (!originalMode.scenarios[DAFAULT_SCENARIO_NAME]) {
              originalMode.scenarios[DAFAULT_SCENARIO_NAME] = DEFAULT_SCENARIO;
            }
            originalMode.defaultSenario = DAFAULT_SCENARIO_NAME;
          }
        }

        modesModified[id] = originalMode;
      }
    });

    this.dialogRef.close({
      defaultMode,
      modes: modesModified,
    });
  }

  ngOnDestroy() {
    this.keydownSub.unsubscribe();
  }

  cancel(): void {
    this.dialogRef.close(null);
  }

  async addMode() {
    const newMode = {
      key: this.nextModeId(),
      value: await this.buildEmptyMode(this.modes.length),
    };
    this.originalModes.push(newMode);
    this.modes.push(this.buildModeGroup(newMode));
    this.cdr.detectChanges();
  }

  private nextModeId(): string {
    return crypto.randomUUID();
  }

  private async buildEmptyMode(order: number): Promise<GameMode> {
    // Fetch from default
    const read: any = await firstValueFrom(
      this.http.get('/assets/scenarios/base.json', {
        responseType: 'json',
      }),
    );
    const mode: GameMode = read.modes.mode03;
    mode.order = order;
    mode.menu.name = `Nivel ${this.modes.length + 1}`;
    return mode;
  }
}
