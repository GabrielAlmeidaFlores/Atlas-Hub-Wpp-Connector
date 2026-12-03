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
const POLL_INTERVAL_MS = 3_000;
const POLL_SCRIPT = `
  async function pollConnection() {
    try {
      const response = await fetch(location.pathname, { cache: 'no-store' });
      const html = await response.text();
      const nextDocument = new DOMParser().parseFromString(html, 'text/html');
      const nextQr = nextDocument.querySelector('#qr-slot');
      const currentQr = document.getElementById('qr-slot');
      if (nextQr !== null && currentQr !== null) {
        if (nextQr.innerHTML !== currentQr.innerHTML) {
          currentQr.innerHTML = nextQr.innerHTML;
        }
        return;
      }
      const nextContent = nextDocument.querySelector('.content');
      const currentContent = document.querySelector('.content');
      if (nextContent !== null && currentContent !== null && nextContent.innerHTML !== currentContent.innerHTML) {
        currentContent.innerHTML = nextContent.innerHTML;
      }
    } catch (error) {
      return;
    }
  }
  setInterval(pollConnection, ${POLL_INTERVAL_MS});
`;
const ERROR_LABEL = 'Algo deu errado';
const CONNECT_LABEL = 'Conectar WhatsApp';
const RETRY_LABEL = 'Tentar novamente';
const BRAND_LABEL = 'ATLAS HUB';
const ICON_KIND_DEFAULT = 'default';
const EMPTY_CLASS = '';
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
  body {
    margin: 0;
    min-height: 100vh;
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    background:
      radial-gradient(circle at 15% 10%, rgba(196,144,32,.12), transparent 32rem),
      radial-gradient(circle at 85% 90%, rgba(27,43,94,.12), transparent 34rem),
      #f4f6fa;
    color: #0f172a;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }
  .sheet {
    width: 100%;
    max-width: 440px;
    background: #fff;
    border: 1px solid #e2e8f0;
    border-radius: 16px;
    box-shadow: 0 20px 50px rgba(15,23,42,.12);
    padding: 32px 28px;
    animation: fadeUp .35s ease-out both;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 28px;
    color: #1B2B5E;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: .22em;
  }
  .brand-mark {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 8px;
    background: #1B2B5E;
    color: #fff;
    letter-spacing: 0;
    font-size: 13px;
  }
  .content { text-align: center; }
  .icon {
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    margin: 0 auto 18px;
    border-radius: 50%;
    background: #f0f4ff;
    color: #1B2B5E;
  }
  .icon.success { background: #f0fdf4; color: #16a34a; animation: pop .45s cubic-bezier(.2,1.4,.4,1) both; }
  .icon.warning { background: #fffbeb; color: #d97706; }
  h1 { font-size: 21px; line-height: 1.25; margin: 0 0 8px; }
  p { margin: 0; color: #64748b; font-size: 13.5px; line-height: 1.6; }
  .hint { margin-top: 14px; font-size: 12px; color: #94a3b8; }
  .button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    width: 100%;
    margin-top: 22px;
    border: 0;
    border-radius: 10px;
    background: #1B2B5E;
    color: #fff;
    font-size: 14px;
    font-weight: 600;
    padding: 13px 18px;
    cursor: pointer;
    transition: transform .18s ease, box-shadow .18s ease, opacity .18s ease;
  }
  .button:hover { transform: translateY(-1px); box-shadow: 0 10px 22px rgba(27,43,94,.22); }
  .button:disabled { opacity: .65; cursor: wait; transform: none; box-shadow: none; }
  .button.secondary { background: #e8eef8; color: #1B2B5E; }
  .notice {
    margin-top: 18px;
    padding: 12px;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    background: #f8fafc;
    font-size: 11.5px;
    color: #64748b;
    text-align: left;
  }
  .steps { margin: 16px 0 0; padding: 0; list-style: none; text-align: left; display: grid; gap: 10px; }
  .steps li { display: flex; gap: 10px; font-size: 12px; color: #64748b; }
  .step-number {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    flex: 0 0 20px;
    border-radius: 50%;
    background: #f0f4ff;
    color: #1B2B5E;
    font-size: 10px;
    font-weight: 700;
  }
  .qr-frame {
    margin: 18px auto 6px;
    width: 240px;
    max-width: 100%;
    padding: 12px;
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    background: #fff;
    animation: pop .4s cubic-bezier(.2,1.2,.4,1) both;
  }
  .qr-frame svg { display: block; width: 100%; height: auto; }
  .loader {
    position: relative;
    width: 150px;
    height: 150px;
    margin: 8px auto 20px;
    display: grid;
    place-items: center;
  }
  .loader::before, .loader::after {
    content: "";
    position: absolute;
    border-radius: 50%;
    border: 2px solid rgba(27,43,94,.10);
  }
  .loader::before { inset: 0; animation: pulse 1.8s ease-out infinite; }
  .loader::after { inset: 18px; border-color: rgba(196,144,32,.22); animation: pulse 1.8s .4s ease-out infinite; }
  .spinner {
    width: 42px;
    height: 42px;
    border-radius: 50%;
    border: 3px solid #e0e7ff;
    border-top-color: #1B2B5E;
    animation: spin .8s linear infinite;
  }
  .dots { display: inline-flex; gap: 4px; vertical-align: middle; }
  .dots span {
    width: 4px; height: 4px; border-radius: 50%; background: #94a3b8;
    animation: bounce 1.2s infinite ease-in-out;
  }
  .dots span:nth-child(2) { animation-delay: .15s; }
  .dots span:nth-child(3) { animation-delay: .3s; }
  @keyframes fadeUp { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes pop { from { opacity: 0; transform: scale(.92); } to { opacity: 1; transform: scale(1); } }
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes pulse { 0% { transform: scale(.9); opacity: .7; } 70% { transform: scale(1.08); opacity: 0; } 100% { opacity: 0; } }
  @keyframes bounce { 0%, 80%, 100% { transform: translateY(0); opacity: .5; } 40% { transform: translateY(-4px); opacity: 1; } }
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
  const liveScript = refresh ? `<script>${POLL_SCRIPT}</script>` : '';
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>${TITLE}</title>
  <style>${PAGE_STYLE}</style>
</head>
<body>
  <main class="sheet" aria-live="polite">
    <div class="brand"><span class="brand-mark">AH</span>${BRAND_LABEL}</div>
    <div class="content">${body}</div>
  </main>
  ${liveScript}
</body>
</html>`;
}

function icon(kind: 'default' | 'success' | 'warning', svg: string): string {
  const isDefault = kind === ICON_KIND_DEFAULT;
  const className = isDefault ? EMPTY_CLASS : kind;
  return `<div class="icon ${className}">${svg}</div>`;
}

const LINK_ICON = `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;
const CHECK_ICON = `<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
const WARNING_ICON = `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`;

export function renderStartPage(): string {
  const body = `
    ${icon('default', LINK_ICON)}
    <h1>Conectar WhatsApp</h1>
    <p>Ao continuar, o WhatsApp atual do conector será substituído por este novo número.</p>
    <button id="connect" class="button" type="button">${CONNECT_LABEL}</button>
    <p id="error" class="hint" role="alert"></p>
    <div class="notice">O link é de uso único e expira automaticamente. Envie apenas para pessoa de confiança.</div>
    <script>
      const button = document.getElementById('connect');
      const error = document.getElementById('error');
      button.addEventListener('click', async function () {
        button.disabled = true;
        button.textContent = 'Iniciando...';
        error.textContent = '';
        try {
          const response = await fetch(location.pathname.replace(/\\/$/, '') + '/start', { method: 'POST' });
          if (response.ok) {
            location.reload();
            return;
          }
          button.disabled = false;
          button.textContent = '${CONNECT_LABEL}';
          error.textContent = 'Não foi possível iniciar o pareamento.';
        } catch (caught) {
          button.disabled = false;
          button.textContent = '${CONNECT_LABEL}';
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
    <p>Abra o WhatsApp do celular em Dispositivos conectados e escaneie o código.</p>
    <div class="qr-frame" id="qr-slot">${svg}</div>
    <ol class="steps">
      <li><span class="step-number">1</span>Abra o WhatsApp no celular.</li>
      <li><span class="step-number">2</span>Toque em Dispositivos conectados.</li>
      <li><span class="step-number">3</span>Escolha Conectar dispositivo e escaneie.</li>
    </ol>
  `;
  return page(body, true);
}

export function renderWaitingPage(): string {
  const body = `
    <div class="loader"><div class="spinner"></div></div>
    <h1>Gerando QR Code</h1>
    <p>Isso leva alguns segundos. A página atualiza automaticamente<span class="dots"><span></span><span></span><span></span></span></p>
  `;
  return page(body, true);
}

export function renderConnectedPage(): string {
  const body = `
    ${icon('success', CHECK_ICON)}
    <h1>WhatsApp conectado</h1>
    <p>Este link não pode mais ser usado para conectar outro número.</p>
    <div class="notice">Você já pode fechar esta página.</div>
  `;
  return page(body, false);
}

export function renderGonePage(reason: string): string {
  const body = `
    ${icon('warning', WARNING_ICON)}
    <h1>Link indisponível</h1>
    <p>${escapeHtml(reason)}</p>
  `;
  return page(body, false);
}

export function renderErrorPage(reason: string): string {
  const body = `
    ${icon('warning', WARNING_ICON)}
    <h1>${ERROR_LABEL}</h1>
    <p>${escapeHtml(reason)}</p>
    <button type="button" class="button" onclick="location.reload()">${RETRY_LABEL}</button>
  `;
  return page(body, false);
}
