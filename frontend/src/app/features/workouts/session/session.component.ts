import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnDestroy,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FormatDistancePipe } from '../../../core/format-distance.pipe';
import { FormatDurationPipe } from '../../../core/format-duration.pipe';
import { CircuitsApiService } from '../../../core/circuits-api.service';
import { ExercisesApiService } from '../../../core/exercises-api.service';
import { TemplatesApiService } from '../../../core/templates-api.service';
import { WorkoutsApiService } from '../../../core/workouts-api.service';
import {
  CircuitOut,
  Exercise,
  ExerciseSet,
  SessionAddCircuit,
  SessionAddExercise,
  SetCreate,
  Workout,
  WorkoutEntryOut,
  WorkoutExerciseOut,
  WorkoutTemplate,
} from '../../../core/models';

const SET_FIELDS: (keyof SetCreate)[] = ['reps', 'weight_kg', 'duration_s', 'distance_m', 'speed_kmh', 'difficulty'];

function toSetCreate(s: ExerciseSet | SetCreate): SetCreate {
  const out: SetCreate = {};
  for (const f of SET_FIELDS) out[f] = s[f] ?? null;
  return out;
}

function setsEqual(a: SetCreate, b: SetCreate): boolean {
  return SET_FIELDS.every(f => (a[f] ?? null) === (b[f] ?? null));
}

