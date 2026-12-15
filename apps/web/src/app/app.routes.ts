// SPDX-License-Identifier: AGPL-3.0-only
import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './auth/guards';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./auth/login/login').then((m) => m.Login),
    canActivate: [guestGuard],
    title: 'Sign in · Pautado',
  },
  {
    path: 'register',
    loadComponent: () => import('./auth/register/register').then((m) => m.Register),
    canActivate: [guestGuard],
    title: 'Create an account · Pautado',
  },
  {
    path: '',
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'projects' },
      {
        path: 'projects',
        loadComponent: () => import('./projects/project-list').then((m) => m.ProjectList),
        title: 'Projects · Pautado',
      },
      {
        path: 'projects/:projectId',
        loadComponent: () => import('./projects/project-page').then((m) => m.ProjectPage),
        title: 'Project · Pautado',
        children: [
          {
            path: '',
            loadComponent: () => import('./projects/project-media').then((m) => m.ProjectMedia),
          },
          {
            path: 'members',
            loadComponent: () => import('./projects/project-members').then((m) => m.ProjectMembers),
          },
          {
            path: 'settings',
            loadComponent: () =>
              import('./projects/project-settings').then((m) => m.ProjectSettings),
          },
        ],
      },
      {
        path: 'media/:mediaId',
        loadComponent: () => import('./media/media-page').then((m) => m.MediaPage),
        title: 'Media · Pautado',
      },
      {
        path: 'translations/:translationId',
        loadComponent: () => import('./editor/editor').then((m) => m.Editor),
        title: 'Editor · Pautado',
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
