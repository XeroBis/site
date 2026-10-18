import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ExercisesApiService } from '../../../core/exercises-api.service';
import { WorkoutsApiService } from '../../../core/workouts-api.service';
import { CircuitsApiService } from '../../../core/circuits-api.service';
import { CircuitOut, Exercise, SetCreate, WorkoutEntryCreate } from '../../../core/models';
import { CircuitRow, ExerciseRow, Row, blankCircuit, blankRow, defaultFields, moveCircuitRowDown, moveCircuitRowUp, rowToCreate, savedCircuitToRow } from '../add-workout/add-workout.component';

@Component({
  selector: 'app-edit-workout',
  standalone: true,
  imports: [FormsModule, TranslateModule, NgTemplateOutlet],
  templateUrl: './edit-workout.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditWorkoutComponent implements OnInit {
  id = 0;
  exercises: Exercise[] = [];
  savedCircuits: CircuitOut[] = [];
  date = '';
  duration_minutes = 60;
  rows: Row[] = [];
  loading = true;
  loadError = '';
  saving = false;
  saveError = '';

  insertCircuitSearch = '';
  insertCircuitDropdownOpen = false;

  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  constructor(
    private route: ActivatedRoute,
    private exercisesApi: ExercisesApiService,
    private workoutsApi: WorkoutsApiService,
    private circuitsApi: CircuitsApiService,
    private router: Router,
    private translate: TranslateService,
  ) {}

  ngOnInit() {
    this.id = Number(this.route.snapshot.paramMap.get('id'));

    this.exercisesApi.listAllExercises().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (ex) => { this.exercises = ex; this.cdr.markForCheck(); },
      error: () => { this.loadError = this.translate.instant('WORKOUT_FORM.LOAD_ERROR_EXERCISES'); this.cdr.markForCheck(); },
    });

    this.circuitsApi.listCircuits().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (c) => { this.savedCircuits = c; this.cdr.markForCheck(); },
      error: () => {},
    });

    this.workoutsApi.getWorkout(this.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (w) => {
        this.date = w.date!;
        this.duration_minutes = w.duration_minutes!;
        this.rows = w.exercises.map(entry => {
          if (entry.type === 'circuit') {
            return {
              kind: 'circuit',
              name: entry.name ?? '',
              duration_minutes: entry.duration_minutes,
              rounds: entry.rounds,
              rows: entry.exercises.map(ex => this.rowFromExerciseOut(ex.exercise_id, ex.sets)),
            } as CircuitRow;
          }
          return this.rowFromExerciseOut(entry.exercise_id, entry.sets);
        });
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => { this.loadError = this.translate.instant('WORKOUT_FORM.LOAD_ERROR_WORKOUT'); this.loading = false; this.cdr.markForCheck(); },
    });
  }

  private rowFromExerciseOut(exercise_id: number, sets: SetCreate[]): ExerciseRow {
    return {
      kind: 'exercise',
      exercise_id,
      search: this.exercises.find(e => e.id === exercise_id)?.name ?? '',
      dropdownOpen: false,
      sets: sets.length ? sets.map(s => ({ ...s })) : [{}],
      showAllFields: false,
    };
  }

  filteredExercises(row: ExerciseRow): Exercise[] {
    const words = row.search.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!words.length) return this.exercises;
    return this.exercises.filter(e => {
      const haystack = [e.name, ...e.muscles.map(m => m.name)].join(' ').toLowerCase();
      return words.every(w => haystack.includes(w));
    });
  }
  selectExercise(row: ExerciseRow, ex: Exercise) {
    row.exercise_id = ex.id;
    row.search = ex.name;
    row.dropdownOpen = false;
    row.sets = [ex.type === 'cardio' ? { duration_s: 60 } : { reps: 10, weight_kg: 0 }];
  }
  closeDropdown(row: ExerciseRow) {
    setTimeout(() => { row.dropdownOpen = false; }, 150);
  }

  exerciseType(row: ExerciseRow): 'strength' | 'cardio' | null {
    return this.exercises.find(e => e.id === row.exercise_id)?.type ?? null;
  }

  defaultFields(row: ExerciseRow): string[] { return defaultFields(row, this.exercises); }
  isFieldVisible(row: ExerciseRow, field: string): boolean {
    return row.showAllFields || this.defaultFields(row).includes(field);
  }

  addRow() { this.rows.push(blankRow()); }
  addCircuit() { this.rows.push(blankCircuit()); }
  removeRow(i: number) { this.rows.splice(i, 1); }
  moveRowUp(i: number) { if (i > 0) { [this.rows[i - 1], this.rows[i]] = [this.rows[i], this.rows[i - 1]]; this.rows = [...this.rows]; } }
  moveRowDown(i: number) { if (i < this.rows.length - 1) { [this.rows[i], this.rows[i + 1]] = [this.rows[i + 1], this.rows[i]]; this.rows = [...this.rows]; } }

  addCircuitRow(circuit: CircuitRow) { circuit.rows.push(blankRow()); }
  removeCircuitRow(circuit: CircuitRow, i: number) { circuit.rows.splice(i, 1); }
  moveCircuitRowUp(circuit: CircuitRow, i: number) { moveCircuitRowUp(circuit, i); }
  moveCircuitRowDown(circuit: CircuitRow, i: number) { moveCircuitRowDown(circuit, i); }

  filteredSavedCircuits(): CircuitOut[] {
    const words = this.insertCircuitSearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!words.length) return this.savedCircuits;
    return this.savedCircuits.filter(c => (c.name ?? '').toLowerCase().includes(words.join(' ')));
  }

  insertSavedCircuit(c: CircuitOut) {
    this.rows.push(savedCircuitToRow(c, this.exercises));
    this.insertCircuitDropdownOpen = false;
    this.insertCircuitSearch = '';
  }

  closeInsertCircuitDropdown() { setTimeout(() => { this.insertCircuitDropdownOpen = false; }, 150); }

  addSet(row: ExerciseRow) { row.sets.push({ ...row.sets[row.sets.length - 1] }); }
  removeSet(row: ExerciseRow, si: number) { row.sets.splice(si, 1); }

  cancel() { this.router.navigate(['/workouts'], { state: { scrollToWorkout: this.id } }); }

  save() {
    this.saveError = '';
    if (!this.date) { this.saveError = this.translate.instant('WORKOUT_FORM.ERR_DATE'); return; }
    if (this.duration_minutes < 1) { this.saveError = this.translate.instant('WORKOUT_FORM.ERR_DURATION'); return; }
    if (this.rows.length === 0) { this.saveError = this.translate.instant('WORKOUT_FORM.ERR_ADD_EXERCISE'); return; }

    const exerciseRows = this.rows.flatMap(r => r.kind === 'circuit' ? r.rows : [r]);
    for (let i = 0; i < exerciseRows.length; i++) {
      const r = exerciseRows[i];
      if (!r.exercise_id) { this.saveError = this.translate.instant('WORKOUT_FORM.ERR_SELECT_EXERCISE', { n: i + 1 }); return; }
      if (r.sets.length === 0) { this.saveError = this.translate.instant('WORKOUT_FORM.ERR_ADD_SET', { n: i + 1 }); return; }
    }

    const exercisePayloads: WorkoutEntryCreate[] = this.rows.map(r => {
      if (r.kind === 'circuit') {
        return { type: 'circuit', name: r.name || null, duration_minutes: r.duration_minutes, rounds: r.rounds, exercises: r.rows.map(rowToCreate) as { type: 'exercise'; exercise_id: number; sets: SetCreate[] }[] };
      }
      return rowToCreate(r);
    });

    this.saving = true;
    this.workoutsApi.updateWorkout(this.id, { date: this.date, duration_minutes: this.duration_minutes, exercises: exercisePayloads }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.router.navigate(['/workouts'], { state: { scrollToWorkout: this.id } }),
      error: (err) => { this.saveError = err?.error?.detail ?? this.translate.instant('WORKOUT_FORM.ERR_SAVE_GENERIC'); this.saving = false; this.cdr.markForCheck(); },
    });
  }
}
