import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { adminGuard, authGuard, employeeGuard, guestGuard, companyGuard } from './core/guards/auth.guard';
import { AuthService } from './core/services/auth.service';

export const routes: Routes = [
  {
    // Guests see the landing page first; signed-in users fall through to the app.
    path: '',
    pathMatch: 'full',
    canMatch: [() => !inject(AuthService).isAuthenticated()],
    loadComponent: () => import('./features/landing/landing.component').then(m => m.LandingComponent),
  },
  {
    path: 'auth',
    canActivate: [guestGuard],
    children: [
      { path: 'login', loadComponent: () => import('./features/auth/login/login.component').then(m => m.LoginComponent) },
      { path: 'register', loadComponent: () => import('./features/auth/register/register.component').then(m => m.RegisterComponent) },
      { path: '', redirectTo: 'login', pathMatch: 'full' },
    ],
  },
  {
    path: 'work',
    canActivate: [authGuard, employeeGuard],
    loadComponent: () => import('./features/work/work.component').then(m => m.WorkComponent),
  },
  {
    path: 'chat',
    canActivate: [authGuard, adminGuard],
    loadComponent: () => import('./features/chat/chat.component').then(m => m.ChatComponent),
  },
  {
    path: 'plans',
    canActivate: [authGuard, adminGuard],
    loadComponent: () => import('./features/plans/plans.component').then(m => m.PlansComponent),
  },
  { path: 'onboarding', redirectTo: 'chat' },
  {
    path: '',
    canActivate: [authGuard, adminGuard, companyGuard],
    loadComponent: () => import('./shared/components/layout/layout.component').then(m => m.LayoutComponent),
    children: [
      { path: 'commands', loadComponent: () => import('./features/commands/commands.component').then(m => m.CommandsComponent) },
      { path: 'dashboard', loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent) },
      { path: 'strategy', loadComponent: () => import('./features/strategy/strategy.component').then(m => m.StrategyComponent) },
      { path: 'assistant', redirectTo: 'commands' },
      { path: 'projects', redirectTo: 'commands' },
      { path: 'company', loadComponent: () => import('./features/company/company.component').then(m => m.CompanyComponent) },
      { path: 'finance', loadComponent: () => import('./features/finance/finance.component').then(m => m.FinanceComponent) },
      { path: 'employees', loadComponent: () => import('./features/employees/employees.component').then(m => m.EmployeesComponent) },
      { path: 'ai-manager', loadComponent: () => import('./features/ai-manager/ai-manager.component').then(m => m.AiManagerComponent) },
      { path: 'reports', loadComponent: () => import('./features/reports/reports.component').then(m => m.ReportsComponent) },
      { path: 'calendar', loadComponent: () => import('./features/calendar/calendar.component').then(m => m.CalendarComponent) },
      { path: 'settings', loadComponent: () => import('./features/settings/settings.component').then(m => m.SettingsComponent) },
      { path: 'os', loadComponent: () => import('./features/os/os.component').then(m => m.OsComponent) },
      { path: '', redirectTo: 'commands', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: '' },
];
