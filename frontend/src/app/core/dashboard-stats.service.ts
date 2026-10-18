import { Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { MuscleCreate, Workout, WorkoutExerciseOut } from './models';

function flattenExercises(w: Workout): WorkoutExerciseOut[] {
  return w.exercises.flatMap(entry => entry.type === 'circuit' ? entry.exercises : [entry]);
}

export interface WeekBar { label: string; count: number; yearStart?: number; weekStart?: Date; }
export interface VolumeWeekBar { label: string; volume: number; yearStart?: number; }
export interface DayBar { day: string; count: number; }
export interface ExerciseStat { name: string; count: number; }
export interface CalDayCell { date: string; day: number; count: number; inRange: boolean; currentMonth: boolean; workoutIds: number[]; }
export interface CalMonth { year: number; monthIndex: number; monthKey: string; weeks: CalDayCell[][]; }
export interface ProgressPoint { date: string; maxWeight: number; est1RM: number; }

export interface StatsResult {
  totalWorkouts: number;
  totalExercises: number;
  totalWeightKg: number;
  weeksChart: WeekBar[];
  maxWeekCount: number;
  volumeWeeksChart: VolumeWeekBar[];
  maxVolumeWeek: number;
  top5: ExerciseStat[];
  top5Max: number;
  dowChart: DayBar[];
  maxDowCount: number;
  calMonths: CalMonth[];
  aggregatedMuscles: MuscleCreate[];
  muscleExercises: Record<string, ExerciseStat[]>;
  strengthExercises: string[];
}

@Injectable({ providedIn: 'root' })
export class DashboardStatsService {

  private readonly DOW_KEYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  private readonly MONTH_KEYS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  constructor(private translate: TranslateService) {}

  compute(workouts: Workout[], dateFrom: string, dateTo: string): StatsResult {
    const totalWorkouts = workouts.length;
    const totalExercises = workouts.reduce((s, w) => s + flattenExercises(w).length, 0);
    let weight = 0;
    for (const w of workouts) {
      for (const ex of flattenExercises(w)) {
        for (const s of ex.sets) if (s.reps && s.weight_kg && s.weight_kg > 0) weight += s.reps * s.weight_kg;
      }
    }
    const lang = this.translate.currentLang ?? 'en';
    const { bars: weeksChart, maxCount: maxWeekCount } = this.computeWeeks(workouts, dateFrom, dateTo, lang);
    const { bars: volumeWeeksChart, maxVol: maxVolumeWeek } = this.computeVolumeWeeks(workouts, dateFrom, dateTo, lang);
    const { top5, max: top5Max } = this.computeTop5(workouts);
    const { bars: dowChart, maxCount: maxDowCount } = this.computeDow(workouts);
    const calMonths = this.computeCalGrid(workouts, dateFrom, dateTo);
    const { aggregatedMuscles, muscleExercises } = this.computeMuscles(workouts);
    const strengthExercises = this.computeStrengthExercises(workouts);
    return {
      totalWorkouts, totalExercises, totalWeightKg: Math.round(weight),
      weeksChart, maxWeekCount, volumeWeeksChart, maxVolumeWeek,
      top5, top5Max, dowChart, maxDowCount, calMonths,
      aggregatedMuscles, muscleExercises, strengthExercises,
    };
  }

  computeProgressPoints(workouts: Workout[], exerciseName: string): { points: ProgressPoint[]; maxY: number } {
    if (!exerciseName) return { points: [], maxY: 100 };
    const map = new Map<string, ProgressPoint>();
    for (const w of workouts) {
      for (const ex of flattenExercises(w)) {
        if (ex.exercise.name !== exerciseName) continue;
        let maxW = 0, maxE = 0;
        for (const s of ex.sets) {
          if (!s.reps || !s.weight_kg) continue;
          const e1rm = s.weight_kg * (1 + s.reps / 30);
          if (s.weight_kg > maxW) maxW = s.weight_kg;
          if (e1rm > maxE) maxE = e1rm;
        }
        if (maxW > 0) {
          const existing = map.get(w.date!);
          if (!existing || maxW > existing.maxWeight) {
            map.set(w.date!, { date: w.date!, maxWeight: maxW, est1RM: Math.round(maxE * 10) / 10 });
          }
        }
      }
    }
    const points = Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
    const rawMax = Math.max(...points.flatMap(p => [p.maxWeight, p.est1RM]), 1);
    return { points, maxY: Math.ceil(rawMax / 5) * 5 };
  }

  parseDate(s: string): Date {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  private getMonday(d: Date): Date {
    const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const day = mon.getDay() || 7;
    mon.setDate(mon.getDate() - day + 1);
    return mon;
  }

  private fmt(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  private computeWeeks(workouts: Workout[], dateFrom: string, dateTo: string, lang: string): { bars: WeekBar[]; maxCount: number } {
    if (!workouts.length) return { bars: [], maxCount: 1 };
    const allDates = workouts.map(w => this.parseDate(w.date!));
    const from = dateFrom ? this.parseDate(dateFrom) : new Date(Math.min(...allDates.map(d => d.getTime())));
    const to = dateTo ? this.parseDate(dateTo) : new Date(Math.max(...allDates.map(d => d.getTime())));
    const cur = new Date(this.getMonday(from));
    const bars: WeekBar[] = [];
    let prevYear = -1;
    while (cur <= to) {
      const wEnd = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 6);
      const count = workouts.filter(w => { const d = this.parseDate(w.date!); return d >= cur && d <= wEnd; }).length;
      const year = cur.getFullYear();
      const yearStart = prevYear !== -1 && year !== prevYear ? year : undefined;
      prevYear = year;
      bars.push({ label: cur.toLocaleDateString(lang, { month: 'short', day: 'numeric' }), count, yearStart, weekStart: new Date(cur) });
      cur.setDate(cur.getDate() + 7);
    }
    return { bars, maxCount: Math.max(...bars.map(b => b.count), 4) };
  }

  private computeVolumeWeeks(workouts: Workout[], dateFrom: string, dateTo: string, lang: string): { bars: VolumeWeekBar[]; maxVol: number } {
    if (!workouts.length) return { bars: [], maxVol: 1 };
    const allDates = workouts.map(w => this.parseDate(w.date!));
    const from = dateFrom ? this.parseDate(dateFrom) : new Date(Math.min(...allDates.map(d => d.getTime())));
    const to = dateTo ? this.parseDate(dateTo) : new Date(Math.max(...allDates.map(d => d.getTime())));
    const cur = new Date(this.getMonday(from));
    const bars: VolumeWeekBar[] = [];
    let prevYear = -1;
    while (cur <= to) {
      const wEnd = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 6);
      let volume = 0;
      for (const w of workouts) {
        const d = this.parseDate(w.date!);
        if (d >= cur && d <= wEnd) {
          for (const ex of flattenExercises(w)) {
            for (const s of ex.sets) if (s.reps && s.weight_kg && s.weight_kg > 0) volume += s.reps * s.weight_kg;
          }
        }
      }
      const year = cur.getFullYear();
      const yearStart = prevYear !== -1 && year !== prevYear ? year : undefined;
      prevYear = year;
      bars.push({ label: cur.toLocaleDateString(lang, { month: 'short', day: 'numeric' }), volume, yearStart });
      cur.setDate(cur.getDate() + 7);
    }
    return { bars, maxVol: Math.max(...bars.map(b => b.volume), 1) };
  }

  private computeTop5(workouts: Workout[]): { top5: ExerciseStat[]; max: number } {
    const counts = new Map<string, number>();
    for (const w of workouts) {
      for (const ex of flattenExercises(w)) counts.set(ex.exercise.name, (counts.get(ex.exercise.name) ?? 0) + 1);
    }
    const top5 = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
    return { top5, max: top5[0]?.count ?? 1 };
  }

  private computeDow(workouts: Workout[]): { bars: DayBar[]; maxCount: number } {
    const counts = [0, 0, 0, 0, 0, 0, 0];
    for (const w of workouts) {
      const dow = this.parseDate(w.date!).getDay();
      counts[dow === 0 ? 6 : dow - 1]++;
    }
    const bars = this.DOW_KEYS.map((key, i) => ({ day: this.translate.instant(`DAYS.${key}`), count: counts[i] }));
    return { bars, maxCount: Math.max(...counts, 1) };
  }

  private computeCalGrid(workouts: Workout[], dateFrom: string, dateTo: string): CalMonth[] {
    if (!workouts.length) return [];
    const dateMap = new Map<string, number>();
    const dateIds = new Map<string, number[]>();
    for (const w of workouts) {
      dateMap.set(w.date!, (dateMap.get(w.date!) ?? 0) + 1);
      const ids = dateIds.get(w.date!) ?? [];
      ids.push(w.id);
      dateIds.set(w.date!, ids);
    }
    const allDates = workouts.map(w => this.parseDate(w.date!));
    const from = dateFrom ? this.parseDate(dateFrom) : new Date(Math.min(...allDates.map(d => d.getTime())));
    const to = dateTo ? this.parseDate(dateTo) : new Date(Math.max(...allDates.map(d => d.getTime())));
    const months: CalMonth[] = [];
    const cur = new Date(from.getFullYear(), from.getMonth(), 1);
    const endMonth = new Date(to.getFullYear(), to.getMonth(), 1);
    while (cur <= endMonth) {
      const year = cur.getFullYear();
      const monthIndex = cur.getMonth();
      const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
      const startOffset = new Date(year, monthIndex, 1).getDay() || 7;
      const adjustedOffset = startOffset === 7 ? 6 : startOffset - 1;
      const allCells: CalDayCell[] = [];
      for (let i = 0; i < adjustedOffset; i++) {
        const d = new Date(year, monthIndex, 1 - adjustedOffset + i);
        const dateStr = this.fmt(d);
        allCells.push({ date: dateStr, day: d.getDate(), count: dateMap.get(dateStr) ?? 0, inRange: d >= from && d <= to, currentMonth: false, workoutIds: dateIds.get(dateStr) ?? [] });
      }
      for (let d = 1; d <= daysInMonth; d++) {
        const date = new Date(year, monthIndex, d);
        const dateStr = this.fmt(date);
        allCells.push({ date: dateStr, day: d, count: dateMap.get(dateStr) ?? 0, inRange: date >= from && date <= to, currentMonth: true, workoutIds: dateIds.get(dateStr) ?? [] });
      }
      const remaining = (7 - (allCells.length % 7)) % 7;
      for (let i = 1; i <= remaining; i++) {
        const d = new Date(year, monthIndex + 1, i);
        const dateStr = this.fmt(d);
        allCells.push({ date: dateStr, day: i, count: dateMap.get(dateStr) ?? 0, inRange: d >= from && d <= to, currentMonth: false, workoutIds: dateIds.get(dateStr) ?? [] });
      }
      const weeks: CalDayCell[][] = [];
      for (let i = 0; i < allCells.length; i += 7) weeks.push(allCells.slice(i, i + 7));
      months.push({ year, monthIndex, monthKey: `MONTHS.${this.MONTH_KEYS[monthIndex]}`, weeks });
      cur.setMonth(cur.getMonth() + 1);
    }
    return months;
  }

  private computeMuscles(workouts: Workout[]): { aggregatedMuscles: MuscleCreate[]; muscleExercises: Record<string, ExerciseStat[]> } {
    const totals = new Map<string, number>();
    const byMuscle = new Map<string, Map<string, number>>();
    for (const w of workouts) {
      for (const ex of flattenExercises(w)) {
        for (const m of ex.exercise.muscles) {
          totals.set(m.name, (totals.get(m.name) ?? 0) + m.intensity);
          if (!byMuscle.has(m.name)) byMuscle.set(m.name, new Map());
          const exMap = byMuscle.get(m.name)!;
          exMap.set(ex.exercise.name, (exMap.get(ex.exercise.name) ?? 0) + 1);
        }
      }
    }
    if (!totals.size) return { aggregatedMuscles: [], muscleExercises: {} };
    const maxSum = Math.max(...totals.values());
    const aggregatedMuscles = Array.from(totals.entries()).map(([name, sum]) => ({
      name, intensity: Math.max(1, Math.round((sum / maxSum) * 3)),
    }));
    const muscleExercises: Record<string, ExerciseStat[]> = {};
    byMuscle.forEach((exMap, muscle) => {
      muscleExercises[muscle] = Array.from(exMap.entries()).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
    });
    return { aggregatedMuscles, muscleExercises };
  }

  private computeStrengthExercises(workouts: Workout[]): string[] {
    const nameSet = new Set<string>();
    for (const w of workouts) {
      for (const ex of flattenExercises(w)) {
        if (ex.sets.some(s => s.reps && s.weight_kg && s.weight_kg > 0)) {
          nameSet.add(ex.exercise.name);
        }
      }
    }
    return Array.from(nameSet).sort();
  }
}
