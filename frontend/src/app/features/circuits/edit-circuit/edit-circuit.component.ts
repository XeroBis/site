import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ExercisesApiService } from '../../../core/exercises-api.service';
import { CircuitsApiService } from '../../../core/circuits-api.service';
import { CircuitCreate, Exercise, SetCreate } from '../../../core/models';
import { CircuitRow, ExerciseRow, blankRow, defaultFields, moveCircuitRowDown, moveCircuitRowUp, rowToCreate } from '../../workouts/add-workout/add-workout.component';

@Component({
  selector: 'app-edit-circuit',
  standalone: true,
  imports: [FormsModule, TranslateModule],
  templateUrl: './edit-circuit.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditCircuitComponent implements OnInit {
  id = 0;
  exercises: Exercise[] = [];
  circuit: CircuitRow = { kind: 'circuit', name: '', duration_minutes: null, rounds: null, rows: [] };

  loading = true;
  loadError = '';
  saving = false;
  saveError = '';

  private cdr = inject(ChangeDetectorRef);

  constructor(
    private route: ActivatedRoute,
    private exercisesApi: ExercisesApiService,
    private circuitsApi: CircuitsApiService,
    private router: Router,
    private translate: TranslateService,
  ) {}

  ngOnInit() {
    this.id = Number(this.route.snapshot.paramMap.get('id'));

    this.exercisesApi.listAllExercises().subscribe({
      next: (ex) => { this.exercises = ex; this.cdr.markForCheck(); },
      error: () => { this.loadError = this.translate.instant('WORKOUT_FORM.LOAD_ERROR_EXERCISES'); this.cdr.markForCheck(); },
    });

    this.circuitsApi.getCircuit(this.id).subscribe({
      next: (c) => {
        this.circuit = {
          kind: 'circuit',
          name: c.name ?? '',
          duration_minutes: c.duration_minutes,
          rounds: c.rounds,
          rows: c.exercises.map(ex => this.rowFromExerciseOut(ex.exercise_id, ex.sets)),
        };
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => { this.loadError = this.translate.instant('CIRCUITS.LOAD_ERROR_SINGLE'); this.loading = false; this.cdr.markForCheck(); },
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

  exerciseType(row: ExerciseRow): 'strength' | 'cardio' | null {
    return this.exercises.find(e => e.id === row.exercise_id)?.type ?? null;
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

  defaultFields(row: ExerciseRow): string[] { return defaultFields(row, this.exercises); }
  isFieldVisible(row: ExerciseRow, field: string): boolean {
    return row.showAllFields || this.defaultFields(row).includes(field);
  }

  addRow() { this.circuit.rows.push(blankRow()); }
  removeRow(i: number) { this.circuit.rows.splice(i, 1); }
  moveRowUp(i: number) { moveCircuitRowUp(this.circuit, i); }
  moveRowDown(i: number) { moveCircuitRowDown(this.circuit, i); }
  addSet(row: ExerciseRow) { row.sets.push({ ...row.sets[row.sets.length - 1] }); }
  removeSet(row: ExerciseRow, si: number) { row.sets.splice(si, 1); }

  cancel() { this.router.navigate(['/circuits']); }

  save() {
    this.saveError = '';
    if (!this.circuit.name.trim()) { this.saveError = this.translate.instant('CIRCUITS.ERR_NAME'); return; }
    if (this.circuit.rows.length === 0) { this.saveError = this.translate.instant('WORKOUT_FORM.ERR_ADD_EXERCISE'); return; }

    for (let i = 0; i < this.circuit.rows.length; i++) {
      const r = this.circuit.rows[i];
      if (!r.exercise_id) { this.saveError = this.translate.instant('WORKOUT_FORM.ERR_SELECT_EXERCISE', { n: i + 1 }); return; }
      if (r.sets.length === 0) { this.saveError = this.translate.instant('WORKOUT_FORM.ERR_ADD_SET', { n: i + 1 }); return; }
    }

    const payload: CircuitCreate = {
      type: 'circuit',
      name: this.circuit.name.trim(),
      duration_minutes: this.circuit.duration_minutes,
      rounds: this.circuit.rounds,
      exercises: this.circuit.rows.map(rowToCreate) as CircuitCreate['exercises'],
    };

    this.saving = true;
    this.circuitsApi.updateCircuit(this.id, payload).subscribe({
      next: () => this.router.navigate(['/circuits']),
      error: (err) => { this.saveError = err?.error?.detail ?? this.translate.instant('WORKOUT_FORM.ERR_SAVE_GENERIC'); this.saving = false; this.cdr.markForCheck(); },
    });
  }
}
