import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';

import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ExercisesApiService } from '../../../core/exercises-api.service';
import { MuscleCreate } from '../../../core/models';
import { MuscleSelectorComponent } from '../../../shared/muscle-selector/muscle-selector.component';
import { EquipmentSelectorComponent } from '../../../shared/equipment-selector/equipment-selector.component';

@Component({
  selector: 'app-edit-exercise',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslateModule, MuscleSelectorComponent, EquipmentSelectorComponent],
  templateUrl: './edit-exercise.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditExerciseComponent implements OnInit {
  id = 0;
  name = '';
  type: 'strength' | 'cardio' = 'strength';
  selectedMuscles: MuscleCreate[] = [];
  selectedEquipments: string[] = [];

  loading = true;
  loadError = '';
  saving = false;
  saveError = '';

  private cdr = inject(ChangeDetectorRef);

  constructor(private route: ActivatedRoute, private api: ExercisesApiService, private router: Router, private translate: TranslateService) {}

  ngOnInit() {
    this.id = Number(this.route.snapshot.paramMap.get('id'));
    this.api.getExercise(this.id).subscribe({
      next: (ex) => {
        this.name = ex.name;
        this.type = ex.type;
        this.selectedMuscles = ex.muscles.map(m => ({ name: m.name, intensity: m.intensity }));
        this.selectedEquipments = (ex.equipments ?? []).map(e => e.name);
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => { this.loadError = this.translate.instant('EDIT_EXERCISE.LOAD_ERROR'); this.loading = false; this.cdr.markForCheck(); },
    });
  }

  save() {
    const name = this.name.trim();
    if (!name) { this.saveError = this.translate.instant('EDIT_EXERCISE.SAVE_ERROR_NAME'); return; }

    this.saving = true;
    this.saveError = '';

    this.api.updateExercise(this.id, { name, type: this.type, muscles: this.selectedMuscles, equipments: this.selectedEquipments }).subscribe({
      next: () => this.router.navigate(['/exercises']),
      error: (err) => { this.saveError = err?.error?.detail ?? this.translate.instant('EDIT_EXERCISE.SAVE_ERROR_FAIL'); this.saving = false; this.cdr.markForCheck(); },
    });
  }
}
