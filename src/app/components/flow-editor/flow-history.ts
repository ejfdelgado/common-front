// Undo and redo with the whole state as text, one per change
export class FlowHistory {
  private states: string[];
  private index = 0;

  constructor(
    initial: string,
    private max = 100,
  ) {
    this.states = [initial];
  }

  // Returns false if nothing changed. A change after an undo discards what could be redone.
  push(state: string): boolean {
    if (state === this.states[this.index]) {
      return false;
    }
    this.states = [...this.states.slice(0, this.index + 1), state].slice(-this.max);
    this.index = this.states.length - 1;
    return true;
  }

  canUndo(): boolean {
    return this.index > 0;
  }

  canRedo(): boolean {
    return this.index < this.states.length - 1;
  }

  undo(): string {
    this.index = Math.max(this.index - 1, 0);
    return this.states[this.index];
  }

  redo(): string {
    this.index = Math.min(this.index + 1, this.states.length - 1);
    return this.states[this.index];
  }
}
