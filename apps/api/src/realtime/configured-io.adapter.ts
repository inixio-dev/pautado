// SPDX-License-Identifier: AGPL-3.0-only
import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { ServerOptions } from 'socket.io';

export class ConfiguredIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly origins: string[],
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, {
      ...options,
      cors: this.origins.length > 0 ? { origin: this.origins } : undefined,
      allowRequest: (request, callback) => {
        const origin = request.headers.origin;
        let sameHost = false;
        try {
          sameHost =
            origin !== undefined &&
            new URL(origin).host === request.headers.host;
        } catch {
          sameHost = false;
        }
        callback(
          null,
          origin === undefined || sameHost || this.origins.includes(origin),
        );
      },
    } as ServerOptions);
  }
}
