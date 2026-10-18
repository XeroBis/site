import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ExercisesApiService } from '../../../core/exercises-api.service';
import { TemplatesApiService } from '../../../core/templates-api.service';
import { WorkoutsApiService } from '../../../core/workouts-api.service';
import { CircuitsApiService } from '../../../core/circuits-api.service';
import { CircuitOut, Exercise, SetCreate, WorkoutEntryCreate, WorkoutTemplate } from '../../../core/models';

export interface ExerciseRow {
  kind: 'exercise';
  exercise_id: number | null;
  search: string;
  dropdownOpen: boolean;
  sets: SetCreate[];
  showAllFields: boolean;
}

export interface CircuitRow {
  kind: 'circuit';
  name: string;
  duration_minutes: number | null;
  rounds: number | null;
  rows: ExerciseRow[];
}

export type Row = ExerciseRow | CircuitRow;

export function blankRow(): ExerciseRow {
  return { kind: 'exercise', exercise_id: null, search: '', dropdownOpen: false, sets: [{}], showAllFields: false };
}

export function blankCircuit(): CircuitRow {
  return { kind: 'circuit', name: '', duration_minutes: null, rounds: null, rows: [blankRow()] };
}

export function defaultFields(row: ExerciseRow, exercises: Exercise[]): string[] {
  const type = exercises.find(e => e.id === row.exercise_id)?.type;
  return type === 'cardio' ? ['duration_s', 'distance_m'] : ['reps', 'weight_kg'];
}

export function rowToCreate(row: ExerciseRow): WorkoutEntryCreate {
  return { type: 'exercise', exercise_id: row.exercise_id!, sets: row.sets };
}

export function moveRowUp(rows: Row[], i: number): Row[] {
  if (i > 0) { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; return [...rows]; }
  return rows;
}

export function moveRowDown(rows: Row[], i: number): Row[] {
  if (i < rows.length - 1) { [rows[i], rows[i + 1]] = [rows[i + 1], rows[i]]; return [...rows]; }
  return rows;
}

export function moveCircuitRowUp(circuit: CircuitRow, i: number): void {
  if (i > 0) { [circuit.rows[i - 1], circuit.rows[i]] = [circuit.rows[i], circuit.rows[i - 1]]; circuit.rows = [...circuit.rows]; }
}

export function moveCircuitRowDown(circuit: CircuitRow, i: number): void {
  if (i < circuit.rows.length - 1) { [circuit.rows[i], circuit.rows[i + 1]] = [circuit.rows[i + 1], circuit.rows[i]]; circuit.rows = [...circuit.rows]; }
}

export function savedCircuitToRow(c: CircuitOut, exercises: Exercise[]): CircuitRow {
  return {
    kind: 'circuit',
    name: c.name ?? '',
    duration_minutes: c.duration_minutes,
    rounds: c.rounds,
    rows: c.exercises.map(ex => ({
      kind: 'exercise',
      exercise_id: ex.exercise_id,
      search: exercises.find(e => e.id === ex.exercise_id)?.name ?? ex.exercise.name,
      dropdownOpen: false,
      sets: ex.sets.length ? ex.sets.map(s => ({ ...s })) : [{}],
      showAllFields: false,
    })),
  };
}

@Component({
  selector: 'app-add-workout',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslateModule, NgTemplateOutlet],
  templateUrl: './add-workout.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddWorkoutComponent implements OnInit {
  exercises: Exercise[] = [];
  templates: WorkoutTemplate[] = [];
  savedCircuits: CircuitOut[] = [];
  date = new Date().toISOString().slice(0, 10);
  duration_minutes = 60;
  rows: Row[] = [blankRow()];
  selectedTemplateId: number | null = null;

  insertCircuitSearch = '';
  insertCircuitDropdownOpen = false;

  loadError = '';
  saving = false;
  saveError = '';

  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  constructor(
    private exercisesApi: ExercisesApiService,
    private templatesApi: TemplatesApiService,
    private workoutsApi: WorkoutsApiService,
    private circuitsApi: CircuitsApiService,
    private router: Router,
    private translate: TranslateService,
  ) {}

  ngOnInit() {
    this.exercisesApi.listAllExercises().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (ex) => { this.exercises = ex; this.cdr.markForCheck(); },
      error: () => { this.loadError = this.translate.instant('WORKOUT_FORM.LOAD_ERROR_EXERCISES'); this.cdr.markForCheck(); },
    });
    this.templatesApi.listTemplates().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (t) => { this.templates = t; this.cdr.markForCheck(); },
      error: () => {},
    });
    this.circuitsApi.listCircuits().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (c) => { this.savedCircuits = c; this.cdr.markForCheck(); },
      error: () => {},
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

  onTemplateChange() {
    const template = this.templates.find(t => t.id === this.selectedTemplateId);
    if (!template) { this.rows = [blankRow()]; return; }
    this.rows = template.exercises.map(entry => {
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

  closeDropdown(row: ExerciseRow) { setTimeout(() => { row.dropdownOpen = false; }, 150); }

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
    if (this.rows.length === 1 && this.rows[0].kind === 'exercise' && !this.rows[0].exercise_id) {
      this.rows = [savedCircuitToRow(c, this.exercises)];
    } else {
      this.rows.push(savedCircuitToRow(c, this.exercises));
    }
    this.insertCircuitDropdownOpen = false;
    this.insertCircuitSearch = '';
  }

  closeInsertCircuitDropdown() { setTimeout(() => { this.insertCircuitDropdownOpen = false; }, 150); }

  addSet(row: ExerciseRow) { row.sets.push({ ...row.sets[row.sets.length - 1] }); }
  removeSet(row: ExerciseRow, si: number) { row.sets.splice(si, 1); }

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

    const exercises: WorkoutEntryCreate[] = this.rows.map(r => {
      if (r.kind === 'circuit') {
        return { type: 'circuit', name: r.name || null, duration_minutes: r.duration_minutes, rounds: r.rounds, exercises: r.rows.map(rowToCreate) as { type: 'exercise'; exercise_id: number; sets: SetCreate[] }[] };
      }
      return rowToCreate(r);
    });

    this.saving = true;
    this.workoutsApi.createWorkout({ date: this.date, duration_minutes: this.duration_minutes, exercises }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.router.navigate(['/workouts']);
      },
      error: (err) => {
        this.saveError = err?.error?.detail ?? this.translate.instant('WORKOUT_FORM.ERR_SAVE');
        this.saving = false;
        this.cdr.markForCheck();
      },
    });
  }
}
