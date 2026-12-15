// SPDX-License-Identifier: AGPL-3.0-only
import { InjectModel } from '@nestjs/mongoose';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { isValidObjectId, Model } from 'mongoose';
import type { Server, Socket } from 'socket.io';
import { AuthService } from '../auth/auth.service.js';
import type { AuthUser } from '../common/auth-user.js';
import { Translation } from '../database/schemas.js';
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
}

const room = (translationId: string) => `translation:${translationId}`;

@WebSocketGateway()
export class CollaborationGateway implements OnGatewayConnection {
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly auth: AuthService,
    private readonly access: ProjectAccessService,
    @InjectModel(Translation.name)
    private readonly translations: Model<Translation>,
  ) {}

  handleConnection(client: Socket) {
    const token: unknown = client.handshake.auth?.token;
    const data = client.data as ClientData;
    data.user = (
      typeof token === 'string'
        ? this.auth.verify(token)
        : Promise.reject(new Error())
    ).catch(() => {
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
    await client.join(room(translationId));
    return { ok: true };
  }

  @SubscribeMessage('unsubscribe')
  async unsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { translationId?: unknown },
  ) {
    if (typeof body?.translationId === 'string') {
      await client.leave(room(body.translationId));
    }
    return { ok: true };
  }

  emit(translationId: string, event: CollaborationEvent, payload: unknown) {
    this.server?.to(room(translationId)).emit(event, payload);
  }
}
