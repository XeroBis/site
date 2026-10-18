import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, OnDestroy, AfterViewInit, ViewChild, ElementRef, DestroyRef, inject } from '@angular/core';

import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { EquipmentsApiService } from '../../core/equipments-api.service';
import { AuthService } from '../../auth/auth.service';
import { Equipment } from '../../core/models';

@Component({
  selector: 'app-equipments',
  standalone: true,
  imports: [FormsModule, RouterLink, RouterLinkActive, TranslateModule],
  templateUrl: './equipments.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EquipmentsComponent implements OnInit, AfterViewInit, OnDestroy {
  equipments: Equipment[] = [];
  loading = true;
  loadingMore = false;
  error = '';

  readonly pageSize = 20;
  hasMore = false;

  filterText = '';

  showForm = false;

  newName = '';
  saving = false;
  saveError = '';
  saveSuccess = '';

  editingId: number | null = null;
  editingName = '';
  confirmDeleteId: number | null = null;

  @ViewChild('scrollSentinel') scrollSentinel!: ElementRef;
  private observer: IntersectionObserver | null = null;

  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  constructor(private api: EquipmentsApiService, public auth: AuthService, private translate: TranslateService) {}

  ngOnInit() { this.load(); }

  ngAfterViewInit() {
    this.observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) this.loadMore();
    }, { rootMargin: '200px' });
    this.observer.observe(this.scrollSentinel.nativeElement);
  }

  ngOnDestroy() { this.observer?.disconnect(); }

  onFilterChange() { this.reset(); this.load(); }

  private reset() {
    this.equipments = [];
    this.hasMore = false;
  }

  private load(silent = false) {
    if (!silent) this.loading = true;
    this.api.listEquipments(this.pageSize, 0, this.filterText).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        this.hasMore = items.length === this.pageSize;
        this.equipments = items;
        this.loading = false;
        this.cdr.markForCheck();
        setTimeout(() => this.checkSentinel());
      },
      error: () => { this.error = this.translate.instant('EQUIPMENTS.LOAD_ERROR'); this.loading = false; this.cdr.markForCheck(); },
    });
  }

  loadMore() {
    if (this.loading || this.loadingMore || !this.hasMore) return;
    this.loadingMore = true;
    this.cdr.markForCheck();
    this.api.listEquipments(this.pageSize, this.equipments.length, this.filterText).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        this.hasMore = items.length === this.pageSize;
        this.equipments = [...this.equipments, ...items];
        this.loadingMore = false;
        this.cdr.markForCheck();
        setTimeout(() => this.checkSentinel());
      },
      error: () => { this.loadingMore = false; this.cdr.markForCheck(); },
    });
  }

  private checkSentinel() {
    if (!this.scrollSentinel || !this.hasMore || this.loadingMore) return;
    const rect = this.scrollSentinel.nativeElement.getBoundingClientRect();
    if (rect.top <= window.innerHeight) this.loadMore();
  }

  addEquipment() {
    const name = this.newName.trim();
    if (!name) { this.saveError = this.translate.instant('EQUIPMENTS.SAVE_ERROR_NAME'); return; }

    this.saving = true;
    this.saveError = '';
    this.saveSuccess = '';

    this.api.createEquipment(name).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (eq) => {
        this.equipments = [...this.equipments, eq].sort((a, b) => a.name.localeCompare(b.name));
        this.newName = '';
        this.saving = false;
        this.showForm = false;
        this.saveSuccess = this.translate.instant('EQUIPMENTS.ADDED', { name: eq.name });
        this.cdr.markForCheck();
        setTimeout(() => { this.saveSuccess = ''; this.cdr.markForCheck(); }, 3000);
      },
      error: (err) => { this.saveError = err?.error?.detail ?? this.translate.instant('EQUIPMENTS.SAVE_ERROR_FAIL'); this.saving = false; this.cdr.markForCheck(); },
    });
  }

  startEdit(eq: Equipment) {
    this.editingId = eq.id;
    this.editingName = eq.name;
  }

  cancelEdit() {
    this.editingId = null;
    this.editingName = '';
  }

  saveEdit(eq: Equipment) {
    const name = this.editingName.trim();
    if (!name) return;
    this.api.updateEquipment(eq.id, name).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (updated) => {
        this.equipments = this.equipments
          .map(e => e.id === updated.id ? updated : e)
          .sort((a, b) => a.name.localeCompare(b.name));
        this.cancelEdit();
        this.cdr.markForCheck();
      },
      error: (err) => { this.saveError = err?.error?.detail ?? this.translate.instant('EQUIPMENTS.SAVE_ERROR_FAIL'); this.cdr.markForCheck(); },
    });
  }

  delete(id: number) { this.confirmDeleteId = id; }

  confirmDelete() {
    if (this.confirmDeleteId === null) return;
    const id = this.confirmDeleteId;
    this.confirmDeleteId = null;
    this.api.deleteEquipment(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.equipments = this.equipments.filter(e => e.id !== id); this.cdr.markForCheck(); },
      error: () => { this.error = this.translate.instant('EQUIPMENTS.DELETE_ERROR'); this.cdr.markForCheck(); },
    });
  }
}
