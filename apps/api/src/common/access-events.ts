// SPDX-License-Identifier: AGPL-3.0-only
import { Global, Injectable, Module } from '@nestjs/common';
import { Subject } from 'rxjs';

export type AccessEvent =
  | { type: 'sessions-revoked'; userId: string }
  | { type: 'left-project'; userId: string; projectId: string };

@Injectable()
export class AccessEvents {
  private readonly subject = new Subject<AccessEvent>();
  readonly events = this.subject.asObservable();

  sessionsRevoked(userId: string) {
    this.subject.next({ type: 'sessions-revoked', userId });
  }

  leftProject(userId: string, projectId: string) {
    this.subject.next({ type: 'left-project', userId, projectId });
  }
}

@Global()
@Module({ providers: [AccessEvents], exports: [AccessEvents] })
export class AccessEventsModule {}
