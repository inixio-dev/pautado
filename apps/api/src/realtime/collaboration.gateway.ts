// SPDX-License-Identifier: AGPL-3.0-only
import { Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { isValidObjectId, Model } from 'mongoose';
import type { Server, Socket } from 'socket.io';
import { AuthService } from '../auth/auth.service.js';
import { readCookie, SESSION_COOKIE } from '../auth/session-cookie.js';
import { AccessEvents } from '../common/access-events.js';
import type { AuthUser } from '../common/auth-user.js';
import { Translation } from '../database/schemas.js';
import { Metrics } from '../observability/metrics.js';
import { ProjectAccessService } from '../projects/project-access.service.js';

export type CollaborationEvent =
  | 'cue.created'
  | 'cue.updated'
  | 'cue.deleted'
  | 'cue.locked'
  | 'cue.unlocked'
  | 'cues.replaced'
  | 'translation.status';

interface ClientData {
  user: Promise<AuthUser | null>;
  projects: Map<string, string>;
}

const userRoom = (userId: string) => `user:${userId}`;

const room = (translationId: string) => `translation:${translationId}`;

@WebSocketGateway()
export class CollaborationGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(CollaborationGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly auth: AuthService,
    private readonly access: ProjectAccessService,
    @InjectModel(Translation.name)
    private readonly translations: Model<Translation>,
    private readonly metrics: Metrics,
    accessEvents: AccessEvents,
  ) {
    accessEvents.events.subscribe((event) => {
      if (event.type === 'sessions-revoked') {
        this.server?.in(userRoom(event.userId)).disconnectSockets(true);
      } else {
        void this.leaveProject(event.userId, event.projectId);
      }
    });
  }

  private async leaveProject(userId: string, projectId: string) {
    const sockets =
      (await this.server?.in(userRoom(userId)).fetchSockets()) ?? [];
    for (const socket of sockets) {
      const projects = (socket.data as ClientData).projects;
      for (const [translationId, project] of projects) {
        if (project === projectId) {
          socket.leave(room(translationId));
          projects.delete(translationId);
        }
      }
    }
  }

  handleDisconnect() {
    this.metrics.realtimeConnections.dec();
  }

  handleConnection(client: Socket) {
    this.metrics.realtimeConnections.inc();
    const auth: unknown = client.handshake.auth?.token;
    const token =
      typeof auth === 'string'
        ? auth
        : readCookie(client.handshake.headers, SESSION_COOKIE);
    const data = client.data as ClientData;
    data.projects = new Map();
    data.user = (
      typeof token === 'string'
        ? this.auth.verify(token)
        : Promise.reject(new Error())
    )
      .then(async (user) => {
        await client.join(userRoom(user.id));
        return user;
      })
      .catch(() => {
        this.logger.debug({ socketId: client.id }, 'Realtime client rejected');
        client.emit('unauthorized');
        client.disconnect(true);
        return null;
      });
  }

  @SubscribeMessage('subscribe')
  async subscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { translationId?: unknown },
  ) {
    const user = await (client.data as ClientData).user;
    const translationId = body?.translationId;
    if (
      !user ||
      typeof translationId !== 'string' ||
      !isValidObjectId(translationId)
    ) {
      return { ok: false, error: 'Translation not found' };
    }
    const translation = await this.translations.findById(translationId);
    try {
      if (!translation) throw new Error();
      await this.access.require(translation.project, user.id);
    } catch {
      return { ok: false, error: 'Translation not found' };
    }
    (client.data as ClientData).projects.set(
      translationId,
      translation.project.toString(),
    );
    await client.join(room(translationId));
    return { ok: true };
  }

  @SubscribeMessage('unsubscribe')
  async unsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { translationId?: unknown },
  ) {
    if (typeof body?.translationId === 'string') {
      (client.data as ClientData).projects.delete(body.translationId);
      await client.leave(room(body.translationId));
    }
    return { ok: true };
  }

  emit(translationId: string, event: CollaborationEvent, payload: unknown) {
    this.server?.to(room(translationId)).emit(event, payload);
  }
}
