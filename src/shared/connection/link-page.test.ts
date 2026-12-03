import { describe, expect, it } from 'vitest';
import {
  connectLinkHeaders,
  renderConnectedPage,
  renderGonePage,
  renderPairingPage,
  renderStartPage,
  renderWaitingPage,
} from '@/shared/connection/link-page';

describe('connect link pages', () => {
  it('updates the QR in place without a full page refresh', () => {
    const page = renderPairingPage('<svg></svg>');

    expect(page).toContain('id="qr-slot"');
    expect(page).toContain('setInterval(pollConnection');
    expect(page).not.toContain('http-equiv="refresh"');
  });

  it('polls the waiting page until the QR appears', () => {
    const page = renderWaitingPage();

    expect(page).toContain('setInterval(pollConnection');
    expect(page).not.toContain('http-equiv="refresh"');
  });

  it('does not poll terminal or start pages', () => {
    expect(renderStartPage()).not.toContain('setInterval(pollConnection');
    expect(renderConnectedPage()).not.toContain('setInterval(pollConnection');
    expect(renderGonePage('expirado')).not.toContain('setInterval(pollConnection');
  });

  it('sets security headers', () => {
    const headers = connectLinkHeaders();

    expect(headers['Cache-Control']).toBe('no-store');
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Content-Security-Policy']).toContain("connect-src 'self'");
  });
});
