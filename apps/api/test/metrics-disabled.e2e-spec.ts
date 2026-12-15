// SPDX-License-Identifier: AGPL-3.0-only
import { useTestApp } from './helpers.js';

const { api } = useTestApp();

it('hides the metrics endpoint when no token is configured', async () => {
  await api().get('/metrics').expect(404);
});
