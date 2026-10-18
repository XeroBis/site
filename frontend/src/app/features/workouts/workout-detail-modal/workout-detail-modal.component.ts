import { ChangeDetectionStrategy, Component, EventEmitter, HostListener, Input, OnChanges, Output } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { Equipment, MuscleCreate, Workout, WorkoutExerciseOut } from '../../../core/models';
import { MuscleSelectorComponent } from '../../../shared/muscle-selector/muscle-selector.component';

function flatExercises(w: Workout): WorkoutExerciseOut[] {
  return w.exercises.flatMap(entry => entry.type === 'circuit' ? entry.exercises : [entry]);
}

interface MuscleDetail {
  name: string;
  aggregatedIntensity: number;
  intensityCounts: { intensity: number; count: number }[];
}

@Component({
  selector: 'app-workout-detail-modal',
  standalone: true,
  imports: [TranslateModule, MuscleSelectorComponent],
  templateUrl: './workout-detail-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutDetailModalComponent implements OnChanges {
  @Input() workout!: Workout;
  @Output() readonly closed = new EventEmitter<void>();

  selectedExerciseIds = new Set<number>();

  ngOnChanges() {
    this.selectedExerciseIds = new Set(flatExercises(this.workout).map(ex => ex.id));
  }

  flatExercises(): WorkoutExerciseOut[] { return flatExercises(this.workout); }

  toggleExercise(id: number) {
    if (this.selectedExerciseIds.has(id)) this.selectedExerciseIds.delete(id);
    else this.selectedExerciseIds.add(id);
    this.selectedExerciseIds = new Set(this.selectedExerciseIds);
  }

  isSelected(id: number): boolean { return this.selectedExerciseIds.has(id); }

  dots(intensity: number): number[] {
    return [1, 2, 3].map(i => (i <= intensity ? 1 : 0));
  }

  get muscleDetails(): MuscleDetail[] {
    const totals = new Map<string, number>();
    const byIntensity = new Map<string, Map<number, number>>();
    for (const ex of flatExercises(this.workout)) {
      if (!this.selectedExerciseIds.has(ex.id)) continue;
      for (const m of ex.exercise.muscles) {
        totals.set(m.name, (totals.get(m.name) ?? 0) + m.intensity);
        if (!byIntensity.has(m.name)) byIntensity.set(m.name, new Map());
        const ic = byIntensity.get(m.name)!;
        ic.set(m.intensity, (ic.get(m.intensity) ?? 0) + 1);
      }
    }
    return Array.from(totals.entries())
      .map(([name, sum]) => ({
        name,
        aggregatedIntensity: Math.min(sum, 3),
        intensityCounts: Array.from(byIntensity.get(name)!.entries())
          .map(([intensity, count]) => ({ intensity, count }))
          .sort((a, b) => b.intensity - a.intensity),
      }))
      .filter(m => m.aggregatedIntensity > 0)
      .sort((a, b) => {
        const maxA = a.intensityCounts[0].intensity;
        const maxB = b.intensityCounts[0].intensity;
        if (maxB !== maxA) return maxB - maxA;
        const mapA = new Map(a.intensityCounts.map(ic => [ic.intensity, ic.count]));
        const mapB = new Map(b.intensityCounts.map(ic => [ic.intensity, ic.count]));
        for (let i = maxA; i >= 1; i--) {
          const diff = (mapB.get(i) ?? 0) - (mapA.get(i) ?? 0);
          if (diff !== 0) return diff;
        }
        return 0;
      });
  }

  get filteredMuscles(): MuscleCreate[] {
    return this.muscleDetails.map(({ name, aggregatedIntensity }) => ({ name, intensity: aggregatedIntensity }));
  }

  get filteredEquipments(): Equipment[] {
    const seen = new Map<number, Equipment>();
    for (const ex of flatExercises(this.workout)) {
      if (!this.selectedExerciseIds.has(ex.id)) continue;
      for (const eq of ex.exercise.equipments ?? []) {
        if (!seen.has(eq.id)) seen.set(eq.id, eq);
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  @HostListener('document:keydown.escape')
  onEscape() { this.closed.emit(); }
}
