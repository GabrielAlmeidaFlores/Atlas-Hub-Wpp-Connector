import { QR_REFRESH_SECONDS } from '@/shared/core/constants';

const HTML_CONTENT_TYPE = 'text/html; charset=utf-8';
const CACHE_CONTROL_HEADER = 'Cache-Control';
const NO_STORE = 'no-store';
const REFERRER_POLICY_HEADER = 'Referrer-Policy';
const NO_REFERRER = 'no-referrer';
const CONTENT_TYPE_OPTIONS_HEADER = 'X-Content-Type-Options';
const NO_SNIFF = 'nosniff';
const FRAME_OPTIONS_HEADER = 'X-Frame-Options';
const DENY = 'DENY';
const CONTENT_SECURITY_POLICY_HEADER = 'Content-Security-Policy';
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "img-src 'self' data:",
  "style-src 'unsafe-inline'",
  "script-src 'unsafe-inline'",
  "connect-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join('; ');
const TITLE = 'Atlas Hub WhatsApp';
const ERROR_LABEL = 'Erro';
const CONNECT_LABEL = 'Conectar WhatsApp';
const RETRY_LABEL = 'Tentar novamente';
const ESCAPE_ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const PAGE_STYLE = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; }
  main { min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 24px; text-align: center; }
  h1 { font-size: 20px; margin: 0; }
  p { margin: 0; color: #475569; max-width: 420px; }
  button { border: 0; border-radius: 8px; background: #0f172a; color: #fff; font-size: 15px; font-weight: 600; padding: 12px 20px; cursor: pointer; }
  button:disabled { opacity: 0.6; cursor: wait; }
  .qr { width: 240px; max-width: 80vw; }
  .error { color: #b91c1c; }
`;

export function connectLinkContentType(): string {
  return HTML_CONTENT_TYPE;
}

export function connectLinkHeaders(): Record<string, string> {
  return {
    'Content-Type': HTML_CONTENT_TYPE,
    [CACHE_CONTROL_HEADER]: NO_STORE,
    [REFERRER_POLICY_HEADER]: NO_REFERRER,
    [CONTENT_TYPE_OPTIONS_HEADER]: NO_SNIFF,
    [FRAME_OPTIONS_HEADER]: DENY,
    [CONTENT_SECURITY_POLICY_HEADER]: CONTENT_SECURITY_POLICY,
  };
}

export function escapeHtml(value: string): string {
  let result = value;
  for (const [character, entity] of Object.entries(ESCAPE_ENTITIES)) {
    result = result.replaceAll(character, entity);
  }
  return result;
}

function page(body: string, refresh: boolean): string {
  const refreshTag = refresh ? `<meta http-equiv="refresh" content="${QR_REFRESH_SECONDS}">` : '';
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  ${refreshTag}
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${TITLE}</title>
  <style>${PAGE_STYLE}</style>
</head>
<body>
  <main>${body}</main>
</body>
</html>`;
}

export function renderStartPage(): string {
  const body = `
    <h1>Conectar WhatsApp</h1>
    <p>Ao continuar, o WhatsApp atual do conector será substituído por este novo número.</p>
    <button id="connect" type="button">${CONNECT_LABEL}</button>
    <p id="error" class="error"></p>
    <script>
      const button = document.getElementById('connect');
      const error = document.getElementById('error');
      button.addEventListener('click', async function () {
        button.disabled = true;
        error.textContent = '';
        try {
          const response = await fetch(location.pathname.replace(/\\/$/, '') + '/start', { method: 'POST' });
          if (response.ok) {
            location.reload();
            return;
          }
          button.disabled = false;
          error.textContent = 'Não foi possível iniciar o pareamento.';
        } catch (caught) {
          button.disabled = false;
          error.textContent = 'Não foi possível iniciar o pareamento.';
        }
      });
    </script>
  `;
  return page(body, false);
}

export function renderPairingPage(svg: string): string {
  const body = `
    <h1>Escaneie o QR Code</h1>
    <p>No WhatsApp do celular, abra Dispositivos conectados e escaneie o código abaixo.</p>
    <div class="qr">${svg}</div>
  `;
  return page(body, true);
}

export function renderWaitingPage(): string {
  const body = `
    <h1>Gerando QR Code</h1>
    <p>Aguarde alguns segundos. A página atualiza automaticamente.</p>
  `;
  return page(body, true);
}

export function renderConnectedPage(): string {
  const body = `
    <h1>WhatsApp conectado</h1>
    <p>Este link não pode mais ser usado para conectar outro número.</p>
  `;
  return page(body, false);
}

export function renderGonePage(reason: string): string {
  const body = `
    <h1>Link indisponível</h1>
    <p>${escapeHtml(reason)}</p>
  `;
  return page(body, false);
}

export function renderErrorPage(reason: string): string {
  const body = `
    <h1>${ERROR_LABEL}</h1>
    <p>${escapeHtml(reason)}</p>
    <button type="button" onclick="location.reload()">${RETRY_LABEL}</button>
  `;
  return page(body, false);
}
