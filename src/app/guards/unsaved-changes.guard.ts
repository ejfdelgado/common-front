import { CanDeactivateFn } from '@angular/router';

// A page that may have changes not saved
export interface UnsavedChangesPage {
  // Whether it can be left. It asks the user if needed.
  canLeave(): boolean | Promise<boolean>;
}

export const unsavedChangesGuard: CanDeactivateFn<UnsavedChangesPage> = (page) => page.canLeave();
