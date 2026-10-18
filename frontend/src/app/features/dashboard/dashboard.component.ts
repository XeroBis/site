import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, OnInit, ViewChild, DestroyRef, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { EMPTY, expand, reduce } from 'rxjs';
import { UsersApiService } from '../../core/users-api.service';
import { WorkoutsApiService } from '../../core/workouts-api.service';
import { AuthService } from '../../auth/auth.service';
import { MuscleCreate, User, Workout } from '../../core/models';
import { MuscleSelectorComponent } from '../../shared/muscle-selector/muscle-selector.component';
import { DashboardStatsService, CalDayCell, CalMonth, DayBar, ExerciseStat, ProgressPoint, VolumeWeekBar, WeekBar } from '../../core/dashboard-stats.service';

type RangePreset = '1m' | '3m' | '6m' | '1y' | 'all' | 'custom';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [FormsModule, TranslateModule, MuscleSelectorComponent, RouterLink, RouterLinkActive],
  templateUrl: './dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardComponent implements OnInit {
  @ViewChild('sessionsScroll') sessionsScroll!: ElementRef<HTMLElement>;
  @ViewChild('volumeScroll') volumeScroll!: ElementRef<HTMLElement>;
  @ViewChild('calGrid') calGrid!: ElementRef<HTMLElement>;

  loading = false;
  error = '';

  activePreset: RangePreset = '3m';
  dateFrom = '';
  dateTo = '';

  totalWorkouts = 0;
  totalExercises = 0;
  totalWeightKg = 0;

  weeksChart: WeekBar[] = [];
  maxWeekCount = 1;

  volumeWeeksChart: VolumeWeekBar[] = [];
  maxVolumeWeek = 1;
  volRef1 = 0;
  volRef2 = 0;

  top5: ExerciseStat[] = [];
  top5Max = 1;

  dowChart: DayBar[] = [];
  maxDowCount = 1;

  calMonths: CalMonth[] = [];

  aggregatedMuscles: MuscleCreate[] = [];
  muscleExercises: Record<string, ExerciseStat[]> = {};

  strengthExercises: string[] = [];
  selectedProgressEx = '';
  progressPoints: ProgressPoint[] = [];
  progressMaxY = 100;

  private loadedWorkouts: Workout[] = [];

  readonly PROG_H = 120;
  readonly PROG_LEFT = 44;
  readonly PROG_PT_W = 44;

  readonly PRESETS: RangePreset[] = ['1m', '3m', '6m', '1y', 'all'];
  readonly DOW_KEYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  readonly MONTH_KEYS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  users: User[] = [];
  selectedUserId: number | null = null;

  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  constructor(
    private usersApi: UsersApiService,
    private workoutsApi: WorkoutsApiService,
    private statsService: DashboardStatsService,
    public auth: AuthService,
    private translate: TranslateService,
    private router: Router,
  ) {}

  onSessionsScroll(e: Event) {
    if (this.volumeScroll) {
      this.volumeScroll.nativeElement.scrollLeft = (e.target as HTMLElement).scrollLeft;
    }
  }

  onVolumeScroll(e: Event) {
    if (this.sessionsScroll) {
      this.sessionsScroll.nativeElement.scrollLeft = (e.target as HTMLElement).scrollLeft;
    }
  }

  onCalendarScroll(e: Event) {
    if (!this.weeksChart.length || !this.sessionsScroll || !this.volumeScroll) return;
    const calEl = e.target as HTMLElement;
    const numMonths = this.calMonths.length;
    if (!numMonths) return;
    const monthSlotWidth = calEl.scrollWidth / numMonths;
    const monthIdx = Math.min(numMonths - 1, Math.floor(calEl.scrollLeft / monthSlotWidth));
    const visibleMonth = this.calMonths[monthIdx];
    if (!visibleMonth) return;
    const targetDate = new Date(visibleMonth.year, visibleMonth.monthIndex, 1);
    let barIdx = 0;
    for (let i = 0; i < this.weeksChart.length; i++) {
      const ws = this.weeksChart[i].weekStart;
      if (ws && ws <= targetDate) barIdx = i;
      else if (ws && ws > targetDate) break;
    }
    const BAR_STEP = 33;
    const scrollTarget = Math.max(0, barIdx * BAR_STEP - 20);
    this.sessionsScroll.nativeElement.scrollLeft = scrollTarget;
    this.volumeScroll.nativeElement.scrollLeft = scrollTarget;
  }

  ngOnInit() {
    this.usersApi.listUsers().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: users => {
        this.users = users;
        this.selectedUserId = this.auth.loggedIn()
          ? this.auth.userId()
          : (users[0]?.id ?? null);
        this.cdr.markForCheck();
        this.applyPreset('3m');
      },
      error: () => this.applyPreset('3m'),
    });
  }

  onUserChange() { this.load(); }

  onProgressExChange() {
    this.updateProgressPoints(this.loadedWorkouts);
  }

  applyPreset(preset: RangePreset) {
    this.activePreset = preset;
    const today = new Date();
    // Format using local date parts (not toISOString, which converts to UTC
    // and can shift the 1st of the month back to the previous month's last day).
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    // Align ranges to full calendar months ending in the current month,
    // e.g. '1m' on any day in April shows only April, not a rolling 30 days.
    const setCalendarMonths = (n: number) => {
      this.dateFrom = fmt(new Date(today.getFullYear(), today.getMonth() - (n - 1), 1));
      this.dateTo = fmt(new Date(today.getFullYear(), today.getMonth() + 1, 0));
    };
    switch (preset) {
      case '1m': setCalendarMonths(1); break;
      case '3m': setCalendarMonths(3); break;
      case '6m': setCalendarMonths(6); break;
      case '1y': setCalendarMonths(12); break;
      case 'all': this.dateFrom = ''; this.dateTo = ''; break;
    }
    this.load();
  }

  onCustomDate() { this.activePreset = 'custom'; this.load(); }

  get formattedWeight(): string {
    if (this.totalWeightKg >= 1000000) return `${(this.totalWeightKg / 1000000).toFixed(1)}Mt`;
    if (this.totalWeightKg >= 1000) return `${(this.totalWeightKg / 1000).toFixed(1)}t`;
    return `${this.totalWeightKg} kg`;
  }

  weekBarPx(count: number): number { return count === 0 ? 2 : Math.max(4, Math.round((count / this.maxWeekCount) * 100)); }
  refLinePx(n: number): number { return 20 + Math.round((n / this.maxWeekCount) * 100); }
  yTickPx(n: number): number { return this.refLinePx(n) + 20; }
  volumeBarPx(vol: number): number { return vol === 0 ? 2 : Math.max(4, Math.round((vol / this.maxVolumeWeek) * 100)); }
  volBarRefPx(n: number): number { return 20 + Math.round((n / this.maxVolumeWeek) * 100); }
  volYTickPx(n: number): number { return this.volBarRefPx(n) + 20; }

  formatVol(vol: number): string {
    if (vol >= 1000000) return `${(vol / 1000000).toFixed(1)}Mt`;
    if (vol >= 1000) return `${(vol / 1000).toFixed(1)}t`;
    return `${Math.round(vol)} kg`;
  }

  dowBarPx(count: number): number { return count === 0 ? 2 : Math.max(4, Math.round((count / this.maxDowCount) * 100)); }
  top5BarPct(count: number): number { return this.top5Max === 0 ? 0 : Math.round((count / this.top5Max) * 100); }

  calDayCellClass(cell: CalDayCell): string {
    if (!cell.currentMonth) return 'cal-day other-month';
    if (!cell.inRange) return 'cal-day out-range';
    return cell.count > 0 ? 'cal-day has-workout' : 'cal-day';
  }

  calDayCellTitle(cell: CalDayCell): string {
    if (!cell.inRange || cell.count === 0) return cell.date;
    return `${cell.date}: ${cell.count} session${cell.count > 1 ? 's' : ''}`;
  }

  onCalDayClick(cell: CalDayCell) {
    if (!cell.inRange || cell.count === 0 || !cell.workoutIds.length) return;
    this.router.navigate(['/workouts'], { state: { scrollToWorkout: cell.workoutIds[0] } });
  }

  progressX(i: number): number { return this.PROG_LEFT + 20 + i * this.PROG_PT_W; }
  progressY(val: number): number {
    if (this.progressMaxY <= 0) return this.PROG_H;
    const usable = this.PROG_H - 16;
    return this.PROG_H - 8 - Math.round((val / this.progressMaxY) * usable);
  }
  progressSvgWidth(): number { return this.PROG_LEFT + 20 + Math.max(6, this.progressPoints.length) * this.PROG_PT_W + 20; }
  progressLine(key: 'maxWeight' | 'est1RM'): string {
    return this.progressPoints.map((p, i) => `${i === 0 ? 'M' : 'L'}${this.progressX(i)},${this.progressY(p[key])}`).join(' ');
  }
  progressYTicks(): { val: number; y: number }[] {
    return [0, 0.25, 0.5, 0.75, 1].map(f => { const val = Math.round(this.progressMaxY * f); return { val, y: this.progressY(val) }; });
  }
  showProgressXLabel(i: number): boolean {
    const every = Math.max(1, Math.ceil(this.progressPoints.length / 7));
    return i % every === 0 || i === this.progressPoints.length - 1;
  }
  formatProgressDate(date: string): string {
    const lang = this.translate.currentLang ?? 'en';
    const [y, m, d] = date.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(lang, { month: 'short', day: 'numeric' });
  }

  private load() {
    if (this.selectedUserId === null) return;
    this.loading = true;
    this.error = '';
    this.fetchAll(this.selectedUserId!).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: workouts => {
        this.applyStats(workouts);
        this.loading = false;
        this.cdr.markForCheck();
        this.scrollToEnd();
      },
      error: () => {
        this.error = this.translate.instant('DASHBOARD.LOAD_ERROR');
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  private fetchAll(userId: number) {
    const PAGE = 100;
    const df = this.dateFrom || undefined;
    const dt = this.dateTo || undefined;
    return this.workoutsApi.listWorkouts(userId, PAGE, 0, df, dt).pipe(
      expand((batch, index) =>
        batch.length === PAGE
          ? this.workoutsApi.listWorkouts(userId, PAGE, (index + 1) * PAGE, df, dt)
          : EMPTY
      ),
      reduce((acc: Workout[], batch: Workout[]) => [...acc, ...batch], [])
    );
  }

  private applyStats(workouts: Workout[]) {
    this.loadedWorkouts = workouts;
    const s = this.statsService.compute(workouts, this.dateFrom, this.dateTo);
    this.totalWorkouts = s.totalWorkouts;
    this.totalExercises = s.totalExercises;
    this.totalWeightKg = s.totalWeightKg;
    this.weeksChart = s.weeksChart;
    this.maxWeekCount = s.maxWeekCount;
    this.volumeWeeksChart = s.volumeWeeksChart;
    this.maxVolumeWeek = s.maxVolumeWeek;
    this.top5 = s.top5;
    this.top5Max = s.top5Max;
    this.dowChart = s.dowChart;
    this.maxDowCount = s.maxDowCount;
    this.calMonths = s.calMonths;
    this.aggregatedMuscles = s.aggregatedMuscles;
    this.muscleExercises = s.muscleExercises;
    this.strengthExercises = s.strengthExercises;
    if (!s.strengthExercises.includes(this.selectedProgressEx)) {
      this.selectedProgressEx = s.strengthExercises[0] ?? '';
    }
    this.updateProgressPoints(workouts);
  }

  private scrollToEnd() {
    setTimeout(() => {
      if (this.calGrid?.nativeElement) {
        this.calGrid.nativeElement.scrollLeft = this.calGrid.nativeElement.scrollWidth;
      }
      if (this.sessionsScroll?.nativeElement) {
        this.sessionsScroll.nativeElement.scrollLeft = this.sessionsScroll.nativeElement.scrollWidth;
      }
      if (this.volumeScroll?.nativeElement) {
        this.volumeScroll.nativeElement.scrollLeft = this.volumeScroll.nativeElement.scrollWidth;
      }
    });
  }

  private updateProgressPoints(workouts: Workout[]) {
    const { points, maxY } = this.statsService.computeProgressPoints(workouts, this.selectedProgressEx);
    this.progressPoints = points;
    this.progressMaxY = maxY;
  }
}
