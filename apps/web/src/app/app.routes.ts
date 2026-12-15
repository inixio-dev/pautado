// SPDX-License-Identifier: AGPL-3.0-only
import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './auth/guards';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./auth/login/login').then((m) => m.Login),
    canActivate: [guestGuard],
    title: $localize`:@@title.signIn:Sign in · Pautado`,
  },
  {
    path: 'register',
    loadComponent: () => import('./auth/register/register').then((m) => m.Register),
    canActivate: [guestGuard],
    title: $localize`:@@title.register:Create an account · Pautado`,
  },
  {
    path: 'invite/:token',
    loadComponent: () => import('./invitations/invite-page').then((m) => m.InvitePage),
    title: $localize`:@@title.invite:Invitation · Pautado`,
  },
  {
    path: 'legal',
    loadComponent: () => import('./legal/legal-page').then((m) => m.LegalPage),
    title: $localize`:@@title.legal:Legal notice and privacy · Pautado`,
  },
  {
    path: '',
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'projects' },
      {
        path: 'projects',
        loadComponent: () => import('./projects/project-list').then((m) => m.ProjectList),
        title: $localize`:@@title.projects:Projects · Pautado`,
      },
      {
        path: 'projects/:projectId',
        loadComponent: () => import('./projects/project-page').then((m) => m.ProjectPage),
        title: $localize`:@@title.project:Project · Pautado`,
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
        title: $localize`:@@title.media:Media · Pautado`,
      },
      {
        path: 'translations/:translationId',
        loadComponent: () => import('./editor/editor').then((m) => m.Editor),
        title: $localize`:@@title.editor:Editor · Pautado`,
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
