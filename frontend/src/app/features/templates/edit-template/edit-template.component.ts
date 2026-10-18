import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ExercisesApiService } from '../../../core/exercises-api.service';
import { TemplatesApiService } from '../../../core/templates-api.service';
import { Exercise, SetCreate, WorkoutEntryCreate } from '../../../core/models';
import { CircuitRow, ExerciseRow, Row, blankCircuit, blankRow, defaultFields, moveCircuitRowDown, moveCircuitRowUp, moveRowDown, moveRowUp, rowToCreate } from '../../workouts/add-workout/add-workout.component';

@Component({
  selector: 'app-edit-template',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslateModule, NgTemplateOutlet],
  templateUrl: './edit-template.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditTemplateComponent implements OnInit {
  id = 0;
  exercises: Exercise[] = [];
  name = '';
  rows: Row[] = [];

  loading = true;
  loadError = '';
  saving = false;
  saveError = '';

  private cdr = inject(ChangeDetectorRef);

  constructor(
    private route: ActivatedRoute,
    private exercisesApi: ExercisesApiService,
    private templatesApi: TemplatesApiService,
    private router: Router,
    private translate: TranslateService,
  ) {}

  ngOnInit() {
    this.id = Number(this.route.snapshot.paramMap.get('id'));

    this.exercisesApi.listAllExercises().subscribe({
      next: (ex) => { this.exercises = ex; this.cdr.markForCheck(); },
      error: () => { this.loadError = this.translate.instant('WORKOUT_FORM.LOAD_ERROR_EXERCISES'); this.cdr.markForCheck(); },
    });

    this.templatesApi.getTemplate(this.id).subscribe({
      next: (t) => {
        this.name = t.name;
        this.rows = t.exercises.map(entry => {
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
      error: () => { this.loadError = this.translate.instant('TEMPLATES.LOAD_ERROR_SINGLE'); this.loading = false; this.cdr.markForCheck(); },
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

  defaultFields(row: ExerciseRow): string[] { return defaultFields(row, this.exercises); }
  isFieldVisible(row: ExerciseRow, field: string): boolean {
    return row.showAllFields || this.defaultFields(row).includes(field);
  }

  addRow() { this.rows.push(blankRow()); }
  addCircuit() { this.rows.push(blankCircuit()); }
  removeRow(i: number) { this.rows.splice(i, 1); }
  moveRowUp(i: number) { this.rows = moveRowUp(this.rows, i); }
  moveRowDown(i: number) { this.rows = moveRowDown(this.rows, i); }
  addCircuitRow(circuit: CircuitRow) { circuit.rows.push(blankRow()); }
  removeCircuitRow(circuit: CircuitRow, i: number) { circuit.rows.splice(i, 1); }
  moveCircuitRowUp(circuit: CircuitRow, i: number) { moveCircuitRowUp(circuit, i); }
  moveCircuitRowDown(circuit: CircuitRow, i: number) { moveCircuitRowDown(circuit, i); }
  addSet(row: ExerciseRow) { row.sets.push({ ...row.sets[row.sets.length - 1] }); }
  removeSet(row: ExerciseRow, si: number) { row.sets.splice(si, 1); }

  save() {
    this.saveError = '';
    if (!this.name.trim()) { this.saveError = this.translate.instant('TEMPLATES.ERR_NAME'); return; }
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
    this.templatesApi.updateTemplate(this.id, { name: this.name.trim(), exercises: exercisePayloads }).subscribe({
      next: () => this.router.navigate(['/templates']),
      error: (err) => { this.saveError = err?.error?.detail ?? this.translate.instant('WORKOUT_FORM.ERR_SAVE_GENERIC'); this.saving = false; this.cdr.markForCheck(); },
    });
  }
}
