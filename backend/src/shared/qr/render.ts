import { toString as qrToString } from 'qrcode';
import {
  QR_REFRESH_SECONDS,
  QR_SVG_MARGIN,
  QR_SVG_TYPE,
  QR_SVG_WIDTH,
} from '@/shared/core/constants';

const HTML_CONTENT_TYPE = 'text/html; charset=utf-8';

export async function renderQrSvg(qr: string): Promise<string> {
  return qrToString(qr, {
    type: QR_SVG_TYPE,
    width: QR_SVG_WIDTH,
    margin: QR_SVG_MARGIN,
  });
}

export function renderQrPage(title: string, body: string, refresh: boolean): string {
  const refreshTag = refresh ? `<meta http-equiv="refresh" content="${QR_REFRESH_SECONDS}">` : '';
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  ${refreshTag}
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
</head>
<body>
  <main>${body}</main>
</body>
</html>`;
}

export function qrContentType(): string {
  return HTML_CONTENT_TYPE;
}
