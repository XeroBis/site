import { ChangeDetectionStrategy, ChangeDetectorRef, Component, HostListener, OnInit, OnDestroy, AfterViewInit, AfterViewChecked, ViewChild, ElementRef, DestroyRef, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser, DatePipe, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { UsersApiService } from '../../core/users-api.service';
import { WorkoutsApiService } from '../../core/workouts-api.service';
import { AuthService } from '../../auth/auth.service';
import { Equipment, Exercise, MuscleCreate, User, Workout, WorkoutExerciseOut, WorkoutTemplate } from '../../core/models';
import { WorkoutGroupingService, Level, WorkoutGroup } from '../../core/workout-grouping.service';
import { FormatDistancePipe } from '../../core/format-distance.pipe';
import { FormatDurationPipe } from '../../core/format-duration.pipe';
import { WorkoutDetailModalComponent } from './workout-detail-modal/workout-detail-modal.component';
import { SaveAsTemplateModalComponent } from './save-as-template-modal/save-as-template-modal.component';

type FlatRow =
  | { type: 'group'; key: string; label: string; level: number; count: number; collapsed: boolean }
  | { type: 'workout'; workout: Workout; indent: number };

@Component({
  selector: 'app-workouts',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, FormsModule, TranslateModule, WorkoutDetailModalComponent, SaveAsTemplateModalComponent, DatePipe, FormatDurationPipe, FormatDistancePipe, NgTemplateOutlet],
  templateUrl: './workouts.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutsComponent implements OnInit, AfterViewInit, AfterViewChecked, OnDestroy {
  workouts: Workout[] = [];
  groups: WorkoutGroup[] = [];
  collapsedGroups = new Set<string>();

  workoutMuscles = new Map<number, MuscleCreate[]>();
  workoutEquipments = new Map<number, Equipment[]>();

  loading = true;
  loadingMore = false;
  error = '';

  modalWorkout: Workout | null = null;
  confirmDeleteId: number | null = null;

  users: User[] = [];
  selectedUserId: number | null = null;

  activeLevels = new Set<Level>(['month']);

  // save-as-template modal
  saveAsTemplateWorkout: Workout | null = null;

  // exercise history modal
  historyExercise: Exercise | null = null;
  historyWorkouts: Workout[] = [];
  historyLoading = false;
  historyError = '';
  historyUsers: User[] = [];
  historyUserId: number | null = null;

  readonly pageSize = 20;
  hasMore = false;

  scrollToWorkoutId: number | null = null;

  @ViewChild('scrollSentinel') scrollSentinel!: ElementRef;
  private observer: IntersectionObserver | null = null;
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  private platformId = inject(PLATFORM_ID);

  constructor(
    private usersApi: UsersApiService,
    private workoutsApi: WorkoutsApiService,
    private grouping: WorkoutGroupingService,
    public auth: AuthService,
    private translate: TranslateService,
  ) {}

  ngOnInit() {
    if (isPlatformBrowser(this.platformId)) {
      this.scrollToWorkoutId = history.state?.scrollToWorkout ?? null;
    }
    this.translate.onLangChange.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.groups = this.grouping.computeGroups(this.workouts, this.activeLevels, this.translate);
      this.cdr.markForCheck();
    });
    this.usersApi.listUsers().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (users) => {
        this.users = users;
        if (this.auth.loggedIn()) {
          this.selectedUserId = this.auth.userId();
        } else if (users.length > 0) {
          this.selectedUserId = users[0].id;
        }
        this.cdr.markForCheck();
        this.load();
      },
      error: () => { this.load(); },
    });
  }

  ngAfterViewInit() {
    if (!this.scrollSentinel) return;
    this.observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) this.loadMore();
    }, { rootMargin: '200px' });
    this.observer.observe(this.scrollSentinel.nativeElement);
  }

  ngAfterViewChecked() {
    if (!this.scrollToWorkoutId || this.loading) return;
    const el = document.getElementById('workout-' + this.scrollToWorkoutId);
    if (el) {
      el.scrollIntoView({ behavior: 'instant', block: 'center' });
      this.scrollToWorkoutId = null;
    }
  }

  ngOnDestroy() { this.observer?.disconnect(); }

  onUserFilterChange() { this.load(true); }

  isLevelActive(l: Level): boolean { return this.activeLevels.has(l); }

  toggleLevel(l: Level) {
    if (this.activeLevels.has(l)) {
      this.activeLevels.delete(l);
    } else {
      this.activeLevels.add(l);
    }
    this.activeLevels = new Set(this.activeLevels);
    this.collapsedGroups = new Set();
    this.groups = this.grouping.computeGroups(this.workouts, this.activeLevels, this.translate);
  }

  toggleGroup(key: string) {
    if (this.collapsedGroups.has(key)) {
      this.collapsedGroups.delete(key);
    } else {
      this.collapsedGroups.add(key);
    }
    this.collapsedGroups = new Set(this.collapsedGroups);
  }

  get flatRows(): FlatRow[] {
    if (this.activeLevels.size === 0) {
      return this.workouts.map(w => ({ type: 'workout', workout: w, indent: 0 }));
    }
    const rows: FlatRow[] = [];
    const walk = (g: WorkoutGroup, level: number) => {
      const collapsed = this.collapsedGroups.has(g.key);
      rows.push({ type: 'group', key: g.key, label: g.label, level, count: this.grouping.countWorkouts(g), collapsed });
      if (!collapsed) {
        for (const sub of g.subgroups) walk(sub, level + 1);
        for (const w of g.workouts) rows.push({ type: 'workout', workout: w, indent: level });
      }
    };
    for (const g of this.groups) walk(g, 1);
    return rows;
  }

  trackRow(row: FlatRow): string {
    return row.type === 'group' ? 'g-' + row.key : 'w-' + row.workout.id;
  }

  isOwnWorkouts(): boolean {
    return this.auth.loggedIn() && this.selectedUserId === this.auth.userId();
  }

  delete(id: number) { this.confirmDeleteId = id; }

  confirmDelete() {
    if (this.confirmDeleteId === null) return;
    const id = this.confirmDeleteId;
    this.confirmDeleteId = null;
    this.workoutsApi.deleteWorkout(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.workouts = this.workouts.filter(w => w.id !== id);
        this.workoutMuscles.delete(id);
        this.workoutEquipments.delete(id);
        this.groups = this.grouping.computeGroups(this.workouts, this.activeLevels, this.translate);
        this.cdr.markForCheck();
      },
    });
  }

  loadMore() {
    if (this.loading || this.loadingMore || !this.hasMore) return;
    this.loadingMore = true;
    this.workoutsApi.listWorkouts(this.selectedUserId ?? undefined, this.pageSize, this.workouts.length).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (w) => {
        this.hasMore = w.length === this.pageSize;
        this.appendWorkouts(w);
        this.loadingMore = false;
        this.cdr.markForCheck();
        setTimeout(() => {
          if (this.scrollToWorkoutId && this.hasMore && !document.getElementById('workout-' + this.scrollToWorkoutId)) {
            this.loadMore();
          } else {
            this.checkSentinel();
          }
        });
      },
      error: () => { this.loadingMore = false; this.cdr.markForCheck(); },
    });
  }

  flatExercises(w: Workout): WorkoutExerciseOut[] {
    return w.exercises.flatMap(entry => entry.type === 'circuit' ? entry.exercises : [entry]);
  }

  onTemplateSaved(_template: WorkoutTemplate) {
    this.saveAsTemplateWorkout = null;
    this.cdr.markForCheck();
  }

  formatDuration(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  }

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

  @HostListener('document:keydown.escape')
  onEscape() { this.historyExercise = null; this.modalWorkout = null; this.saveAsTemplateWorkout = null; }

  private load(silent = false) {
    if (!silent) this.loading = true;
    this.workoutsApi.listWorkouts(this.selectedUserId ?? undefined, this.pageSize, 0).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (w) => {
        this.workouts = [];
        this.workoutMuscles = new Map();
        this.workoutEquipments = new Map();
        this.groups = [];
        this.collapsedGroups = new Set();
        this.hasMore = w.length === this.pageSize;
        this.appendWorkouts(w);
        this.loading = false;
        this.cdr.markForCheck();
        setTimeout(() => this.checkSentinel());
      },
      error: () => { this.error = this.translate.instant('WORKOUTS.LOAD_ERROR'); this.loading = false; this.cdr.markForCheck(); },
    });
  }

  private checkSentinel() {
    if (!this.scrollSentinel || !this.hasMore || this.loadingMore) return;
    const rect = this.scrollSentinel.nativeElement.getBoundingClientRect();
    if (rect.top <= window.innerHeight) this.loadMore();
  }

  private appendWorkouts(w: Workout[]) {
    for (const workout of w) {
      this.workoutMuscles.set(workout.id, this.grouping.aggregateMuscles(workout));
      this.workoutEquipments.set(workout.id, this.grouping.aggregateEquipments(workout));
    }
    this.workouts = [...this.workouts, ...w];
    this.groups = this.grouping.computeGroups(this.workouts, this.activeLevels, this.translate);
  }

  private insertWorkout(w: Workout) {
    this.workoutMuscles.set(w.id, this.grouping.aggregateMuscles(w));
    this.workoutEquipments.set(w.id, this.grouping.aggregateEquipments(w));
    const idx = this.workouts.findIndex(
      existing => existing.date! < w.date! || (existing.date === w.date && existing.id < w.id)
    );
    this.workouts = idx === -1
      ? [...this.workouts, w]
      : [...this.workouts.slice(0, idx), w, ...this.workouts.slice(idx)];
    this.groups = this.grouping.computeGroups(this.workouts, this.activeLevels, this.translate);
  }
}
