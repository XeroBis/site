import { Routes } from '@angular/router';
import { HomeComponent } from './features/home/home.component';
import { WorkoutsComponent } from './features/workouts/workouts.component';
import { EditWorkoutComponent } from './features/workouts/edit-workout/edit-workout.component';
import { AddWorkoutComponent } from './features/workouts/add-workout/add-workout.component';
import { ExercisesComponent } from './features/exercises/exercises.component';
import { EditExerciseComponent } from './features/exercises/edit-exercise/edit-exercise.component';
import { EquipmentsComponent } from './features/equipments/equipments.component';
import { ProjectsComponent } from './features/projects/projects.component';
import { EditProjectComponent } from './features/projects/edit-project/edit-project.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { AdminComponent } from './features/admin/admin.component';
import { authGuard } from './auth/auth.guard';
import { adminGuard } from './auth/admin.guard';
import { TemplatesComponent } from './features/templates/templates.component';
import { EditTemplateComponent } from './features/templates/edit-template/edit-template.component';
import { SessionComponent } from './features/workouts/session/session.component';
import { CircuitsComponent } from './features/circuits/circuits.component';
import { EditCircuitComponent } from './features/circuits/edit-circuit/edit-circuit.component';

export const routes: Routes = [
  { path: '', component: HomeComponent },
  { path: 'dashboard', component: DashboardComponent },
  { path: 'admin', component: AdminComponent, canActivate: [adminGuard] },
  { path: 'workouts', component: WorkoutsComponent },
  { path: 'workouts/session', component: SessionComponent, canActivate: [authGuard] },
  { path: 'workouts/new', component: AddWorkoutComponent, canActivate: [authGuard] },
  { path: 'workouts/:id/edit', component: EditWorkoutComponent, canActivate: [authGuard] },
  { path: 'templates', component: TemplatesComponent, canActivate: [authGuard] },
  { path: 'templates/:id/edit', component: EditTemplateComponent, canActivate: [authGuard] },
  { path: 'circuits', component: CircuitsComponent, canActivate: [authGuard] },
  { path: 'circuits/:id/edit', component: EditCircuitComponent, canActivate: [authGuard] },
  { path: 'exercises', component: ExercisesComponent, canActivate: [authGuard] },
  { path: 'exercises/:id/edit', component: EditExerciseComponent, canActivate: [authGuard] },
  { path: 'equipments', component: EquipmentsComponent, canActivate: [authGuard] },
  { path: 'projects', component: ProjectsComponent, canActivate: [authGuard] },
  { path: 'projects/:id/edit', component: EditProjectComponent, canActivate: [authGuard] },
  { path: '**', redirectTo: '' },
];
