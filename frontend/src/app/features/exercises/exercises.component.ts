import { ChangeDetectionStrategy, ChangeDetectorRef, Component, HostListener, OnInit, OnDestroy, AfterViewInit, ViewChild, ElementRef, DestroyRef, inject } from '@angular/core';

import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, switchMap, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ExercisesApiService } from '../../core/exercises-api.service';
import { WorkoutsApiService } from '../../core/workouts-api.service';
import { UsersApiService } from '../../core/users-api.service';
import { AuthService } from '../../auth/auth.service';
import { Exercise, MuscleCreate, Workout, WorkoutExerciseOut, User } from '../../core/models';
import { MuscleSelectorComponent } from '../../shared/muscle-selector/muscle-selector.component';
import { EquipmentSelectorComponent } from '../../shared/equipment-selector/equipment-selector.component';
import { FormatDistancePipe } from '../../core/format-distance.pipe';
import { FormatDurationPipe } from '../../core/format-duration.pipe';

@Component({
  selector: 'app-exercises',
  standalone: true,
  imports: [FormsModule, RouterLink, RouterLinkActive, TranslateModule, MuscleSelectorComponent, EquipmentSelectorComponent, FormatDurationPipe, FormatDistancePipe],
  templateUrl: './exercises.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExercisesComponent implements OnInit, AfterViewInit, OnDestroy {
  exercises: Exercise[] = [];
  loading = true;
  loadingMore = false;
  error = '';

  readonly pageSize = 20;
  hasMore = false;

  filterText = '';
  filterType: '' | 'strength' | 'cardio' = '';
  filterMuscles: MuscleCreate[] = [];
  showMuscleFilter = false;
  private filterSubject = new Subject<void>();

  showForm = false;

  newName = '';
  newType: 'strength' | 'cardio' = 'strength';
  selectedMuscles: MuscleCreate[] = [];
  selectedEquipments: string[] = [];
  saving = false;
  saveError = '';
  saveSuccess = '';
  detailExercise: Exercise | null = null;

  historyExercise: Exercise | null = null;
  historyWorkouts: Workout[] = [];
  historyLoading = false;
  historyError = '';
  historyUsers: User[] = [];
  historyUserId: number | null = null;

  @ViewChild('scrollSentinel') scrollSentinel!: ElementRef;
  private observer: IntersectionObserver | null = null;

  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  constructor(private api: ExercisesApiService, private workoutsApi: WorkoutsApiService, private usersApi: UsersApiService, private translate: TranslateService, public auth: AuthService) {}

  ngOnInit() {
    this.load();
    this.filterSubject.pipe(
      debounceTime(300),
      switchMap(() => {
        this.hasMore = false;
        this.loading = true;
        this.cdr.markForCheck();
        return this.api.listExercises(this.pageSize, 0, this.filterText, this.filterType, this.filterMuscles.map(m => m.name)).pipe(
          catchError(() => {
            this.error = this.translate.instant('EXERCISES.LOAD_ERROR');
            this.loading = false;
            this.cdr.markForCheck();
            return of(null);
          })
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(items => {
      if (items === null) return;
      this.hasMore = items.length === this.pageSize;
      this.exercises = items;
      this.loading = false;
      this.cdr.markForCheck();
      setTimeout(() => this.checkSentinel());
    });
  }

  ngAfterViewInit() {
    this.observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) this.loadMore();
    }, { rootMargin: '200px' });
    this.observer.observe(this.scrollSentinel.nativeElement);
  }

  ngOnDestroy() { this.observer?.disconnect(); }

  onFilterChange() {
    this.filterSubject.next();
  }

  private load() {
    this.loading = true;
    this.api.listExercises(this.pageSize, 0, this.filterText, this.filterType, this.filterMuscles.map(m => m.name)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        this.hasMore = items.length === this.pageSize;
        this.exercises = items;
        this.loading = false;
        this.cdr.markForCheck();
        setTimeout(() => this.checkSentinel());
      },
      error: () => { this.error = this.translate.instant('EXERCISES.LOAD_ERROR'); this.loading = false; this.cdr.markForCheck(); },
    });
  }

  loadMore() {
    if (this.loading || this.loadingMore || !this.hasMore) return;
    this.loadingMore = true;
    this.api.listExercises(this.pageSize, this.exercises.length, this.filterText, this.filterType, this.filterMuscles.map(m => m.name)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        this.hasMore = items.length === this.pageSize;
        this.exercises = [...this.exercises, ...items];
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

  addExercise() {
    const name = this.newName.trim();
    if (!name) { this.saveError = this.translate.instant('EXERCISES.SAVE_ERROR_NAME'); return; }

    this.saving = true;
    this.saveError = '';
    this.saveSuccess = '';

    this.api.createExercise({ name, type: this.newType, muscles: this.selectedMuscles, equipments: this.selectedEquipments }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (ex) => {
        this.exercises = [...this.exercises, ex].sort((a, b) => a.name.localeCompare(b.name));
        this.newName = '';
        this.newType = 'strength';
        this.selectedMuscles = [];
        this.selectedEquipments = [];
        this.saving = false;
        this.showForm = false;
        this.saveSuccess = this.translate.instant('EXERCISES.ADDED', { name: ex.name });
        this.cdr.markForCheck();
        setTimeout(() => { this.saveSuccess = ''; this.cdr.markForCheck(); }, 3000);
      },
      error: (err) => { this.saveError = err?.error?.detail ?? this.translate.instant('EXERCISES.SAVE_ERROR_FAIL'); this.saving = false; this.cdr.markForCheck(); },
    });
  }

  delete(id: number) {
    this.api.deleteExercise(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.exercises = this.exercises.filter(e => e.id !== id); this.cdr.markForCheck(); },
      error: (err) => { this.error = this.translate.instant(err?.status === 409 ? 'EXERCISES.DELETE_ERROR' : 'EXERCISES.LOAD_ERROR'); this.cdr.markForCheck(); },
    });
  }

  openDetail(ex: Exercise) { this.detailExercise = ex; }
  closeDetail() { this.detailExercise = null; }

  openHistory(ex: Exercise) {
    this.historyExercise = ex;
    this.historyWorkouts = [];
    this.historyError = '';
    this.historyUserId = this.auth.userId() ?? null;
    this.usersApi.listUsers().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (users) => { this.historyUsers = users; this.cdr.markForCheck(); },
    });
    this.loadHistoryWorkouts();
  }

  closeHistory() { this.historyExercise = null; }

  onHistoryUserChange() { this.loadHistoryWorkouts(); }

  loadHistoryWorkouts() {
    if (!this.historyExercise) return;
    this.historyLoading = true;
    this.historyError = '';
    this.workoutsApi.listWorkouts(this.historyUserId ?? undefined, 100, 0, undefined, undefined, this.historyExercise.id)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (workouts) => { this.historyWorkouts = workouts; this.historyLoading = false; this.cdr.markForCheck(); },
        error: () => { this.historyError = this.translate.instant('EXERCISES.HISTORY_LOAD_ERROR'); this.historyLoading = false; this.cdr.markForCheck(); },
      });
  }

  flatExercises(w: Workout): WorkoutExerciseOut[] {
    return w.exercises.flatMap(entry => entry.type === 'circuit' ? entry.exercises : [entry]);
  }

  @HostListener('document:keydown.escape')
  onEscape() { this.detailExercise = null; this.historyExercise = null; }
}
