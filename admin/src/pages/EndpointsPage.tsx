import { useEffect, useState, type ReactNode } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import type {
  CreatedEndpointResponse,
  EndpointRecord,
  EndpointRequestsResponse,
  EndpointTestResponse,
  EndpointsResponse,
} from '@/lib/api/types';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { Modal } from '@/components/ui/modal';
import { SkeletonPage } from '@/components/ui/skeleton';
import { useToastStore } from '@/stores/toast';

const EMPTY_FORM = {
  slug: '',
  name: '',
  enabled: true,
  rateLimitPerMinute: '60',
  requiredPaths: '',
  to: '',
  text: '',
  idempotencyKey: '',
  conditions: '[]',
};

function parseJson(value: string): unknown {
  return JSON.parse(value) as unknown;
}

export function EndpointsPage(): ReactNode {
  const addToast = useToastStore((state) => state.addToast);
  const [items, setItems] = useState<readonly EndpointRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<EndpointRecord | null>(null);
  const [created, setCreated] = useState<CreatedEndpointResponse | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [testFor, setTestFor] = useState<EndpointRecord | null>(null);
  const [testPayload, setTestPayload] = useState('{}');
  const [testResult, setTestResult] = useState<EndpointTestResponse | null>(null);
  const [requestsFor, setRequestsFor] = useState<EndpointRecord | null>(null);
  const [requests, setRequests] = useState<EndpointRequestsResponse | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const load = async (): Promise<void> => {
    const response = await apiRequest<EndpointsResponse>('/admin/endpoints');
    setItems(response.items);
    setError('');
  };

  useEffect(() => {
    let isMounted = true;
    const run = async (): Promise<void> => {
      try {
        await load();
      } catch (caught) {
        if (isMounted)
          setError(caught instanceof Error ? caught.message : 'Falha ao carregar endpoints');
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };
    void run();
    return () => {
      isMounted = false;
    };
  }, []);

  const save = async (): Promise<void> => {
    setIsBusy(true);
    try {
      const requiredPaths = form.requiredPaths
        .split('\n')
        .map((path) => path.trim())
        .filter((path) => path.length > 0);
      const conditions = parseJson(form.conditions);
      const body = {
        name: form.name.trim(),
        enabled: form.enabled,
        rateLimitPerMinute: Number(form.rateLimitPerMinute),
        requiredPaths,
        conditions,
        mapping: {
          to: form.to.trim(),
          text: form.text,
          ...(form.idempotencyKey.trim().length === 0
            ? {}
            : { idempotencyKey: form.idempotencyKey.trim() }),
        },
      };
      if (editing === null) {
        const response = await apiRequest<CreatedEndpointResponse>('/admin/endpoints', {
          method: 'POST',
          body: { ...body, slug: form.slug.trim() },
        });
        setCreated(response);
        addToast({ type: 'success', title: 'Endpoint criado' });
      } else {
        await apiRequest(`/admin/endpoints/${editing.slug}`, { method: 'PUT', body });
        addToast({ type: 'success', title: 'Endpoint atualizado' });
      }
      setShowCreate(false);
      setEditing(null);
      setForm(EMPTY_FORM);
      await load();
    } catch (caught) {
      addToast({
        type: 'error',
        title: editing === null ? 'Falha ao criar endpoint' : 'Falha ao atualizar endpoint',
        description: caught instanceof Error ? caught.message : 'Erro inesperado',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const edit = (endpoint: EndpointRecord): void => {
    setEditing(endpoint);
    setForm({
      slug: endpoint.slug,
      name: endpoint.name,
      enabled: endpoint.enabled,
      rateLimitPerMinute: String(endpoint.rateLimitPerMinute),
      requiredPaths: endpoint.requiredPaths.join('\n'),
      to: endpoint.mapping.to,
      text: endpoint.mapping.text,
      idempotencyKey: endpoint.mapping.idempotencyKey ?? '',
      conditions: JSON.stringify(endpoint.conditions, null, 2),
    });
    setShowCreate(true);
  };

  const resetForm = (): void => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowCreate(false);
  };

  const openCreate = (): void => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowCreate(true);
  };

  const rotate = async (endpoint: EndpointRecord): Promise<void> => {
    try {
      const response = await apiRequest<{ token: string; tokenPrefix: string }>(
        `/admin/endpoints/${endpoint.slug}/rotate-token`,
        { method: 'POST' },
      );
      setCreated({ endpoint, token: response.token });
      addToast({ type: 'success', title: 'Token rotacionado' });
    } catch (caught) {
      addToast({
        type: 'error',
        title: 'Falha ao rotacionar token',
        description: caught instanceof Error ? caught.message : 'Erro inesperado',
      });
    }
  };

  const remove = async (endpoint: EndpointRecord): Promise<void> => {
    const confirmed = window.confirm(`Excluir o endpoint ${endpoint.slug}?`);
    if (!confirmed) return;
    try {
      await apiRequest(`/admin/endpoints/${endpoint.slug}`, { method: 'DELETE' });
      await load();
      addToast({ type: 'success', title: 'Endpoint excluído' });
    } catch (caught) {
      addToast({
        type: 'error',
        title: 'Falha ao excluir endpoint',
        description: caught instanceof Error ? caught.message : 'Erro inesperado',
      });
    }
  };

  const runTest = async (): Promise<void> => {
    if (testFor === null) return;
    try {
      const response = await apiRequest<EndpointTestResponse>(
        `/admin/endpoints/${testFor.slug}/test`,
        { method: 'POST', body: { payload: parseJson(testPayload) } },
      );
      setTestResult(response);
    } catch (caught) {
      addToast({
        type: 'error',
        title: 'Falha no teste',
        description: caught instanceof Error ? caught.message : 'Erro inesperado',
      });
    }
  };

  const loadRequests = async (endpoint: EndpointRecord): Promise<void> => {
    try {
      const response = await apiRequest<EndpointRequestsResponse>(
        `/admin/endpoints/${endpoint.slug}/requests?limit=20`,
      );
      setRequests(response);
      setRequestsFor(endpoint);
    } catch (caught) {
      addToast({
        type: 'error',
        title: 'Falha ao carregar requests',
        description: caught instanceof Error ? caught.message : 'Erro inesperado',
      });
    }
  };

  if (isLoading) return <SkeletonPage />;

  return (
    <>
      <PageHeader
        title="Endpoints"
        description="Entradas HTTP configuráveis para mensagens WhatsApp."
        action={
          <div className="flex gap-2">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void load()}>
              <RefreshCw className="h-3.5 w-3.5" /> Atualizar
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" /> Novo endpoint
            </button>
          </div>
        }
      />
      <div className="page-content space-y-5">
        {error.length > 0 ? (
          <div className="alert alert-error">
            <p className="text-xs text-status-danger">{error}</p>
          </div>
        ) : null}
        {created !== null ? (
          <div className="rounded-[8px] border border-status-warning-border bg-status-warning-subtle p-4">
            <p className="text-sm font-semibold text-status-warning">
              Copie o token agora. Ele não será exibido novamente.
            </p>
            <div className="mt-2 flex gap-2">
              <code className="min-w-0 flex-1 break-all rounded-[6px] border border-border bg-card px-3 py-2 text-xs">
                {created.token}
              </code>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void navigator.clipboard.writeText(created.token)}
              >
                Copiar
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setCreated(null)}
              >
                Fechar
              </button>
            </div>
          </div>
        ) : null}
        {items.length === 0 ? (
          <EmptyState
            icon={Plus}
            title="Nenhum endpoint criado"
            description="Crie um endpoint para receber payloads externos."
          />
        ) : (
          <div className="space-y-2">
            {items.map((endpoint) => (
              <div
                key={endpoint.endpointId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-border bg-card p-4"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">{endpoint.name}</p>
                  <p className="font-mono text-xs text-muted-foreground">/hooks/{endpoint.slug}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {endpoint.enabled ? 'Ativo' : 'Inativo'} · {endpoint.rateLimitPerMinute}/min ·
                    token {endpoint.authTokenPrefix}…
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => edit(endpoint)}
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setTestFor(endpoint);
                      setTestResult(null);
                    }}
                  >
                    Testar
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => void loadRequests(endpoint)}
                  >
                    Histórico
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => void rotate(endpoint)}
                  >
                    Rotacionar
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm text-status-danger"
                    onClick={() => void remove(endpoint)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={showCreate}
        onOpenChange={(open) => {
          if (!open) resetForm();
        }}
        title={editing === null ? 'Novo endpoint' : `Editar ${editing.slug}`}
        description="Configure a entrada e o mapeamento para WhatsApp."
        className="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="form-group">
              <span className="form-label">Slug</span>
              <input
                className="field"
                value={form.slug}
                disabled={editing !== null}
                onChange={(event) => setForm({ ...form, slug: event.target.value })}
                placeholder="leads-site"
              />
            </label>
            <label className="form-group">
              <span className="form-label">Nome</span>
              <input
                className="field"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </label>
            <label className="form-group">
              <span className="form-label">Rate limit/min</span>
              <input
                className="field"
                type="number"
                value={form.rateLimitPerMinute}
                onChange={(event) => setForm({ ...form, rateLimitPerMinute: event.target.value })}
              />
            </label>
            <label className="form-group">
              <span className="form-label">Caminho do telefone</span>
              <input
                className="field"
                value={form.to}
                onChange={(event) => setForm({ ...form, to: event.target.value })}
                placeholder="body.telefone"
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
            />
            Endpoint ativo
          </label>
          <label className="form-group">
            <span className="form-label">Caminhos obrigatórios, um por linha</span>
            <textarea
              className="field min-h-20 max-h-40 resize-y"
              value={form.requiredPaths}
              onChange={(event) => setForm({ ...form, requiredPaths: event.target.value })}
            />
          </label>
          <label className="form-group">
            <span className="form-label">Caminho da idempotência</span>
            <input
              className="field"
              value={form.idempotencyKey}
              onChange={(event) => setForm({ ...form, idempotencyKey: event.target.value })}
              placeholder="body.deliveryId"
            />
          </label>
          <label className="form-group">
            <span className="form-label">Template</span>
            <textarea
              className="field min-h-40 max-h-72 resize-y"
              value={form.text}
              onChange={(event) => setForm({ ...form, text: event.target.value })}
              placeholder="Olá, {{body.nome}}!"
            />
          </label>
          <label className="form-group">
            <span className="form-label">Condições em JSON</span>
            <textarea
              className="field min-h-28 max-h-56 resize-y font-mono text-xs"
              value={form.conditions}
              onChange={(event) => setForm({ ...form, conditions: event.target.value })}
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={resetForm}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={isBusy}
              onClick={() => void save()}
            >
              {isBusy ? 'Salvando...' : editing === null ? 'Criar endpoint' : 'Salvar alterações'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={testFor !== null}
        onOpenChange={(open) => {
          if (!open) setTestFor(null);
        }}
        title={`Testar ${testFor?.slug ?? ''}`}
        className="max-w-2xl"
      >
        <div className="space-y-4">
          <textarea
            className="field min-h-48 font-mono text-xs"
            value={testPayload}
            onChange={(event) => setTestPayload(event.target.value)}
          />
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void runTest()}>
            Executar dry-run
          </button>
          {testResult !== null ? (
            <pre className="overflow-auto rounded-[6px] border border-border bg-muted/30 p-3 text-xs">
              {JSON.stringify(testResult, null, 2)}
            </pre>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={requestsFor !== null}
        onOpenChange={(open) => {
          if (!open) setRequestsFor(null);
        }}
        title={`Histórico ${requestsFor?.slug ?? ''}`}
        className="max-w-4xl"
      >
        {requests === null ? (
          <p className="text-sm text-muted-foreground">Carregando...</p>
        ) : requests.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum request registrado.</p>
        ) : (
          <div className="space-y-2">
            {requests.items.map((item) => (
              <div key={item.requestId} className="rounded-[6px] border border-border p-3 text-xs">
                <p className="font-mono text-muted-foreground">{item.requestId}</p>
                <p>
                  Ingresso: {item.requestStatus} · HTTP {item.httpStatus}
                </p>
                <p>
                  Mensagem: {item.messageStatus ?? 'MISSING'} {item.providerMessageId ?? ''}
                </p>
                <p className="text-muted-foreground">
                  {new Date(item.receivedAt).toLocaleString('pt-BR')} · {item.durationMs}ms ·{' '}
                  {item.payloadBytes} bytes
                </p>
                {(item.messageError ?? item.errorMessage) ? (
                  <p className="text-status-danger">{item.messageError ?? item.errorMessage}</p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Modal>
    </>
  );
}