@Component({
  selector: 'app-session',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslateModule, FormatDurationPipe, FormatDistancePipe, NgTemplateOutlet],
  templateUrl: './session.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionComponent implements OnInit, OnDestroy {
  session: Workout | null = null;
  loading = true;
  starting = false;
  startError = '';
  startTemplateId: number | null = null;

  // per-set local edits (populated from DB values on load)
  setEdits = new Map<number, SetCreate>();
  // set IDs the user has checked off
  checkedSets = new Set<number>();
  // set IDs currently being saved on check
  savingSet = new Set<number>();
  // exercise ids whose full field set is expanded in the UI
  expandedFields = new Set<number>();

  // which entry (exercise or circuit) the user is focused on (null = auto: first undone)
  focusedEntryId: number | null = null;

  // circuit round-cursor: circuitId -> index of the member currently up
  circuitCursor = new Map<number, number>();
  // the round the user is about to log, per member exercise id
  roundInput = new Map<number, SetCreate>();
  // circuit ids currently posting a round
  roundSaving = new Set<number>();

  elapsedSeconds = 0;
  private timerRef?: ReturnType<typeof setInterval>;

  restCountdown = 0;
  restDuration = 90;
  private restRef?: ReturnType<typeof setInterval>;

  showPicker = false;
  pickerCircuitId: number | null = null;
  exercises: Exercise[] = [];
  templates: WorkoutTemplate[] = [];
  exerciseSearch = '';

  showCircuitForm = false;
  newCircuitName = '';
  newCircuitDuration: number | null = null;
  newCircuitRounds: number | null = null;

  savedCircuits: CircuitOut[] = [];
  insertCircuitSearch = '';
  insertCircuitDropdownOpen = false;
  insertingCircuit = false;

  finishing = false;
  confirmFinish = false;
  confirmDiscard = false;
  discarding = false;
  error = '';

  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  constructor(
    private workoutsApi: WorkoutsApiService,
    private exercisesApi: ExercisesApiService,
    private templatesApi: TemplatesApiService,
    private circuitsApi: CircuitsApiService,
    private router: Router,
    private translate: TranslateService,
  ) {}

  ngOnInit() {
    this.exercisesApi.listAllExercises().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (ex) => { this.exercises = ex; this.cdr.markForCheck(); },
      error: () => {},
    });
    this.templatesApi.listTemplates().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (t) => { this.templates = t; this.cdr.markForCheck(); },
      error: () => {},
    });
    this.circuitsApi.listCircuits().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (c) => { this.savedCircuits = c; this.cdr.markForCheck(); },
      error: () => {},
    });
    this.workoutsApi.getActiveSession().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (s) => {
        if (s) {
          this.session = s;
          this.initEdits(s);
          this.startClock(s);
        }
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.loading = false;
        this.error = this.translate.instant('SESSION.LOAD_ERROR');
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy() {
    this.stopClock();
    this.stopRest();
  }

  private allExercises(entries: WorkoutEntryOut[]): WorkoutExerciseOut[] {
    return entries.flatMap(e => e.type === 'circuit' ? e.exercises : [e]);
  }

  private initEdits(session: Workout) {
    for (const ex of this.allExercises(session.exercises)) {
      for (const set of ex.sets) {
        if (!this.setEdits.has(set.id)) this.setEdits.set(set.id, toSetCreate(set));
      }
    }
  }

  private startClock(session: Workout) {
    this.stopClock();
    if (session.started_at) {
      const start = new Date(session.started_at + 'Z').getTime();
      const tick = () => {
        this.elapsedSeconds = Math.max(0, Math.floor((Date.now() - start) / 1000));
        this.cdr.markForCheck();
      };
      tick();
      this.timerRef = setInterval(tick, 1000);
    }
  }

  private stopClock() {
    if (this.timerRef) { clearInterval(this.timerRef); this.timerRef = undefined; }
  }

  private stopRest() {
    if (this.restRef) { clearInterval(this.restRef); this.restRef = undefined; }
  }

  formatElapsed(seconds: number): string {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  // ── Entry / exercise state ──────────────────────────────────────

  isExerciseDone(ex: WorkoutExerciseOut): boolean {
    return ex.sets.length > 0 && ex.sets.every(s => this.checkedSets.has(s.id));
  }

  isEntryDone(entry: WorkoutEntryOut): boolean {
    // Circuits don't have a natural "done" state — rounds are logged freely
    // for the duration of the block, so they never auto-complete.
    if (entry.type === 'circuit') return false;
    return this.isExerciseDone(entry);
  }

  get activeEntry(): WorkoutEntryOut | null {
    if (!this.session?.exercises.length) return null;
    if (this.focusedEntryId !== null) {
      return this.session.exercises.find(e => e.id === this.focusedEntryId) ?? null;
    }
    return this.session.exercises.find(e => !this.isEntryDone(e)) ?? this.session.exercises[this.session.exercises.length - 1];
  }

  get otherEntries(): WorkoutEntryOut[] {
    const active = this.activeEntry;
    return this.session?.exercises.filter(e => e.id !== active?.id) ?? [];
  }

  doneSetCount(ex: WorkoutExerciseOut): number {
    return ex.sets.filter(s => this.checkedSets.has(s.id)).length;
  }

  // ── Field visibility (reps/weight vs duration/distance, expandable) ──

  private defaultFieldsFor(ex: WorkoutExerciseOut): (keyof SetCreate)[] {
    return ex.exercise.type === 'cardio' ? ['duration_s', 'distance_m'] : ['reps', 'weight_kg'];
  }

  isFieldVisible(ex: WorkoutExerciseOut, field: keyof SetCreate): boolean {
    return this.expandedFields.has(ex.id) || this.defaultFieldsFor(ex).includes(field);
  }

  toggleFields(exId: number) {
    if (this.expandedFields.has(exId)) this.expandedFields.delete(exId); else this.expandedFields.add(exId);
    this.cdr.markForCheck();
  }

  // ── Set editing ───────────────────────────────────────────────────

  editSet(setId: number, field: keyof SetCreate, value: number | null) {
    const e = this.setEdits.get(setId);
    if (e) e[field] = value;
  }

  // Editing a field on a set that's already checked off: save immediately
  // instead of waiting for a check action that has already happened.
  editCheckedSet(ex: WorkoutExerciseOut, set: ExerciseSet, field: keyof SetCreate, value: number | null) {
    this.editSet(set.id, field, value);
    if (!this.session || this.savingSet.has(set.id)) return;
    const edit = this.setEdits.get(set.id);
    if (!edit) return;
    this.savingSet.add(set.id);
    this.cdr.markForCheck();
    this.workoutsApi.updateSet(this.session.id, ex.id, set.id, edit)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          Object.assign(set, updated);
          this.savingSet.delete(set.id);
          this.cdr.markForCheck();
        },
        error: () => {
          this.savingSet.delete(set.id);
          this.error = this.translate.instant('SESSION.ERR_GENERIC');
          this.cdr.markForCheck();
        },
      });
  }

  getEdit(setId: number, field: keyof SetCreate): number | null {
    return this.setEdits.get(setId)?.[field] ?? null;
  }

  // ── Check/uncheck a set ─────────────────────────────────────────

  checkSet(entry: WorkoutEntryOut, ex: WorkoutExerciseOut, set: ExerciseSet) {
    if (this.savingSet.has(set.id) || this.checkedSets.has(set.id)) return;
    const edit = this.setEdits.get(set.id) ?? toSetCreate(set);
    const unchanged = setsEqual(edit, toSetCreate(set));

    const doCheck = () => {
      this.checkedSets.add(set.id);
      this.savingSet.delete(set.id);
      this.triggerRest();
      if (this.isEntryDone(entry) && this.focusedEntryId === entry.id) {
        this.focusedEntryId = null;
      }
      this.cdr.markForCheck();
    };

    if (unchanged || !this.session) {
      doCheck();
      return;
    }

    this.savingSet.add(set.id);
    this.cdr.markForCheck();
    this.workoutsApi.updateSet(this.session.id, ex.id, set.id, edit)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          Object.assign(set, updated);
          doCheck();
        },
        error: () => {
          this.savingSet.delete(set.id);
          this.error = this.translate.instant('SESSION.ERR_GENERIC');
          this.cdr.markForCheck();
        },
      });
  }

  uncheckSet(setId: number) {
    this.checkedSets.delete(setId);
    this.cdr.markForCheck();
  }

  focusEntry(entry: WorkoutEntryOut) {
    if (this.isEntryDone(entry)) return;
    this.focusedEntryId = entry.id === this.focusedEntryId ? null : entry.id;
    this.cdr.markForCheck();
  }

  // ── Rest timer ──────────────────────────────────────────────────

  private triggerRest() {
    this.stopRest();
    this.restCountdown = this.restDuration;
    this.restRef = setInterval(() => {
      this.restCountdown--;
      if (this.restCountdown <= 0) { this.stopRest(); this.restCountdown = 0; }
      this.cdr.markForCheck();
    }, 1000);
  }

  skipRest() {
    this.stopRest();
    this.restCountdown = 0;
    this.cdr.markForCheck();
  }

  // ── Start / finish / discard ────────────────────────────────────

  startSession() {
    this.starting = true;
    this.startError = '';
    this.workoutsApi.startSession(this.startTemplateId ?? undefined).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (s) => {
        this.session = s;
        this.initEdits(s);
        this.startClock(s);
        this.starting = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.starting = false;
        this.startError = err.status === 409
          ? this.translate.instant('SESSION.ERR_ALREADY_ACTIVE')
          : this.translate.instant('SESSION.ERR_START');
        this.cdr.markForCheck();
      },
    });
  }

  finishSession() {
    if (!this.session) return;
    this.finishing = true;
    this.workoutsApi.finishSession(this.session.id, Array.from(this.checkedSets))
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => { this.stopClock(); this.stopRest(); this.router.navigate(['/workouts']); },
        error: () => {
          this.finishing = false;
          this.error = this.translate.instant('SESSION.ERR_FINISH');
          this.cdr.markForCheck();
        },
      });
  }

  discardSession() {
    if (!this.session || this.discarding) return;
    this.discarding = true;
    this.workoutsApi.deleteWorkout(this.session.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.stopClock(); this.stopRest(); this.router.navigate(['/workouts']); },
      error: () => {
        this.discarding = false;
        this.confirmDiscard = false;
        this.error = this.translate.instant('SESSION.ERR_DISCARD');
        this.cdr.markForCheck();
      },
    });
  }

  // ── Add exercise / circuit ──────────────────────────────────────

  get filteredExercises(): Exercise[] {
    const q = this.exerciseSearch.toLowerCase();
    return q ? this.exercises.filter(e => e.name.toLowerCase().includes(q)) : this.exercises;
  }

  openPicker(circuitId: number | null) {
    this.pickerCircuitId = circuitId;
    this.showPicker = true;
  }

  addExercise(ex: Exercise) {
    if (!this.session) return;
    this.showPicker = false;
    this.exerciseSearch = '';

    const payload: SessionAddExercise = { exercise_id: ex.id, circuit_id: this.pickerCircuitId };

    this.workoutsApi.addSessionExercise(this.session.id, payload).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (newEx) => {
        if (this.pickerCircuitId !== null) {
          const circuit = this.session!.exercises.find(e => e.id === this.pickerCircuitId) as CircuitOut | undefined;
          circuit?.exercises.push(newEx);
        } else {
          this.session!.exercises.push(newEx);
        }
        for (const s of newEx.sets) this.setEdits.set(s.id, toSetCreate(s));
        this.focusedEntryId = this.pickerCircuitId ?? newEx.id;
        this.pickerCircuitId = null;
        this.cdr.markForCheck();
      },
      error: () => {
        this.error = this.translate.instant('SESSION.ERR_ADD_EXERCISE');
        this.cdr.markForCheck();
      },
    });
  }

  removeExercise(exId: number, circuitId: number | null = null) {
    if (!this.session) return;
    this.workoutsApi.removeSessionExercise(this.session.id, exId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        if (circuitId !== null) {
          const circuit = this.session!.exercises.find(e => e.id === circuitId) as CircuitOut | undefined;
          if (circuit?.type === 'circuit') circuit.exercises = circuit.exercises.filter(e => e.id !== exId);
        } else {
          this.session!.exercises = this.session!.exercises.filter(e => e.id !== exId);
        }
        if (this.focusedEntryId === exId) this.focusedEntryId = null;
        this.cdr.markForCheck();
      },
      error: () => {
        this.error = this.translate.instant('SESSION.ERR_GENERIC');
        this.cdr.markForCheck();
      },
    });
  }

  startCircuitForm() {
    this.showCircuitForm = true;
  }

  createCircuit() {
    if (!this.session) return;
    const payload: SessionAddCircuit = { name: this.newCircuitName || null, duration_minutes: this.newCircuitDuration, rounds: this.newCircuitRounds, exercise_ids: [] };
    this.workoutsApi.addSessionCircuit(this.session.id, payload).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (c) => {
        this.session!.exercises.push(c);
        this.focusedEntryId = c.id;
        this.showCircuitForm = false;
        this.newCircuitName = '';
        this.newCircuitDuration = null;
        this.newCircuitRounds = null;
        this.cdr.markForCheck();
      },
      error: () => {
        this.error = this.translate.instant('SESSION.ERR_GENERIC');
        this.cdr.markForCheck();
      },
    });
  }

  filteredSavedCircuits(): CircuitOut[] {
    const words = this.insertCircuitSearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!words.length) return this.savedCircuits;
    return this.savedCircuits.filter(c => (c.name ?? '').toLowerCase().includes(words.join(' ')));
  }

  closeInsertCircuitDropdown() { setTimeout(() => { this.insertCircuitDropdownOpen = false; }, 150); }

  insertSavedCircuit(c: CircuitOut) {
    if (!this.session || this.insertingCircuit) return;
    this.insertCircuitDropdownOpen = false;
    this.insertCircuitSearch = '';
    this.insertingCircuit = true;
    this.cdr.markForCheck();
    const payload: SessionAddCircuit = {
      name: c.name,
      duration_minutes: c.duration_minutes,
      rounds: c.rounds,
      exercise_ids: c.exercises.map(ex => ex.exercise.id),
    };
    this.workoutsApi.addSessionCircuit(this.session.id, payload).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (created) => {
        this.session!.exercises.push(created);
        this.focusedEntryId = created.id;
        this.showCircuitForm = false;
        this.insertingCircuit = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.insertingCircuit = false;
        this.error = this.translate.instant('SESSION.ERR_GENERIC');
        this.cdr.markForCheck();
      },
    });
  }

  removeCircuit(circuitId: number) {
    if (!this.session) return;
    this.workoutsApi.removeSessionCircuit(this.session.id, circuitId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.session!.exercises = this.session!.exercises.filter(e => e.id !== circuitId);
        if (this.focusedEntryId === circuitId) this.focusedEntryId = null;
        this.cdr.markForCheck();
      },
      error: () => {
        this.error = this.translate.instant('SESSION.ERR_GENERIC');
        this.cdr.markForCheck();
      },
    });
  }

  addExtraSet(ex: WorkoutExerciseOut) {
    if (!this.session) return;
    const last = ex.sets.at(-1);
    const payload: SetCreate = last ? toSetCreate(last) : { reps: 10, weight_kg: 0 };
    this.workoutsApi.addSet(this.session.id, ex.id, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          ex.sets.push(s);
          this.setEdits.set(s.id, toSetCreate(s));
          this.cdr.markForCheck();
        },
        error: () => {
          this.error = this.translate.instant('SESSION.ERR_GENERIC');
          this.cdr.markForCheck();
        },
      });
  }

  removeSet(ex: WorkoutExerciseOut, setId: number) {
    if (!this.session) return;
    this.workoutsApi.removeSet(this.session.id, ex.id, setId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          ex.sets = ex.sets.filter(s => s.id !== setId);
          this.checkedSets.delete(setId);
          this.setEdits.delete(setId);
          this.cdr.markForCheck();
        },
        error: () => {
          this.error = this.translate.instant('SESSION.ERR_GENERIC');
          this.cdr.markForCheck();
        },
      });
  }

  get allDone(): boolean {
    const standalone = this.session?.exercises.filter(e => e.type === 'exercise') ?? [];
    return standalone.length > 0 && standalone.every(e => this.isEntryDone(e));
  }

  // ── Circuit round-cursor ─────────────────────────────────────────

  circuitRoundsCompleted(circuit: CircuitOut): number {
    if (!circuit.exercises.length) return 0;
    return Math.min(...circuit.exercises.map(ex => ex.sets.length));
  }

  currentMember(circuit: CircuitOut): WorkoutExerciseOut | null {
    if (!circuit.exercises.length) return null;
    const idx = (this.circuitCursor.get(circuit.id) ?? 0) % circuit.exercises.length;
    return circuit.exercises[idx];
  }

  isCurrentMember(circuit: CircuitOut, ex: WorkoutExerciseOut): boolean {
    return this.currentMember(circuit)?.id === ex.id;
  }

  private ensureRoundInput(ex: WorkoutExerciseOut): SetCreate {
    if (!this.roundInput.has(ex.id)) {
      const last = ex.sets.at(-1);
      this.roundInput.set(ex.id, last ? toSetCreate(last) : (ex.exercise.type === 'cardio' ? { duration_s: 30 } : { reps: 10 }));
    }
    return this.roundInput.get(ex.id)!;
  }

  getRoundInput(ex: WorkoutExerciseOut, field: keyof SetCreate): number | null {
    return this.ensureRoundInput(ex)[field] ?? null;
  }

  editRoundInput(ex: WorkoutExerciseOut, field: keyof SetCreate, value: number | null) {
    this.ensureRoundInput(ex)[field] = value;
  }

  jumpToMember(circuit: CircuitOut, idx: number) {
    this.circuitCursor.set(circuit.id, idx);
    this.cdr.markForCheck();
  }

  logRoundAndAdvance(circuit: CircuitOut, ex: WorkoutExerciseOut) {
    if (!this.session || this.roundSaving.has(circuit.id)) return;
    const payload = toSetCreate(this.ensureRoundInput(ex));
    this.roundSaving.add(circuit.id);
    this.cdr.markForCheck();
    this.workoutsApi.addSet(this.session.id, ex.id, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          ex.sets.push(s);
          this.checkedSets.add(s.id);
          this.roundInput.delete(ex.id);
          this.roundSaving.delete(circuit.id);
          const idx = this.circuitCursor.get(circuit.id) ?? 0;
          this.circuitCursor.set(circuit.id, (idx + 1) % circuit.exercises.length);
          this.cdr.markForCheck();
        },
        error: () => {
          this.roundSaving.delete(circuit.id);
          this.error = this.translate.instant('SESSION.ERR_GENERIC');
          this.cdr.markForCheck();
        },
      });
  }
}
