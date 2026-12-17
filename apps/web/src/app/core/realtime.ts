// SPDX-License-Identifier: AGPL-3.0-only
import { Injectable, InjectionToken, OnDestroy, effect, inject } from '@angular/core';
import { io } from 'socket.io-client';
import { SessionService } from '../auth/session';
import type { Cue, TranslationStatus, UserRef } from './models';

export interface RealtimeSocket {
  connected: boolean;
  on(event: string, listener: (...args: never[]) => void): unknown;
  off(event: string, listener?: (...args: never[]) => void): unknown;
  emit(event: string, ...args: unknown[]): unknown;
  disconnect(): unknown;
}

export type SocketFactory = () => RealtimeSocket;

export const SOCKET_FACTORY = new InjectionToken<SocketFactory>('SOCKET_FACTORY', {
  providedIn: 'root',
  factory: () => () =>
    io({
      path: '/socket.io',
      transports: ['websocket'],
    }),
});

export interface TranslationEvents {
  cueChanged(cue: Cue): void;
  cueDeleted(id: string): void;
  cuesReplaced(): void;
  statusChanged(status: TranslationStatus): void;
  /** Everyone who has the translation open, the current user included. */
  presenceChanged(users: UserRef[]): void;
  connectionChanged(connected: boolean): void;
}

@Injectable({ providedIn: 'root' })
export class RealtimeService implements OnDestroy {
  private readonly session = inject(SessionService);
  private readonly createSocket = inject(SOCKET_FACTORY);
  private socket: RealtimeSocket | null = null;

  constructor() {
    effect(() => {
      if (!this.session.user()) {
        this.close();
      }
    });
  }

  watchTranslation(translationId: string, events: TranslationEvents): () => void {
    const socket = (this.socket ??= this.createSocket());
    const subscribe = () => {
      socket.emit('subscribe', { translationId });
      events.connectionChanged(true);
    };
    const disconnected = () => events.connectionChanged(false);
    const changed = (cue: Cue) => {
      if (cue.translationId === translationId) {
        events.cueChanged(cue);
      }
    };
    const deleted = ({ id }: { id: string }) => events.cueDeleted(id);
    const replaced = () => events.cuesReplaced();
    const status = ({ status }: { status: TranslationStatus }) => events.statusChanged(status);
    const presence = (event: { translationId: string; users: UserRef[] }) => {
      if (event.translationId === translationId) {
        events.presenceChanged(event.users);
      }
    };
    const listeners: [string, (...args: never[]) => void][] = [
      ['connect', subscribe],
      ['disconnect', disconnected],
      ['cue.created', changed],
      ['cue.updated', changed],
      ['cue.locked', changed],
      ['cue.unlocked', changed],
      ['cue.deleted', deleted],
      ['cues.replaced', replaced],
      ['translation.status', status],
      ['presence', presence],
    ];
    listeners.forEach(([event, listener]) => socket.on(event, listener));
    if (socket.connected) {
      subscribe();
    }

    return () => {
      listeners.forEach(([event, listener]) => socket.off(event, listener));
      socket.emit('unsubscribe', { translationId });
    };
  }

  ngOnDestroy(): void {
    this.close();
  }

  private close(): void {
    this.socket?.disconnect();
    this.socket = null;
  }
}
