import { Directive, EventEmitter, OnInit, Output } from '@angular/core';

/**
 * Runs an expression once, when the host element is initialized.
 * The expression is evaluated in the hosting component's context,
 * so `this` inside the called method is the component.
 *
 * Usage:
 *   <div (ngInit)="onReady()"></div>
 *   <div (ngInit)="load(item.id)"></div>
 */
@Directive({
  selector: '[ngInit]',
  exportAs: 'ngInit',
  standalone: true
})
export class NgInit implements OnInit {
  @Output() ngInit = new EventEmitter<void>();

  ngOnInit(): void {
    this.ngInit.emit();
  }
}
