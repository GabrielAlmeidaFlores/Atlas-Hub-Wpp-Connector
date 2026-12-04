import { useEffect, useState, type ReactNode } from 'react';
import { Copy, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import type {
  CreatedEndpointResponse,
  EndpointRecord,
  EndpointRequestsResponse,
  EndpointSelectionStrategy,
  EndpointTestResponse,
  EndpointsResponse,
} from '@/lib/api/types';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { Modal } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Textarea, Checkbox } from '@/components/ui/field';
import { IconButton } from '@/components/ui/icon-button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select } from '@/components/ui/select';
import { ToggleChip } from '@/components/ui/toggle-chip';
import { FormSection } from '@/components/ui/form-section';
import { useToastStore } from '@/stores/toast';

interface VariantForm {
  readonly variantId: string;
  readonly text: string;
  readonly weight: string;
  readonly enabled: boolean;
  readonly scheduleEnabled: boolean;
  readonly days: readonly number[];
  readonly start: string;
  readonly end: string;
}

const DAY_OPTIONS = [
  { value: 1, label: 'Seg' },
  { value: 2, label: 'Ter' },
  { value: 3, label: 'Qua' },
  { value: 4, label: 'Qui' },
  { value: 5, label: 'Sex' },
  { value: 6, label: 'Sáb' },
  { value: 7, label: 'Dom' },
] as const;

const STRATEGY_OPTIONS: ReadonlyArray<{ value: EndpointSelectionStrategy; label: string }> = [
  { value: 'fixed', label: 'Fixa (primeira)' },
  { value: 'random', label: 'Aleatória' },
  { value: 'weighted', label: 'Ponderada' },
  { value: 'time_window', label: 'Por horário' },
  { value: 'round_robin', label: 'Rodízio' },
];

const DEFAULT_TIMEZONE = 'America/Sao_Paulo';
const DEFAULT_WEIGHT = '1';
const DEFAULT_START = '08:00';
const DEFAULT_END = '18:00';
const VARIANT_WEIGHT_MIN = 1;
const VARIANT_WEIGHT_MAX = 1000;

function newVariant(): VariantForm {
  return {
    variantId: crypto.randomUUID(),
    text: '',
    weight: DEFAULT_WEIGHT,
    enabled: true,
    scheduleEnabled: false,
    days: [1, 2, 3, 4, 5],
    start: DEFAULT_START,
    end: DEFAULT_END,
  };
}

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
  messageMode: 'text' as 'text' | 'variants',
  strategy: 'fixed' as EndpointSelectionStrategy,
  timezone: DEFAULT_TIMEZONE,
  fallbackVariantId: '',
  variants: [] as readonly VariantForm[],
};

function parseJson(value: string): unknown {
  return JSON.parse(value) as unknown;
}

function toVariantForm(variant: {
  readonly variantId: string;
  readonly text: string;
  readonly weight?: number;
  readonly enabled?: boolean;
  readonly schedule?: {
    readonly days: readonly number[];
    readonly start: string;
    readonly end: string;
  };
}): VariantForm {
  const schedule = variant.schedule;
  const hasSchedule = schedule !== undefined;
  return {
    variantId: variant.variantId,
    text: variant.text,
    weight: String(variant.weight ?? 1),
    enabled: variant.enabled ?? true,
    scheduleEnabled: hasSchedule,
    days: schedule?.days ?? [1, 2, 3, 4, 5],
    start: schedule?.start ?? DEFAULT_START,
    end: schedule?.end ?? DEFAULT_END,
  };
}

function toVariantPayload(variant: VariantForm, includeSchedule: boolean): Record<string, unknown> {
  const hasSchedule = includeSchedule && variant.scheduleEnabled;
  return {
    variantId: variant.variantId,
    text: variant.text,
    weight: Number(variant.weight),
    enabled: variant.enabled,
    ...(hasSchedule
      ? {
          schedule: {
            days: variant.days,
            start: variant.start,
            end: variant.end,
          },
        }
      : {}),
  };
}

