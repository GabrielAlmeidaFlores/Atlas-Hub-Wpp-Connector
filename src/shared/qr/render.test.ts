import { describe, expect, it } from 'vitest';
import { renderQrPage, renderQrSvg } from '@/shared/qr/render';

describe('QR rendering', () => {
  it('renders an SVG with the configured width', async () => {
    const svg = await renderQrSvg('qr-value');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('width="220"');
  });

  it('renders an HTML page with refresh', () => {
    const page = renderQrPage('Título', '<p>Conteúdo</p>', true);
    expect(page).toContain('Título');
    expect(page).toContain('Conteúdo');
    expect(page).toContain('http-equiv="refresh"');
  });

  it('renders an HTML page without refresh', () => {
    const page = renderQrPage('Título', '<p>Conteúdo</p>', false);
    expect(page).not.toContain('http-equiv="refresh"');
  });
});
