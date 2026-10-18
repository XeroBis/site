export interface Muscle {
  id: number;
  name: string;
  intensity: number;
}

export interface MuscleCreate {
  name: string;
  intensity: number;
}

export interface Equipment {
  id: number;
  name: string;
}

export interface Exercise {
  id: number;
  name: string;
  type: 'strength' | 'cardio';
  muscles: Muscle[];
  equipments: Equipment[];
}

export interface ExerciseSet {
  id: number;
  reps: number | null;
  weight_kg: number | null;
  duration_s: number | null;
  distance_m: number | null;
  speed_kmh: number | null;
  difficulty: number | null;
}

export interface SetCreate {
  reps?: number | null;
  weight_kg?: number | null;
  duration_s?: number | null;
  distance_m?: number | null;
  speed_kmh?: number | null;
  difficulty?: number | null;
}

export interface WorkoutExerciseOut {
  id: number;
  type: 'exercise';
  exercise_id: number;
  exercise: Exercise;
  sets: ExerciseSet[];
}

export interface CircuitOut {
  id: number;
  type: 'circuit';
  name: string | null;
  duration_minutes: number | null;
  rounds: number | null;
  exercises: WorkoutExerciseOut[];
}

export type WorkoutEntryOut = WorkoutExerciseOut | CircuitOut;

export interface Workout {
  id: number;
  user_id: number;
  date: string | null;
  duration_minutes: number | null;
  started_at: string | null;
  ended_at: string | null;
  status: 'in_progress' | 'completed' | null;
  exercises: WorkoutEntryOut[];
}

export interface SessionAddExercise {
  exercise_id: number;
  circuit_id?: number | null;
}

export interface SessionAddCircuit {
  name?: string | null;
  duration_minutes?: number | null;
  rounds?: number | null;
  exercise_ids: number[];
}

// --- Create payloads ---

export interface ExerciseCreate {
  name: string;
  type: 'strength' | 'cardio';
  muscles: MuscleCreate[];
  equipments: string[];
}

export interface ExerciseImportResult {
  created: number;
  updated: number;
  ignored: string[];
}

export interface EquipmentImportResult {
  created: number;
  skipped: number;
  ignored: string[];
}

export interface WorkoutExportExercise {
  type: 'exercise';
  exercise_name: string;
  sets: SetCreate[];
}

export interface WorkoutExportCircuit {
  type: 'circuit';
  name: string | null;
  duration_minutes: number | null;
  rounds: number | null;
  exercises: WorkoutExportExercise[];
}

export type WorkoutExportEntry = WorkoutExportExercise | WorkoutExportCircuit;

export interface WorkoutExport {
  date: string;
  duration_minutes: number;
  exercises: WorkoutExportEntry[];
}

export interface WorkoutImportResult {
  created: number;
  skipped: number;
  ignored: string[];
}

export interface WorkoutExerciseCreate {
  type: 'exercise';
  exercise_id: number;
  sets: SetCreate[];
}

export interface CircuitCreate {
  type: 'circuit';
  name?: string | null;
  duration_minutes?: number | null;
  rounds?: number | null;
  exercises: WorkoutExerciseCreate[];
}

export type WorkoutEntryCreate = WorkoutExerciseCreate | CircuitCreate;

export interface WorkoutCreate {
  date: string;
  duration_minutes: number;
  exercises: WorkoutEntryCreate[];
}

// --- Templates ---

export interface WorkoutTemplate {
  id: number;
  user_id: number;
  name: string;
  exercises: WorkoutEntryOut[];
}

export interface WorkoutTemplateCreate {
  name: string;
  exercises: WorkoutEntryCreate[];
}

export interface TemplateExport {
  name: string;
  exercises: WorkoutExportEntry[];
}

export interface TemplateImportResult {
  created: number;
  skipped: number;
  ignored: string[];
}

export interface WorkoutUserExport {
  user_email: string;
  workouts: WorkoutExport[];
}

export interface TemplateUserExport {
  user_email: string;
  templates: TemplateExport[];
}

// --- Projects ---

export interface Tag {
  id: number;
  name: string;
}

export interface Project {
  id: number;
  name: string;
  description: string | null;
  github_link: string | null;
  tags: Tag[];
}

export interface ProjectCreate {
  name: string;
  description?: string | null;
  github_link?: string | null;
  tags: string[];
}


export interface CollaboratorCreate {
  user_id: number;
  permission: 'view' | 'edit';
}

// --- Auth ---

export interface UserCreate {
  email: string;
  pseudo: string;
  password: string;
}

export interface LoginOut {
  id: number;
  pseudo: string | null;
  language: string | null;
  is_admin: boolean;
}

export interface User {
  id: number;
  pseudo: string | null;
  language: string | null;
  is_admin: boolean;
}
