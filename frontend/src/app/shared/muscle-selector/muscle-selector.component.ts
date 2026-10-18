import {
  AfterViewInit,
  ChangeDetectionStrategy, ChangeDetectorRef,
  Component, Input, Output, EventEmitter,
  OnInit, OnChanges, SimpleChanges,
  ElementRef, ViewChild, HostListener,
  DestroyRef, inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { TranslateModule } from '@ngx-translate/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { MuscleCreate } from '../../core/models';
import { SvgCacheService } from '../../core/svg-cache.service';

function sanitizeSvg(raw: string): string {
  const doc = new DOMParser().parseFromString(raw, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.querySelector('parsererror')) return '';
  root.querySelectorAll('script').forEach(el => el.remove());
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  let node: Element | null = root;
  while (node) {
    for (const attr of Array.from(node.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) node.removeAttribute(attr.name);
      else if ((name === 'href' || name === 'xlink:href') && value.startsWith('javascript:')) {
        node.removeAttribute(attr.name);
      }
    }
    node = walker.nextNode() as Element | null;
  }
  return new XMLSerializer().serializeToString(root);
}

const SVG_ID_TO_MUSCLE: Record<string, string> = {
  'abdominals':     'Abdominals',
  'biceps':         'Biceps',
  'calves':         'Calves',
  'chest':          'Chest',
  'forearms':       'Forearms',
  'front-shoulders':'Front shoulders',
  'obliques':       'Obliques',
  'quads':          'Quads',
  'traps':          'Traps',
  'glutes':         'Glutes',
  'hamstrings':     'Hamstrings',
  'lats':           'Lats',
  'lowerback':      'Lower back',
  'rear-shoulders': 'Rear shoulders',
  'traps-middle':   'Traps middle',
  'triceps':        'Triceps',
};

@Component({
  selector: 'app-muscle-selector',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './muscle-selector.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MuscleSelectorComponent implements OnInit, OnChanges, AfterViewInit {
  @Input() selectedMuscles: MuscleCreate[] = [];
  @Output() selectedMusclesChange = new EventEmitter<MuscleCreate[]>();
  @Input() readonly = false;
  @Input() compact = false;
  @Input() expandable = false;
  @Input() showMuscles = false;
  @Input() toggleMode = false;
  @Input() muscleExercises: Record<string, { name: string; count: number }[]> = {};

  @ViewChild('frontRef') frontRef!: ElementRef<HTMLDivElement>;
  @ViewChild('backRef') backRef!: ElementRef<HTMLDivElement>;
  @ViewChild('frontModalRef') frontModalRef?: ElementRef<HTMLDivElement>;
  @ViewChild('backModalRef') backModalRef?: ElementRef<HTMLDivElement>;

  showModal = false;
  hoveredMuscle: string | null = null;
  tooltipX = 0;
  tooltipY = 0;

  frontSvg: SafeHtml = '';
  backSvg: SafeHtml = '';
  private loadedCount = 0;

  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  constructor(private svgCache: SvgCacheService, private sanitizer: DomSanitizer, private el: ElementRef) {}

  ngOnInit() {
    this.svgCache.get('/front.svg').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(svg => {
      this.frontSvg = this.sanitizer.bypassSecurityTrustHtml(sanitizeSvg(svg));
      this.loadedCount++;
      this.cdr.markForCheck();
      if (this.loadedCount === 2) setTimeout(() => this.applyStyles(), 0);
    });
    this.svgCache.get('/back.svg').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(svg => {
      this.backSvg = this.sanitizer.bypassSecurityTrustHtml(sanitizeSvg(svg));
      this.loadedCount++;
      this.cdr.markForCheck();
      if (this.loadedCount === 2) setTimeout(() => this.applyStyles(), 0);
    });
  }

  ngAfterViewInit() {
    if (this.loadedCount === 2) {
      this.applyStyles();
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['selectedMuscles'] && this.loadedCount === 2) {
      this.applyStyles();
    }
  }

  get hasMuscleExercises(): boolean {
    return Object.keys(this.muscleExercises).length > 0;
  }

  get isMobile(): boolean {
    return !window.matchMedia('(hover: hover)').matches;
  }

  dots(intensity: number): number[] {
    return [1, 2, 3].map(i => (i <= intensity ? 1 : 0));
  }

  deselect(name: string) {
    this.selectedMusclesChange.emit(this.selectedMuscles.filter(m => m.name !== name));
  }

  openModal() {
    this.showModal = true;
    setTimeout(() => this.applyStyles(), 0);
  }

  closeModal() {
    this.showModal = false;
  }

  onSvgMouseOver(event: MouseEvent) {
    if (!this.readonly || !this.hasMuscleExercises) return;
    const group = (event.target as Element).closest('g[id]');
    if (!group) { this.hoveredMuscle = null; return; }
    const name = SVG_ID_TO_MUSCLE[(group as SVGGElement).id];
    if (!name || !this.selectedMuscles.some(m => m.name === name)) {
      this.hoveredMuscle = null;
      return;
    }
    this.hoveredMuscle = name;
    this.tooltipX = event.clientX;
    this.tooltipY = event.clientY;
  }

  onSvgMouseMove(event: MouseEvent) {
    if (this.hoveredMuscle) {
      this.tooltipX = event.clientX;
      this.tooltipY = event.clientY;
    }
  }

  onSvgMouseLeave() {
    this.hoveredMuscle = null;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    if (!(event.target as Element).closest('.svgs-panel')) {
      this.hoveredMuscle = null;
    }
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    this.showModal = false;
    this.hoveredMuscle = null;
  }

  onSvgClick(event: MouseEvent) {
    if (this.expandable) { this.openModal(); return; }
    if (this.readonly) {
      if (!this.hasMuscleExercises) return;
      const group = (event.target as Element).closest('g[id]');
      if (!group) { this.hoveredMuscle = null; return; }
      const name = SVG_ID_TO_MUSCLE[(group as SVGGElement).id];
      if (!name || !this.selectedMuscles.some(m => m.name === name)) {
        this.hoveredMuscle = null;
        return;
      }
      this.hoveredMuscle = name;
      if (this.isMobile) {
        const rect = (this.el.nativeElement as HTMLElement).getBoundingClientRect();
        this.tooltipX = rect.left + rect.width / 2;
        this.tooltipY = rect.top + rect.height / 2;
      } else {
        this.tooltipX = event.clientX;
        this.tooltipY = event.clientY;
      }
      return;
    }
    const target = event.target as Element;
    const group = target.closest('g[id]');
    if (!group) return;
    const muscleName = SVG_ID_TO_MUSCLE[group.id];
    if (!muscleName) return;

    const existing = this.selectedMuscles.find(m => m.name === muscleName);
    let updated: MuscleCreate[];
    if (this.toggleMode) {
      updated = existing
        ? this.selectedMuscles.filter(m => m.name !== muscleName)
        : [...this.selectedMuscles, { name: muscleName, intensity: 1 }];
    } else if (!existing) {
      updated = [...this.selectedMuscles, { name: muscleName, intensity: 1 }];
    } else if (existing.intensity < 3) {
      updated = this.selectedMuscles.map(m =>
        m.name === muscleName ? { ...m, intensity: m.intensity + 1 } : m
      );
    } else {
      updated = this.selectedMuscles.filter(m => m.name !== muscleName);
    }
    this.selectedMusclesChange.emit(updated);
  }

  private applyStyles() {
    [this.frontRef, this.backRef, this.frontModalRef, this.backModalRef].forEach(ref => {
      if (!ref?.nativeElement) return;
      ref.nativeElement.querySelectorAll<SVGGElement>('g[id]').forEach(g => {
        const muscleName = SVG_ID_TO_MUSCLE[g.id];
        if (!muscleName) return;
        g.classList.add('muscle-group');
        g.classList.remove('muscle-intensity-1', 'muscle-intensity-2', 'muscle-intensity-3');
        const entry = this.selectedMuscles.find(m => m.name === muscleName);
        if (entry) g.classList.add(`muscle-intensity-${entry.intensity}`);
      });
    });
  }
}
