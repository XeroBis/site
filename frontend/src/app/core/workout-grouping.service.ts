import { Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Equipment, MuscleCreate, Workout, WorkoutExerciseOut } from './models';

function flattenExercises(w: Workout): WorkoutExerciseOut[] {
  return w.exercises.flatMap(entry => entry.type === 'circuit' ? entry.exercises : [entry]);
}

export type Level = 'year' | 'month' | 'week';
export const LEVEL_ORDER: Level[] = ['year', 'month', 'week'];

export interface WorkoutGroup {
  key: string;
  label: string;
  subgroups: WorkoutGroup[];
  workouts: Workout[];
}

@Injectable({ providedIn: 'root' })
export class WorkoutGroupingService {

  computeGroups(workouts: Workout[], activeLevels: Set<Level>, translate: TranslateService): WorkoutGroup[] {
    const levels = LEVEL_ORDER.filter(l => activeLevels.has(l));
    if (!levels.length) return [];
    return this.groupWorkouts(workouts, levels, 0, translate);
  }

  countWorkouts(g: WorkoutGroup): number {
    return g.subgroups.length > 0
      ? g.subgroups.reduce((s, sg) => s + this.countWorkouts(sg), 0)
      : g.workouts.length;
  }

  parseDate(s: string): Date {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  aggregateMuscles(w: Workout): MuscleCreate[] {
    const totals = new Map<string, number>();
    for (const ex of flattenExercises(w)) {
      for (const m of ex.exercise.muscles) totals.set(m.name, (totals.get(m.name) ?? 0) + m.intensity);
    }
    return Array.from(totals.entries())
      .map(([name, sum]) => ({ name, intensity: Math.min(sum, 3) }))
      .filter(m => m.intensity > 0);
  }

  aggregateEquipments(w: Workout): Equipment[] {
    const seen = new Map<number, Equipment>();
    for (const ex of flattenExercises(w)) {
      for (const eq of ex.exercise.equipments ?? []) {
        if (!seen.has(eq.id)) seen.set(eq.id, eq);
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  private groupWorkouts(workouts: Workout[], levels: Level[], idx: number, translate: TranslateService): WorkoutGroup[] {
    const level = levels[idx];
    const map = new Map<string, { label: string; workouts: Workout[] }>();
    for (const w of workouts) {
      const d = this.parseDate(w.date!);
      const { key, label } = this.keyLabelForLevel(d, level, translate.currentLang ?? 'en');
      if (!map.has(key)) map.set(key, { label, workouts: [] });
      map.get(key)!.workouts.push(w);
    }
    const isLeaf = idx === levels.length - 1;
    return Array.from(map.entries()).map(([key, { label, workouts: ws }]) => ({
      key, label,
      workouts: isLeaf ? ws : [],
      subgroups: isLeaf ? [] : this.groupWorkouts(ws, levels, idx + 1, translate),
    }));
  }

  private keyLabelForLevel(d: Date, level: Level, lang: string): { key: string; label: string } {
    switch (level) {
      case 'year': {
        const key = String(d.getFullYear());
        return { key, label: key };
      }
      case 'month': {
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        return { key, label: d.toLocaleDateString(lang, { month: 'long', year: 'numeric' }) };
      }
      case 'week': {
        const mon = this.weekMonday(d);
        const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
        const thu = new Date(d.getFullYear(), d.getMonth(), d.getDate());
        const dow = thu.getDay() || 7;
        thu.setDate(thu.getDate() - dow + 4);
        const isoYear = thu.getFullYear();
        const weekNum = this.isoWeek(d);
        const key = `${isoYear}-W${weekNum.toString().padStart(2, '0')}`;
        const fmt = (dt: Date) => dt.toLocaleDateString(lang, { month: 'short', day: 'numeric' });
        return { key, label: `${fmt(mon)} – ${fmt(sun)}, ${isoYear}` };
      }
    }
  }

  private weekMonday(d: Date): Date {
    const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const day = mon.getDay() || 7;
    mon.setDate(mon.getDate() - day + 1);
    return mon;
  }

  private isoWeek(d: Date): number {
    const thu = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dow = thu.getDay() || 7;
    thu.setDate(thu.getDate() - dow + 4);
    const yearStart = new Date(thu.getFullYear(), 0, 1);
    return Math.ceil(((thu.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  }
}