function toggleDay(days: readonly number[], day: number): readonly number[] {
  const hasDay = days.includes(day);
  if (hasDay) {
    return days.filter((item) => item !== day);
  }
  return [...days, day].sort((first, second) => first - second);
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
  const [testNow, setTestNow] = useState('');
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
      const isVariantsMode = form.messageMode === 'variants';
      const hasVariants = form.variants.length > 0;
      if (isVariantsMode && !hasVariants) {
        throw new Error('Adicione ao menos uma variante.');
      }
      const hasEnabledVariant = form.variants.some((variant) => variant.enabled);
      if (isVariantsMode && !hasEnabledVariant) {
        throw new Error('Mantenha ao menos uma variante ativa.');
      }
      const hasEmptyVariantText = form.variants.some((variant) => variant.text.trim().length === 0);
      if (isVariantsMode && hasEmptyVariantText) {
        throw new Error('Preencha o texto de todas as variantes.');
      }
      const hasInvalidVariantWeight = form.variants.some((variant) => {
        const weight = Number(variant.weight);
        const isInteger = Number.isInteger(weight);
        const isInRange = weight >= VARIANT_WEIGHT_MIN && weight <= VARIANT_WEIGHT_MAX;
        return !isInteger || !isInRange;
      });
      if (isVariantsMode && hasInvalidVariantWeight) {
        throw new Error('Informe um peso inteiro entre 1 e 1000.');
      }
      const isTimeWindow = form.strategy === 'time_window';
      const hasFallback = form.fallbackVariantId.length > 0;
      const fallbackVariant = form.variants.find(
        (variant) => variant.variantId === form.fallbackVariantId,
      );
      const hasEnabledFallback = fallbackVariant !== undefined && fallbackVariant.enabled;
      if (isVariantsMode && isTimeWindow && !hasEnabledFallback) {
        throw new Error('Selecione uma variante de fallback ativa.');
      }
      const hasScheduledVariant = form.variants.some((variant) => variant.scheduleEnabled);
      if (isVariantsMode && isTimeWindow && !hasScheduledVariant) {
        throw new Error('Ative a janela de horário em ao menos uma variante.');
      }
      const conditions = parseJson(form.conditions);
      const idempotencyKey = form.idempotencyKey.trim();
      const hasIdempotencyKey = idempotencyKey.length > 0;
      const mappingBase = {
        to: form.to.trim(),
        ...(hasIdempotencyKey ? { idempotencyKey } : {}),
      };
      const timezone = form.timezone.trim().length > 0 ? form.timezone.trim() : DEFAULT_TIMEZONE;
      const mapping = isVariantsMode
        ? {
            ...mappingBase,
            variants: form.variants.map((variant) => toVariantPayload(variant, isTimeWindow)),
            selection: {
              strategy: form.strategy,
              timezone,
              ...(hasFallback ? { fallbackVariantId: form.fallbackVariantId } : {}),
            },
          }
        : { ...mappingBase, text: form.text };
      const body = {
        name: form.name.trim(),
        enabled: form.enabled,
        rateLimitPerMinute: Number(form.rateLimitPerMinute),
        requiredPaths,
        conditions,
        mapping,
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
    const variants = endpoint.mapping.variants ?? [];
    const hasVariants = variants.length > 0;
    const selection = endpoint.mapping.selection;
    setEditing(endpoint);
    setForm({
      slug: endpoint.slug,
      name: endpoint.name,
      enabled: endpoint.enabled,
      rateLimitPerMinute: String(endpoint.rateLimitPerMinute),
      requiredPaths: endpoint.requiredPaths.join('\n'),
      to: endpoint.mapping.to,
      text: endpoint.mapping.text ?? '',
      idempotencyKey: endpoint.mapping.idempotencyKey ?? '',
      conditions: JSON.stringify(endpoint.conditions, null, 2),
      messageMode: hasVariants ? 'variants' : 'text',
      strategy: selection?.strategy ?? 'fixed',
      timezone: selection?.timezone ?? DEFAULT_TIMEZONE,
      fallbackVariantId: selection?.fallbackVariantId ?? '',
      variants: variants.map(toVariantForm),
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

  const addVariant = (): void => {
    setForm((current) => ({ ...current, variants: [...current.variants, newVariant()] }));
  };

  const updateVariant = (index: number, patch: Partial<VariantForm>): void => {
    setForm((current) => {
      const variants = current.variants.map((variant, position) => {
        const isTarget = position === index;
        if (!isTarget) {
          return variant;
        }
        return { ...variant, ...patch };
      });
      return { ...current, variants };
    });
  };

  const removeVariant = (index: number): void => {
    setForm((current) => ({
      ...current,
      variants: current.variants.filter((_variant, position) => position !== index),
    }));
  };

  const duplicateVariant = (index: number): void => {
    const source = form.variants[index];
    const isMissing = source === undefined;
    if (isMissing) {
      return;
    }
    const copy: VariantForm = { ...source, variantId: crypto.randomUUID() };
    setForm((current) => ({ ...current, variants: [...current.variants, copy] }));
  };

  const toggleVariantDay = (index: number, day: number): void => {
    const variant = form.variants[index];
    const isMissing = variant === undefined;
    if (isMissing) {
      return;
    }
    updateVariant(index, { days: toggleDay(variant.days, day) });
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
      const hasNow = testNow.trim().length > 0;
      const response = await apiRequest<EndpointTestResponse>(
        `/admin/endpoints/${testFor.slug}/test`,
        {
          method: 'POST',
          body: {
            payload: parseJson(testPayload),
            ...(hasNow ? { now: new Date(testNow).toISOString() } : {}),
          },
        },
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

  const header = (
    <PageHeader
      title="Endpoints"
      description="Entradas HTTP configuráveis para mensagens WhatsApp."
      action={
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={isLoading} onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" /> Atualizar
          </Button>
          <Button variant="primary" size="sm" disabled={isLoading} onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" /> Novo endpoint
          </Button>
        </div>
      }
    />
  );

  if (isLoading) {
    return (
      <>
        {header}
        <div className="page-content space-y-5">
          <div className="space-y-2">
            {[0, 1, 2].map((item) => (
              <Card key={item} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Skeleton className="h-[25px] w-40" />
                    <Skeleton className="h-5 w-14 rounded-full" />
                  </div>
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-[17px] w-64" />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Skeleton className="h-8 w-[68px]" />
                  <Skeleton className="h-8 w-[58px]" />
                  <Skeleton className="h-8 w-[76px]" />
                  <Skeleton className="h-8 w-[86px]" />
                  <Skeleton className="h-8 w-8" />
                </div>
              </Card>
            ))}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {header}
      <div className="page-content space-y-5">
        {error.length > 0 ? <Alert>{error}</Alert> : null}
        {created !== null ? (
          <Alert tone="warning" title="Copie o token agora. Ele não será exibido novamente.">
            <div className="mt-2 flex gap-2">
              <code className="min-w-0 flex-1 break-all rounded-[6px] border border-border bg-card px-3 py-2 text-xs">
                {created.token}
              </code>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void navigator.clipboard.writeText(created.token)}
              >
                Copiar
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setCreated(null)}>
                Fechar
              </Button>
            </div>
          </Alert>
        ) : null}
        {items.length === 0 ? (
          <EmptyState
            icon={Plus}
            title="Nenhum endpoint criado"
            description="Crie um endpoint para receber payloads externos."
            size="sm"
            action={
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" /> Criar endpoint
              </Button>
            }
          />
        ) : (
          <div className="space-y-2">
            {items.map((endpoint) => (
              <Card
                key={endpoint.endpointId}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-foreground">{endpoint.name}</p>
                    <Badge tone={endpoint.enabled ? 'success' : 'neutral'}>
                      {endpoint.enabled ? 'Ativo' : 'Inativo'}
                    </Badge>
                  </div>
                  <p className="font-mono text-xs text-muted-foreground">/hooks/{endpoint.slug}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {endpoint.rateLimitPerMinute}/min · token {endpoint.authTokenPrefix}…
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button variant="outline" size="sm" onClick={() => edit(endpoint)}>
                    Editar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setTestFor(endpoint);
                      setTestResult(null);
                      setTestNow('');
                    }}
                  >
                    Testar
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => void loadRequests(endpoint)}>
                    Histórico
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => void rotate(endpoint)}>
                    Rotacionar
                  </Button>
                  <IconButton
                    label="Excluir endpoint"
                    variant="ghost"
                    className="text-status-danger"
                    onClick={() => void remove(endpoint)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </IconButton>
                </div>
              </Card>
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
            <Field label="Slug" htmlFor="endpoint-slug" required>
              <Input
                id="endpoint-slug"
                value={form.slug}
                disabled={editing !== null}
                onChange={(event) => setForm({ ...form, slug: event.target.value })}
                placeholder="leads-site"
              />
            </Field>
            <Field label="Nome" htmlFor="endpoint-name" required>
              <Input
                id="endpoint-name"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </Field>
            <Field label="Rate limit/min" htmlFor="endpoint-rate-limit">
              <Input
                id="endpoint-rate-limit"
                type="number"
                value={form.rateLimitPerMinute}
                onChange={(event) => setForm({ ...form, rateLimitPerMinute: event.target.value })}
              />
            </Field>
            <Field label="Caminho do telefone" htmlFor="endpoint-to" required>
              <Input
                id="endpoint-to"
                value={form.to}
                onChange={(event) => setForm({ ...form, to: event.target.value })}
                placeholder="body.telefone"
              />
            </Field>
          </div>
          <Checkbox
            label="Endpoint ativo"
            checked={form.enabled}
            onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
          />
          <Field label="Caminhos obrigatórios, um por linha" htmlFor="endpoint-required-paths">
            <Textarea
              id="endpoint-required-paths"
              className="min-h-20 max-h-40 resize-y"
              value={form.requiredPaths}
              onChange={(event) => setForm({ ...form, requiredPaths: event.target.value })}
            />
          </Field>
          <Field label="Caminho da idempotência" htmlFor="endpoint-idempotency">
            <Input
              id="endpoint-idempotency"
              value={form.idempotencyKey}
              onChange={(event) => setForm({ ...form, idempotencyKey: event.target.value })}
              placeholder="body.deliveryId"
            />
          </Field>
          <FormSection
            title="Mensagem"
            action={
              <SegmentedControl
                value={form.messageMode}
                ariaLabel="Modo da mensagem"
                options={[
                  { value: 'text', label: 'Texto fixo' },
                  { value: 'variants', label: 'Variações' },
                ]}
                onChange={(value) =>
                  setForm({
                    ...form,
                    messageMode: value,
                    variants:
                      value === 'variants' && form.variants.length === 0
                        ? [newVariant()]
                        : form.variants,
                  })
                }
              />
            }
          >
            {form.messageMode === 'text' ? (
              <Field label="Template" htmlFor="endpoint-template">
                <Textarea
                  id="endpoint-template"
                  className="min-h-40 max-h-72 resize-y"
                  value={form.text}
                  onChange={(event) => setForm({ ...form, text: event.target.value })}
                  placeholder="Olá, {{body.nome}}!"
                />
              </Field>
            ) : (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Estratégia" htmlFor="endpoint-strategy">
                    <Select
                      id="endpoint-strategy"
                      value={form.strategy}
                      onValueChange={(value) =>
                        setForm({
                          ...form,
                          strategy: value as EndpointSelectionStrategy,
                          fallbackVariantId: value === 'time_window' ? form.fallbackVariantId : '',
                        })
                      }
                      options={STRATEGY_OPTIONS}
                      ariaLabel="Estratégia"
                    />
                  </Field>
                  <Field label="Timezone" htmlFor="endpoint-timezone">
                    <Input
                      id="endpoint-timezone"
                      value={form.timezone}
                      onChange={(event) => setForm({ ...form, timezone: event.target.value })}
                      placeholder={DEFAULT_TIMEZONE}
                    />
                  </Field>
                  {form.strategy === 'time_window' && (
                    <Field
                      label="Variante de fallback"
                      htmlFor="endpoint-fallback"
                      className="sm:col-span-2"
                    >
                      <Select
                        id="endpoint-fallback"
                        value={form.fallbackVariantId}
                        onValueChange={(value) => setForm({ ...form, fallbackVariantId: value })}
                        options={[
                          { value: '', label: 'Selecione' },
                          ...form.variants.map((variant, index) => ({
                            value: variant.variantId,
                            label: `${index + 1}. ${variant.text.slice(0, 48) || 'Sem texto'}`,
                          })),
                        ]}
                        ariaLabel="Variante de fallback"
                      />
                    </Field>
                  )}
                </div>

                {form.variants.map((variant, index) => (
                  <div
                    key={variant.variantId}
                    className="space-y-3 rounded-[8px] border border-border bg-muted/20 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        Variante {index + 1}
                      </span>
                      <div className="flex gap-1">
                        <IconButton
                          label="Duplicar variante"
                          onClick={() => duplicateVariant(index)}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </IconButton>
                        <IconButton
                          label="Remover variante"
                          className="text-status-danger"
                          onClick={() => {
                            removeVariant(index);
                            const isFallback = form.fallbackVariantId === variant.variantId;
                            if (isFallback) {
                              setForm((current) => ({ ...current, fallbackVariantId: '' }));
                            }
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </IconButton>
                      </div>
                    </div>
                    <Textarea
                      className="min-h-24 max-h-48 resize-y"
                      value={variant.text}
                      onChange={(event) => updateVariant(index, { text: event.target.value })}
                      placeholder="Olá, {{body.nome}}!"
                    />
                    <div className="flex flex-wrap items-end gap-3">
                      <Field label="Peso" htmlFor={`variant-weight-${index}`} className="w-24">
                        <Input
                          id={`variant-weight-${index}`}
                          type="number"
                          min={1}
                          max={1000}
                          value={variant.weight}
                          onChange={(event) => updateVariant(index, { weight: event.target.value })}
                        />
                      </Field>
                      <Checkbox
                        label="Ativa"
                        className="text-xs"
                        checked={variant.enabled}
                        onChange={(event) =>
                          updateVariant(index, { enabled: event.target.checked })
                        }
                      />
                      {form.strategy === 'time_window' && (
                        <Checkbox
                          label="Janela de horário"
                          className="text-xs"
                          checked={variant.scheduleEnabled}
                          onChange={(event) =>
                            updateVariant(index, { scheduleEnabled: event.target.checked })
                          }
                        />
                      )}
                    </div>
                    {form.strategy === 'time_window' && variant.scheduleEnabled && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-1">
                          {DAY_OPTIONS.map((dayOption) => (
                            <ToggleChip
                              key={dayOption.value}
                              active={variant.days.includes(dayOption.value)}
                              ariaLabel={dayOption.label}
                              onClick={() => toggleVariantDay(index, dayOption.value)}
                            >
                              {dayOption.label}
                            </ToggleChip>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <Input
                            className="w-32"
                            type="time"
                            aria-label="Início da janela"
                            value={variant.start}
                            onChange={(event) =>
                              updateVariant(index, { start: event.target.value })
                            }
                          />
                          <span className="text-xs text-muted-foreground">até</span>
                          <Input
                            className="w-32"
                            type="time"
                            aria-label="Fim da janela"
                            value={variant.end}
                            onChange={(event) => updateVariant(index, { end: event.target.value })}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                <Button variant="outline" size="sm" onClick={addVariant}>
                  <Plus className="h-3.5 w-3.5" /> Adicionar variante
                </Button>
              </div>
            )}
          </FormSection>
          <Field label="Condições em JSON" htmlFor="endpoint-conditions">
            <Textarea
              id="endpoint-conditions"
              className="min-h-28 max-h-56 resize-y font-mono text-xs"
              value={form.conditions}
              onChange={(event) => setForm({ ...form, conditions: event.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={resetForm}>
              Cancelar
            </Button>
            <Button variant="primary" isLoading={isBusy} onClick={() => void save()}>
              {isBusy ? 'Salvando...' : editing === null ? 'Criar endpoint' : 'Salvar alterações'}
            </Button>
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
          <Field label="Simular horário (opcional)" htmlFor="endpoint-test-now">
            <Input
              id="endpoint-test-now"
              type="datetime-local"
              value={testNow}
              onChange={(event) => setTestNow(event.target.value)}
            />
          </Field>
          <Field label="Payload JSON" htmlFor="endpoint-test-payload">
            <Textarea
              id="endpoint-test-payload"
              className="min-h-48 font-mono text-xs"
              value={testPayload}
              onChange={(event) => setTestPayload(event.target.value)}
            />
          </Field>
          <Button variant="primary" size="sm" onClick={() => void runTest()}>
            Executar dry-run
          </Button>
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
