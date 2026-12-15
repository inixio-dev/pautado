// SPDX-License-Identifier: AGPL-3.0-only
import { redactUrl } from '../src/observability/observability.module.js';
import { useTestApp } from './helpers.js';

const TOKEN = 'metrics-token-for-tests';
const { api, register } = useTestApp({ METRICS_TOKEN: TOKEN });

describe('observability', () => {
  it('gives every response a request id and keeps a valid incoming one', async () => {
    const generated = await api().get('/health').expect(200);
    expect(generated.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    const kept = await api()
      .get('/health')
      .set('x-request-id', 'trace-123')
      .expect(200);
    expect(kept.headers['x-request-id']).toBe('trace-123');
    const replaced = await api()
      .get('/health')
      .set('x-request-id', 'bad id with spaces')
      .expect(200);
    expect(replaced.headers['x-request-id']).not.toBe('bad id with spaces');
  });

  it('serves Prometheus metrics only with the token', async () => {
    await register('someone');
    await api().get('/projects').expect(401);
    await api().get('/metrics').expect(401);
    await api()
      .get('/metrics')
      .set('Authorization', 'Bearer wrong-token-value')
      .expect(401);
    const res = await api()
      .get('/metrics')
      .set('Authorization', `Bearer ${TOKEN}`)
      .expect(200);
    expect(res.headers['content-type']).toMatch(/^text\/plain/);
    expect(res.text).toContain(
      'pautado_http_request_duration_seconds_count{method="POST",route="/auth/register",status="201"} 1',
    );
    expect(res.text).toContain(
      'pautado_http_request_duration_seconds_count{method="GET",route="/projects",status="401"} 1',
    );
    expect(res.text).toContain(
      'pautado_transactions_total{name="auth.register",outcome="committed"} 1',
    );
    expect(res.text).toContain('pautado_process_cpu_seconds_total');
  });

  it('keeps invitation tokens out of the logs', () => {
    expect(
      redactUrl('/invitations/abcDEF123_-abcDEF123_-abcDEF123_-/accept'),
    ).toBe('/invitations/[redacted]/accept');
    expect(redactUrl('/projects/1/invitations/66aa')).toBe(
      '/projects/1/invitations/[redacted]',
    );
    expect(redactUrl('/projects/1')).toBe('/projects/1');
  });
});
