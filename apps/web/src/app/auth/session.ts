// SPDX-License-Identifier: AGPL-3.0-only
import { HttpClient } from '@angular/common/http';
import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export const API = '/api';
export const SESSION_STORAGE_KEY = 'pautado.session';

export interface User {
  id: string;
  email: string;
  displayName: string;
}

export interface Session {
  accessToken: string;
  expiresAt: number;
  user: User;
}

interface TokenResponse {
  accessToken: string;
  expiresIn: number;
}

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly storage = inject(DOCUMENT).defaultView?.localStorage;
  private readonly current = signal<Session | null>(this.restore());

  readonly user = computed(() => this.current()?.user ?? null);

  token(): string | null {
    const session = this.current();
    if (session && session.expiresAt <= Date.now()) {
      this.logout();
      return null;
    }
    return session?.accessToken ?? null;
  }

  isAuthenticated(): boolean {
    return this.token() !== null;
  }

  async login(email: string, password: string): Promise<void> {
    const { accessToken, expiresIn } = await firstValueFrom(
      this.http.post<TokenResponse>(`${API}/auth/login`, { email, password }),
    );
    const user = await firstValueFrom(
      this.http.get<User>(`${API}/auth/me`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      }),
    );
    const session = { accessToken, expiresAt: Date.now() + expiresIn * 1000, user };
    this.storage?.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    this.current.set(session);
  }

  logout(): void {
    this.storage?.removeItem(SESSION_STORAGE_KEY);
    this.current.set(null);
  }

  private restore(): Session | null {
    try {
      const session = JSON.parse(this.storage?.getItem(SESSION_STORAGE_KEY) ?? 'null') as Session;
      if (
        typeof session?.accessToken === 'string' &&
        typeof session.expiresAt === 'number' &&
        session.expiresAt > Date.now() &&
        typeof session.user?.displayName === 'string'
      ) {
        return session;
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
