export type SlideChangeListener = (nextIndex: number, prevIndex: number) => void;

export class PlayerStateMachine {
  private index = 0;
  private readonly slideCount: number;
  private readonly listeners = new Set<SlideChangeListener>();

  constructor(slideCount: number, initialIndex = 0) {
    this.slideCount = Math.max(1, slideCount);
    this.index = Math.max(0, Math.min(initialIndex, this.slideCount - 1));
  }

  get currentIndex(): number {
    return this.index;
  }

  get totalSlides(): number {
    return this.slideCount;
  }

  get canNext(): boolean {
    return this.index < this.slideCount - 1;
  }

  get canPrev(): boolean {
    return this.index > 0;
  }

  subscribe(listener: SlideChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  jump(targetIndex: number): boolean {
    const clamped = Math.max(0, Math.min(targetIndex, this.slideCount - 1));
    if (clamped === this.index) return false;
    const prev = this.index;
    this.index = clamped;
    for (const listener of this.listeners) {
      listener(clamped, prev);
    }
    return true;
  }

  next(): boolean {
    return this.jump(this.index + 1);
  }

  prev(): boolean {
    return this.jump(this.index - 1);
  }

  first(): boolean {
    return this.jump(0);
  }

  last(): boolean {
    return this.jump(this.slideCount - 1);
  }
}
