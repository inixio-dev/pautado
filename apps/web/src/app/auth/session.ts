// SPDX-License-Identifier: AGPL-3.0-only
import { HttpClient } from '@angular/common/http';
import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';

export const API = '/api';
export const SESSION_STORAGE_KEY = 'pautado.session';

export interface User {
  id: string;
  email: string;
  displayName: string;
}

export interface Session {
  expiresAt: number;
  user: User;
}

interface TokenResponse {
  expiresIn: number;
}

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly storage = inject(DOCUMENT).defaultView?.localStorage;
  private readonly current = signal<Session | null>(this.restore());

  readonly user = computed(() => this.current()?.user ?? null);

  isAuthenticated(): boolean {
    const session = this.current();
    if (session && session.expiresAt <= Date.now()) {
      this.forget();
      return false;
    }
    return session !== null;
  }

  async login(email: string, password: string): Promise<void> {
    await this.start(this.http.post<TokenResponse>(`${API}/auth/login`, { email, password }));
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.start(
      this.http.post<TokenResponse>(`${API}/auth/password`, { currentPassword, newPassword }),
    );
  }

  async resetPassword(token: string, password: string): Promise<void> {
    await this.start(
      this.http.post<TokenResponse>(`${API}/auth/password-reset/confirm`, { token, password }),
    );
  }

  updateUser(user: User): void {
    const session = this.current();
    if (session) {
      this.save({ ...session, user });
    }
  }

  private async start(request: Observable<TokenResponse>): Promise<void> {
    const { expiresIn } = await firstValueFrom(request);
    const user = await firstValueFrom(this.http.get<User>(`${API}/auth/me`));
    this.save({ expiresAt: Date.now() + expiresIn * 1000, user });
  }

  async refresh(): Promise<void> {
    const session = this.current();
    if (!session) {
      return;
    }
    try {
      const user = await firstValueFrom(this.http.get<User>(`${API}/auth/me`));
      if (this.current() === session) {
        this.save({ ...session, user });
      }
    } catch {
      return;
    }
  }

  logout(): void {
    this.forget();
    this.http.post<void>(`${API}/auth/logout`, null).subscribe({ error: () => undefined });
  }

  forget(): void {
    this.storage?.removeItem(SESSION_STORAGE_KEY);
    this.current.set(null);
  }

  private save(session: Session): void {
    this.storage?.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    this.current.set(session);
  }

  private restore(): Session | null {
    try {
      const saved = JSON.parse(this.storage?.getItem(SESSION_STORAGE_KEY) ?? 'null') as
        (Session & { accessToken?: unknown }) | null;
      if (
        saved?.accessToken === undefined &&
        typeof saved?.expiresAt === 'number' &&
        saved.expiresAt > Date.now() &&
        typeof saved.user?.displayName === 'string'
      ) {
        return { expiresAt: saved.expiresAt, user: saved.user };
      }
    } catch {
      return this.discard();
    }
    return this.discard();
  }

  private discard(): null {
    this.storage?.removeItem(SESSION_STORAGE_KEY);
    return null;
  }
}
