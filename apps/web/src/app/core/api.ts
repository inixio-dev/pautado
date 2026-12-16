// SPDX-License-Identifier: AGPL-3.0-only
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';
import { CSRF_HEADER } from '../auth/auth.interceptor';
import { API } from '../auth/session';
import type { User } from '../auth/session';
import { filenameFrom } from './download';
import type {
  InstanceInfo,
  ReportInput,
  CreatedInvitation,
  Cue,
  ImportResult,
  Invitation,
  InvitationInput,
  InvitationPreview,
  Media,
  MediaInput,
  Project,
  ProjectInput,
  ProjectRole,
  SubtitleFormat,
  Translation,
  TranslationStatus,
} from './models';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  projects(): Promise<Project[]> {
    return this.call(this.http.get<Project[]>(`${API}/projects`));
  }

  project(id: string): Promise<Project> {
    return this.call(this.http.get<Project>(`${API}/projects/${id}`));
  }

  createProject(input: ProjectInput & { name: string }): Promise<Project> {
    return this.call(this.http.post<Project>(`${API}/projects`, input));
  }

  updateProject(id: string, input: ProjectInput): Promise<Project> {
    return this.call(this.http.patch<Project>(`${API}/projects/${id}`, input));
  }

  deleteProject(id: string): Promise<void> {
    return this.call(this.http.delete<void>(`${API}/projects/${id}`));
  }

  addMember(projectId: string, email: string, role: ProjectRole): Promise<Project> {
    return this.call(
      this.http.post<Project>(`${API}/projects/${projectId}/members`, { email, role }),
    );
  }

  updateMember(projectId: string, userId: string, role: ProjectRole): Promise<Project> {
    return this.call(
      this.http.patch<Project>(`${API}/projects/${projectId}/members/${userId}`, { role }),
    );
  }

  removeMember(projectId: string, userId: string): Promise<void> {
    return this.call(this.http.delete<void>(`${API}/projects/${projectId}/members/${userId}`));
  }

  invitations(projectId: string): Promise<Invitation[]> {
    return this.call(this.http.get<Invitation[]>(`${API}/projects/${projectId}/invitations`));
  }

  createInvitation(projectId: string, input: InvitationInput): Promise<CreatedInvitation> {
    return this.call(
      this.http.post<CreatedInvitation>(`${API}/projects/${projectId}/invitations`, input),
    );
  }

  revokeInvitation(projectId: string, invitationId: string): Promise<void> {
    return this.call(
      this.http.delete<void>(`${API}/projects/${projectId}/invitations/${invitationId}`),
    );
  }

  invitation(token: string): Promise<InvitationPreview> {
    return this.call(
      this.http.get<InvitationPreview>(`${API}/invitations/${encodeURIComponent(token)}`),
    );
  }

  instance(): Promise<InstanceInfo> {
    return this.call(this.http.get<InstanceInfo>(`${API}/instance`));
  }

  acceptInvitation(token: string): Promise<Project> {
    return this.call(
      this.http.post<Project>(`${API}/invitations/${encodeURIComponent(token)}/accept`, {}),
    );
  }

  mediaList(projectId: string): Promise<Media[]> {
    return this.call(this.http.get<Media[]>(`${API}/projects/${projectId}/media`));
  }

  media(id: string): Promise<Media> {
    return this.call(this.http.get<Media>(`${API}/media/${id}`));
  }

  createMedia(projectId: string, input: MediaInput): Promise<Media> {
    return this.call(this.http.post<Media>(`${API}/projects/${projectId}/media`, input));
  }

  updateMedia(id: string, input: Partial<MediaInput>): Promise<Media> {
    return this.call(this.http.patch<Media>(`${API}/media/${id}`, input));
  }

  deleteMedia(id: string): Promise<void> {
    return this.call(this.http.delete<void>(`${API}/media/${id}`));
  }

  translations(mediaId: string): Promise<Translation[]> {
    return this.call(this.http.get<Translation[]>(`${API}/media/${mediaId}/translations`));
  }

  translation(id: string): Promise<Translation> {
    return this.call(this.http.get<Translation>(`${API}/translations/${id}`));
  }

  createTranslation(
    mediaId: string,
    input: { sourceLang: string; targetLang: string },
  ): Promise<Translation> {
    return this.call(this.http.post<Translation>(`${API}/media/${mediaId}/translations`, input));
  }

  deleteTranslation(id: string): Promise<void> {
    return this.call(this.http.delete<void>(`${API}/translations/${id}`));
  }

  setStatus(id: string, status: TranslationStatus): Promise<Translation> {
    return this.call(this.http.post<Translation>(`${API}/translations/${id}/status`, { status }));
  }

  importCues(id: string, file: File): Promise<ImportResult> {
    const body = new FormData();
    body.append('file', file, file.name);
    return this.call(this.http.post<ImportResult>(`${API}/translations/${id}/import`, body));
  }

  async exportFile(
    id: string,
    format: SubtitleFormat,
    content: 'text' | 'source',
  ): Promise<{ blob: Blob; filename: string }> {
    const response = await this.call(
      this.http.get(`${API}/translations/${id}/export`, {
        params: { format, content },
        responseType: 'blob',
        observe: 'response',
      }),
    );
    return {
      blob: response.body ?? new Blob([]),
      filename: filenameFrom(response.headers.get('Content-Disposition'), `subtitles.${format}`),
    };
  }

  /** A JSON copy of everything the server keeps about the signed-in person. */
  async exportPersonalData(): Promise<{ blob: Blob; filename: string }> {
    const response = await this.call(
      this.http.get(`${API}/auth/me/export`, { responseType: 'blob', observe: 'response' }),
    );
    return {
      blob: response.body ?? new Blob([]),
      filename: filenameFrom(
        response.headers.get('Content-Disposition'),
        'pautado-personal-data.json',
      ),
    };
  }

  cues(translationId: string): Promise<Cue[]> {
    return this.call(this.http.get<Cue[]>(`${API}/translations/${translationId}/cues`));
  }

  lockCue(id: string): Promise<Cue> {
    return this.call(this.http.post<Cue>(`${API}/cues/${id}/lock`, {}));
  }

  unlockCue(id: string): Promise<Cue> {
    return this.call(this.http.delete<Cue>(`${API}/cues/${id}/lock`));
  }

  /** Releases a lock while the page closes: keepalive lets the request outlive the page. */
  releaseCueOnExit(id: string): void {
    void fetch(`${API}/cues/${id}/lock`, {
      method: 'DELETE',
      keepalive: true,
      headers: { [CSRF_HEADER]: '1' },
    }).catch(() => undefined);
  }

  updateCue(
    id: string,
    input: { version: number; text?: string; start?: number; end?: number; release?: boolean },
  ): Promise<Cue> {
    return this.call(this.http.patch<Cue>(`${API}/cues/${id}`, input));
  }

  register(input: {
    email: string;
    displayName: string;
    password: string;
    inviteToken?: string;
  }): Promise<{ projectId?: string }> {
    return this.call(this.http.post<{ projectId?: string }>(`${API}/auth/register`, input));
  }

  updateProfile(displayName: string): Promise<User> {
    return this.call(this.http.patch<User>(`${API}/auth/me`, { displayName }));
  }

  revokeSessions(): Promise<void> {
    return this.call(this.http.post<void>(`${API}/auth/sessions/revoke`, null));
  }

  deleteAccount(password: string): Promise<void> {
    return this.call(this.http.delete<void>(`${API}/auth/me`, { body: { password } }));
  }

  requestPasswordReset(email: string, language: string): Promise<void> {
    return this.call(this.http.post<void>(`${API}/auth/password-reset`, { email, language }));
  }

  report(input: ReportInput): Promise<{ id: string }> {
    return this.call(this.http.post<{ id: string }>(`${API}/reports`, input));
  }

  private call<T>(request: Observable<T>): Promise<T> {
    return firstValueFrom(request);
  }
}
