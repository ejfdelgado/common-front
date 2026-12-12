import { Component, Input } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { MatTabChangeEvent, MatTabsModule } from '@angular/material/tabs';
import { TranslatePipe } from 'src/app/pipes/translate.pipe';
import { GameMode } from '@mytypes/WorldAvatar';

@Component({
  selector: 'app-mesh-scene-editor',
  standalone: true,
  imports: [MatTabsModule, TranslatePipe, AsyncPipe],
  templateUrl: './mesh-scene-editor.html',
  styleUrl: './mesh-scene-editor.scss',
})
export class MeshSceneEditorComponent {
  @Input() mode: GameMode | null = null;
  selectedTabIndex = 0;

  onTabChange(event: MatTabChangeEvent) {
    this.selectedTabIndex = event.index;
  }
}
