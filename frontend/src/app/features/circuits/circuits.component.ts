import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ExercisesApiService } from '../../core/exercises-api.service';
import { CircuitsApiService } from '../../core/circuits-api.service';
import { CircuitCreate, CircuitOut, Exercise } from '../../core/models';
import { CircuitRow, ExerciseRow, blankCircuit, blankRow, defaultFields, moveCircuitRowDown, moveCircuitRowUp, rowToCreate } from '../workouts/add-workout/add-workout.component';

@Component({
  selector: 'app-circuits',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, FormsModule, TranslateModule],
  templateUrl: './circuits.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CircuitsComponent implements OnInit {
  circuits: CircuitOut[] = [];
  exercises: Exercise[] = [];

  loading = true;
  error = '';
  formLoadError = '';

  showForm = false;

  // create form (a saved circuit is always exactly one circuit)
  newCircuit: CircuitRow = blankCircuit();
  formSaving = false;
  formError = '';

  confirmDeleteId: number | null = null;

  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  constructor(
    private exercisesApi: ExercisesApiService,
    private circuitsApi: CircuitsApiService,
    private translate: TranslateService,
  ) {}

  ngOnInit() {
    this.exercisesApi.listAllExercises().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (ex) => { this.exercises = ex; this.cdr.markForCheck(); },
      error: () => { this.formLoadError = this.translate.instant('WORKOUT_FORM.LOAD_ERROR_EXERCISES'); this.cdr.markForCheck(); },
    });
    this.loadCircuits();
  }

  private loadCircuits() {
    this.loading = true;
    this.circuitsApi.listCircuits().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (c) => { this.circuits = c; this.loading = false; this.cdr.markForCheck(); },
      error: () => { this.error = this.translate.instant('CIRCUITS.LOAD_ERROR'); this.loading = false; this.cdr.markForCheck(); },
    });
  }

  formExerciseType(row: ExerciseRow): 'strength' | 'cardio' | null {
    if (!row.exercise_id) return null;
    return this.exercises.find(e => e.id === row.exercise_id)?.type ?? null;
  }

  defaultFields(row: ExerciseRow): string[] { return defaultFields(row, this.exercises); }
  isFieldVisible(row: ExerciseRow, field: string): boolean {
    return row.showAllFields || this.defaultFields(row).includes(field);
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
  }

  closeDropdown(row: ExerciseRow) { setTimeout(() => { row.dropdownOpen = false; }, 150); }

  addFormRow() { this.newCircuit.rows.push(blankRow()); }
  removeFormRow(i: number) { this.newCircuit.rows.splice(i, 1); }
  moveFormRowUp(i: number) { moveCircuitRowUp(this.newCircuit, i); }
  moveFormRowDown(i: number) { moveCircuitRowDown(this.newCircuit, i); }
  addFormSet(row: ExerciseRow) { row.sets.push({ ...row.sets[row.sets.length - 1] }); }
  removeFormSet(row: ExerciseRow, si: number) { row.sets.splice(si, 1); }

  saveCircuit() {
    this.formError = '';
    if (!this.newCircuit.name.trim()) { this.formError = this.translate.instant('CIRCUITS.ERR_NAME'); return; }
    if (this.newCircuit.rows.length === 0) { this.formError = this.translate.instant('WORKOUT_FORM.ERR_ADD_EXERCISE'); return; }
    for (let i = 0; i < this.newCircuit.rows.length; i++) {
      const r = this.newCircuit.rows[i];
      if (!r.exercise_id) { this.formError = this.translate.instant('WORKOUT_FORM.ERR_SELECT_EXERCISE', { n: i + 1 }); return; }
      if (r.sets.length === 0) { this.formError = this.translate.instant('WORKOUT_FORM.ERR_ADD_SET', { n: i + 1 }); return; }
    }

    const payload: CircuitCreate = {
      type: 'circuit',
      name: this.newCircuit.name.trim(),
      duration_minutes: this.newCircuit.duration_minutes,
      rounds: this.newCircuit.rounds,
      exercises: this.newCircuit.rows.map(rowToCreate) as CircuitCreate['exercises'],
    };

    this.formSaving = true;
    this.circuitsApi.createCircuit(payload).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (c) => {
        this.circuits = [c, ...this.circuits].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
        this.newCircuit = blankCircuit();
        this.formSaving = false;
        this.showForm = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.formError = err?.error?.detail ?? this.translate.instant('CIRCUITS.SAVE_ERROR');
        this.formSaving = false;
        this.cdr.markForCheck();
      },
    });
  }

  delete(id: number) { this.confirmDeleteId = id; }

  confirmDelete() {
    if (this.confirmDeleteId === null) return;
    const id = this.confirmDeleteId;
    this.confirmDeleteId = null;
    this.circuitsApi.deleteCircuit(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.circuits = this.circuits.filter(c => c.id !== id); this.cdr.markForCheck(); },
    });
  }
}
