// SPDX-License-Identifier: AGPL-3.0-only
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SESSION_STORAGE_KEY, SessionService } from '../auth/session';
import {
  RealtimeService,
  SOCKET_FACTORY,
  type RealtimeSocket,
  type TranslationEvents,
} from './realtime';

class FakeSocket implements RealtimeSocket {
  connected = false;
  listeners = new Map<string, ((...args: never[]) => void)[]>();
  emitted: [string, unknown][] = [];
  disconnected = false;
  on(event: string, listener: (...args: never[]) => void) {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
  }
  off(event: string, listener?: (...args: never[]) => void) {
    this.listeners.set(
      event,
      (this.listeners.get(event) ?? []).filter((l) => l !== listener),
    );
  }
  emit(event: string, payload: unknown) {
    this.emitted.push([event, payload]);
  }
  disconnect() {
    this.disconnected = true;
  }
  fire(event: string, payload?: unknown) {
    this.listeners.get(event)?.forEach((listener) => (listener as (p: unknown) => void)(payload));
  }
}

describe('RealtimeService', () => {
  let socket: FakeSocket;
  let token: () => string | null;
  let events: { [K in keyof TranslationEvents]: ReturnType<typeof vi.fn<TranslationEvents[K]>> };

  beforeEach(() => {
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        accessToken: 'token-1',
        expiresAt: Date.now() + 60_000,
        user: { id: 'u1', email: 'a@b.co', displayName: 'Ana' },
      }),
    );
    socket = new FakeSocket();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: SOCKET_FACTORY,
          useValue: (getToken: () => string | null) => {
            token = getToken;
            return socket;
          },
        },
      ],
    });
    events = {
      cueChanged: vi.fn<TranslationEvents['cueChanged']>(),
      cueDeleted: vi.fn<TranslationEvents['cueDeleted']>(),
      cuesReplaced: vi.fn<TranslationEvents['cuesReplaced']>(),
      statusChanged: vi.fn<TranslationEvents['statusChanged']>(),
      connectionChanged: vi.fn<TranslationEvents['connectionChanged']>(),
    };
  });

  afterEach(() => localStorage.clear());

  it('authenticates with the session token and subscribes once connected', () => {
    TestBed.inject(RealtimeService).watchTranslation('t1', events);
    expect(token()).toBe('token-1');
    expect(socket.emitted).toEqual([]);

    socket.fire('connect');
    expect(socket.emitted).toEqual([['subscribe', { translationId: 't1' }]]);
    expect(events.connectionChanged).toHaveBeenCalledWith(true);

    socket.fire('disconnect');
    expect(events.connectionChanged).toHaveBeenLastCalledWith(false);
  });

  it('subscribes straight away on a socket that is already connected', () => {
    socket.connected = true;
    TestBed.inject(RealtimeService).watchTranslation('t1', events);
    expect(socket.emitted).toEqual([['subscribe', { translationId: 't1' }]]);
  });

  it('passes on the events of the watched translation only', () => {
    TestBed.inject(RealtimeService).watchTranslation('t1', events);
    const cue = { id: 'c1', translationId: 't1' };
    socket.fire('cue.updated', cue);
    socket.fire('cue.locked', { id: 'c9', translationId: 'other' });
    socket.fire('cue.deleted', { id: 'c2' });
    socket.fire('cues.replaced', { count: 3 });
    socket.fire('translation.status', { status: 'approved' });

    expect(events.cueChanged).toHaveBeenCalledTimes(1);
    expect(events.cueChanged).toHaveBeenCalledWith(cue);
    expect(events.cueDeleted).toHaveBeenCalledWith('c2');
    expect(events.cuesReplaced).toHaveBeenCalled();
    expect(events.statusChanged).toHaveBeenCalledWith('approved');
  });

  it('stops listening and unsubscribes when the watch ends', () => {
    const stop = TestBed.inject(RealtimeService).watchTranslation('t1', events);
    stop();
    socket.fire('cue.updated', { id: 'c1', translationId: 't1' });
    expect(events.cueChanged).not.toHaveBeenCalled();
    expect(socket.emitted).toContainEqual(['unsubscribe', { translationId: 't1' }]);
  });

  it('disconnects when the user signs out', () => {
    TestBed.inject(RealtimeService).watchTranslation('t1', events);
    TestBed.inject(SessionService).logout();
    TestBed.tick();
    expect(socket.disconnected).toBe(true);
  });
});
