import { useEffect, useState, type ReactNode } from 'react';
import { Copy, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import type {
  CreatedEndpointResponse,
  EndpointRecord,
  EndpointRequestsResponse,
  EndpointSelectionStrategy,
  EndpointTestResponse,
  EndpointWebhookEvent,
  EndpointsResponse,
} from '@/lib/api/types';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { Modal } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert } from '@/components/ui/alert';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Textarea, Checkbox } from '@/components/ui/field';
import { IconButton } from '@/components/ui/icon-button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select } from '@/components/ui/select';
import { ToggleChip } from '@/components/ui/toggle-chip';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { FormSection } from '@/components/ui/form-section';
import { formatDateTime } from '@/lib/utils';
import { useToastStore } from '@/stores/toast';
import { useBusyKeys } from '@/lib/use-busy-keys';

type EnvType = 'string' | 'number' | 'boolean' | 'json';

interface EnvRow {
  readonly key: string;
  readonly type: EnvType;
  readonly value: string;
}

const ENV_KEY_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/;
const ENV_TYPE_OPTIONS: ReadonlyArray<{ value: EnvType; label: string }> = [
  { value: 'string', label: 'Texto' },
  { value: 'number', label: 'Número' },
  { value: 'boolean', label: 'Booleano' },
  { value: 'json', label: 'JSON' },
];
const ENV_BOOLEAN_OPTIONS = [
  { value: 'true', label: 'true' },
  { value: 'false', label: 'false' },
];

interface WebhookRow {
  readonly webhookId: string;
  readonly url: string;
  readonly secret: string;
  readonly enabled: boolean;
  readonly events: readonly EndpointWebhookEvent[];
  readonly includeText: boolean;
  readonly includeRecipient: boolean;
  readonly hasSecret: boolean;
}

const WEBHOOK_EVENT_OPTIONS: ReadonlyArray<{ value: EndpointWebhookEvent; label: string }> = [
  { value: 'message.accepted', label: 'message.accepted' },
  { value: 'message.delivered', label: 'message.delivered' },
  { value: 'message.read', label: 'message.read' },
  { value: 'message.sent', label: 'message.sent (legado)' },
  { value: 'message.failed', label: 'message.failed' },
  { value: 'message.received', label: 'message.received' },
];

const WEBHOOK_SECRET_MIN_LENGTH = 16;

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

const REQUEST_TONE: Record<string, BadgeTone> = {
  QUEUED: 'info',
  DUPLICATE: 'warning',
  IGNORED: 'neutral',
  REJECTED: 'danger',
  ERROR: 'danger',
};

const MESSAGE_TONE: Record<string, BadgeTone> = {
  SENT: 'success',
  FAILED: 'danger',
  RETRYING: 'warning',
  QUEUED: 'neutral',
  PROCESSING: 'info',
  SENDING: 'info',
  MISSING: 'neutral',
};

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
  leadNamePath: '',
  text: '',
  idempotencyKey: '',
  metadataPath: '',
  conditions: '[]',
  messageMode: 'text' as 'text' | 'variants',
  strategy: 'fixed' as EndpointSelectionStrategy,
  timezone: DEFAULT_TIMEZONE,
  fallbackVariantId: '',
  variants: [] as readonly VariantForm[],
  envs: [] as readonly EnvRow[],
  webhooks: [] as readonly WebhookRow[],
};

function parseJson(value: string): unknown {
  return JSON.parse(value) as unknown;
}

function toEnvRow(key: string, value: unknown): EnvRow {
  const isString = typeof value === 'string';
  if (isString) return { key, type: 'string', value };
  const isNumber = typeof value === 'number';
  if (isNumber) return { key, type: 'number', value: String(value) };
  const isBoolean = typeof value === 'boolean';
  if (isBoolean) return { key, type: 'boolean', value: String(value) };
  return { key, type: 'json', value: JSON.stringify(value, null, 2) };
}

function parseEnvValue(row: EnvRow): unknown {
  if (row.type === 'string') return row.value;
  if (row.type === 'number') {
    const parsed = Number(row.value);
    const isFiniteNumber = Number.isFinite(parsed);
    if (!isFiniteNumber) throw new Error(`Número inválido na variável ${row.key}.`);
    return parsed;
  }
  if (row.type === 'boolean') return row.value === 'true';
  return parseJson(row.value);
}

function newWebhookRow(): WebhookRow {
  return {
    webhookId: crypto.randomUUID(),
    url: '',
    secret: '',
    enabled: true,
    events: ['message.delivered', 'message.failed'],
    includeText: false,
    includeRecipient: false,
    hasSecret: false,
  };
}

function toWebhookRow(webhook: {
  readonly webhookId: string;
  readonly url: string;
  readonly enabled: boolean;
  readonly events: readonly EndpointWebhookEvent[];
  readonly includeText: boolean;
  readonly includeRecipient: boolean;
  readonly hasSecret: boolean;
}): WebhookRow {
  return {
    webhookId: webhook.webhookId,
    url: webhook.url,
    secret: '',
    enabled: webhook.enabled,
    events: webhook.events,
    includeText: webhook.includeText,
    includeRecipient: webhook.includeRecipient,
    hasSecret: webhook.hasSecret,
  };
}

function toggleWebhookEvent(
  events: readonly EndpointWebhookEvent[],
  event: EndpointWebhookEvent,
): readonly EndpointWebhookEvent[] {
  const hasEvent = events.includes(event);
  if (hasEvent) {
    return events.filter((item) => item !== event);
  }
  return [...events, event];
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
  const confirm = useConfirm();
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
  const [expandedRequestId, setExpandedRequestId] = useState<string | null>(null);
  const [isRequestsLoading, setIsRequestsLoading] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [testingWebhookId, setTestingWebhookId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCopyingToken, setIsCopyingToken] = useState(false);
  const {
    isBusy: isHistoryBusy,
    start: startHistory,
    finish: finishHistory,
  } = useBusyKeys();
  const {
    isBusy: isRotateBusy,
    start: startRotate,
    finish: finishRotate,
  } = useBusyKeys();
  const {
    isBusy: isDeleteBusy,
    start: startDelete,
    finish: finishDelete,
  } = useBusyKeys();
  const [isTestRunning, setIsTestRunning] = useState(false);

  const load = async (): Promise<void> => {
    const response = await apiRequest<EndpointsResponse>('/admin/endpoints');
    setItems(response.items);
    setError('');
  };

  const refreshList = async (): Promise<void> => {
    setIsRefreshing(true);
    try {
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Falha ao carregar endpoints');
    } finally {
      setIsRefreshing(false);
    }
  };

  const copyCreatedToken = async (): Promise<void> => {
    if (created === null) {
      return;
    }
    const token = created.token;
    setIsCopyingToken(true);
    try {
      await navigator.clipboard.writeText(token);
      addToast({ type: 'success', title: 'Token copiado' });
    } catch (caught) {
      addToast({
        type: 'error',
        title: 'Falha ao copiar token',
        description: caught instanceof Error ? caught.message : 'Erro inesperado',
      });
    } finally {
      setIsCopyingToken(false);
    }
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
      const envRows = form.envs.map((row) => ({
        ...row,
        key: row.key.trim().toUpperCase(),
      }));
      const hasEmptyEnvKey = envRows.some((row) => row.key.length === 0 && row.value.length > 0);
      if (hasEmptyEnvKey) {
        throw new Error('Preencha a chave de todas as variáveis.');
      }
      const envKeys = envRows.map((row) => row.key).filter((key) => key.length > 0);
      const hasDuplicateEnvKey = new Set(envKeys).size !== envKeys.length;
      if (hasDuplicateEnvKey) {
        throw new Error('Não repita a chave de variável.');
      }
      const invalidEnvKey = envRows.find(
        (row) => row.key.length > 0 && !ENV_KEY_PATTERN.test(row.key),
      );
      if (invalidEnvKey !== undefined) {
        throw new Error(`Chave de variável inválida: ${invalidEnvKey.key}.`);
      }
      const envs = Object.fromEntries(
        envRows.filter((row) => row.key.length > 0).map((row) => [row.key, parseEnvValue(row)]),
      );
      const hasEmptyWebhookUrl = form.webhooks.some((row) => row.url.trim().length === 0);
      if (hasEmptyWebhookUrl) {
        throw new Error('Preencha a URL de todos os webhooks.');
      }
      const hasEmptyWebhookEvents = form.webhooks.some((row) => row.events.length === 0);
      if (hasEmptyWebhookEvents) {
        throw new Error('Selecione ao menos um evento por webhook.');
      }
      const hasInvalidSecret = form.webhooks.some((row) => {
        const hasNewSecret = row.secret.length > 0;
        const isTooShort = hasNewSecret && row.secret.length < WEBHOOK_SECRET_MIN_LENGTH;
        const isMissingSecret = !row.hasSecret && !hasNewSecret;
        return isTooShort || isMissingSecret;
      });
      if (hasInvalidSecret) {
        throw new Error(`Informe um secret de ao menos ${WEBHOOK_SECRET_MIN_LENGTH} caracteres.`);
      }
      const webhooks = form.webhooks.map((row) => ({
        webhookId: row.webhookId,
        url: row.url.trim(),
        enabled: row.enabled,
        events: row.events,
        includeText: row.includeText,
        includeRecipient: row.includeRecipient,
        ...(row.secret.length > 0 ? { secret: row.secret } : {}),
      }));
      const conditions = parseJson(form.conditions);
      const idempotencyKey = form.idempotencyKey.trim();
      const hasIdempotencyKey = idempotencyKey.length > 0;
      const leadNamePath = form.leadNamePath.trim();
      const hasLeadNamePath = leadNamePath.length > 0;
      const metadataPath = form.metadataPath.trim();
      const hasMetadataPath = metadataPath.length > 0;
      const mappingBase = {
        to: form.to.trim(),
        ...(hasLeadNamePath ? { leadName: leadNamePath } : {}),
        ...(hasIdempotencyKey ? { idempotencyKey } : {}),
        ...(hasMetadataPath ? { metadataPath } : {}),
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
        envs,
        webhooks,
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
      leadNamePath: endpoint.mapping.leadName ?? '',
      text: endpoint.mapping.text ?? '',
      idempotencyKey: endpoint.mapping.idempotencyKey ?? '',
      metadataPath: endpoint.mapping.metadataPath ?? '',
      conditions: JSON.stringify(endpoint.conditions, null, 2),
      messageMode: hasVariants ? 'variants' : 'text',
      strategy: selection?.strategy ?? 'fixed',
      timezone: selection?.timezone ?? DEFAULT_TIMEZONE,
      fallbackVariantId: selection?.fallbackVariantId ?? '',
      variants: variants.map(toVariantForm),
      envs: Object.entries(endpoint.envs ?? {}).map(([key, value]) => toEnvRow(key, value)),
      webhooks: (endpoint.webhooks ?? []).map(toWebhookRow),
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

  const addEnv = (): void => {
    setForm((current) => ({
      ...current,
      envs: [...current.envs, { key: '', type: 'string', value: '' }],
    }));
  };

  const updateEnv = (index: number, patch: Partial<EnvRow>): void => {
    setForm((current) => ({
      ...current,
      envs: current.envs.map((row, position) => (position === index ? { ...row, ...patch } : row)),
    }));
  };

  const removeEnv = (index: number): void => {
    setForm((current) => ({
      ...current,
      envs: current.envs.filter((_row, position) => position !== index),
    }));
  };

  const addWebhook = (): void => {
    setForm((current) => ({ ...current, webhooks: [...current.webhooks, newWebhookRow()] }));
  };

  const updateWebhook = (index: number, patch: Partial<WebhookRow>): void => {
    setForm((current) => ({
      ...current,
      webhooks: current.webhooks.map((row, position) =>
        position === index ? { ...row, ...patch } : row,
      ),
    }));
  };

  const removeWebhook = (index: number): void => {
    setForm((current) => ({
      ...current,
      webhooks: current.webhooks.filter((_row, position) => position !== index),
    }));
  };

  const testWebhook = async (webhook: WebhookRow): Promise<void> => {
    const hasEndpoint = editing !== null;
    if (!hasEndpoint) return;
    const confirmed = await confirm({
      title: 'Testar webhook',
      description: `Enviar uma requisição real para ${webhook.url}? O sistema de destino receberá e processará essa chamada de teste.`,
      confirmLabel: 'Enviar teste',
      destructive: false,
    });
    if (!confirmed) {
      return;
    }
    setTestingWebhookId(webhook.webhookId);
    try {
      const response = await apiRequest<{ readonly ok: boolean; readonly httpStatus?: number }>(
        `/admin/endpoints/${editing.slug}/webhooks/${webhook.webhookId}/test`,
        { method: 'POST' },
      );
      addToast({
        type: 'success',
        title: 'Webhook respondeu',
        description: `HTTP ${response.httpStatus ?? 200}`,
      });
    } catch (caught) {
      addToast({
        type: 'error',
        title: 'Falha ao testar webhook',
        description: caught instanceof Error ? caught.message : 'Erro inesperado',
      });
    } finally {
      setTestingWebhookId(null);
    }
  };

  const rotate = async (endpoint: EndpointRecord): Promise<void> => {
    const confirmed = await confirm({
      title: 'Rotacionar token',
      description: `Rotacionar o token do endpoint “${endpoint.name}”? O token atual deixará de funcionar imediatamente e todas as integrações que o utilizam precisarão ser atualizadas com o novo token.`,
      confirmLabel: 'Rotacionar token',
    });
    if (!confirmed) {
      return;
    }
    startRotate(endpoint.slug);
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
    } finally {
      finishRotate(endpoint.slug);
    }
  };

  const remove = async (endpoint: EndpointRecord): Promise<void> => {
    const confirmed = await confirm({
      title: 'Excluir endpoint',
      description: `Excluir o endpoint “${endpoint.name}” (${endpoint.slug})? As integrações que enviam para esta URL deixarão de funcionar imediatamente.`,
      confirmLabel: 'Excluir endpoint',
    });
    if (!confirmed) {
      return;
    }
    startDelete(endpoint.slug);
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
    } finally {
      finishDelete(endpoint.slug);
    }
  };

  const runTest = async (): Promise<void> => {
    if (testFor === null) return;
    setIsTestRunning(true);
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
    } finally {
      setIsTestRunning(false);
    }
  };

  const loadRequests = async (endpoint: EndpointRecord): Promise<void> => {
    setRequestsFor(endpoint);
    setRequests(null);
    setExpandedRequestId(null);
    setIsRequestsLoading(true);
    startHistory(endpoint.slug);
    try {
      const response = await apiRequest<EndpointRequestsResponse>(
        `/admin/endpoints/${endpoint.slug}/requests?limit=20`,
      );
      setRequests(response);
    } catch (caught) {
      setRequestsFor(null);
      addToast({
        type: 'error',
        title: 'Falha ao carregar requests',
        description: caught instanceof Error ? caught.message : 'Erro inesperado',
      });
    } finally {
      setIsRequestsLoading(false);
      finishHistory(endpoint.slug);
    }
  };

  const loadMoreRequests = async (): Promise<void> => {
    const nextCursor = requests?.nextCursor;
    if (requestsFor === null || nextCursor === undefined) return;
    setIsRequestsLoading(true);
    try {
      const response = await apiRequest<EndpointRequestsResponse>(
        `/admin/endpoints/${requestsFor.slug}/requests?limit=20&cursor=${encodeURIComponent(nextCursor)}`,
      );
      setRequests({
        items: [...(requests?.items ?? []), ...response.items],
        ...(response.nextCursor === undefined ? {} : { nextCursor: response.nextCursor }),
      });
    } catch (caught) {
      addToast({
        type: 'error',
        title: 'Falha ao carregar mais requests',
        description: caught instanceof Error ? caught.message : 'Erro inesperado',
      });
    } finally {
      setIsRequestsLoading(false);
    }
  };

  const header = (
    <PageHeader
      title="Endpoints"
      description="Entradas HTTP configuráveis para mensagens WhatsApp."
      action={
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            isLoading={isRefreshing}
            disabled={isLoading}
            onClick={() => void refreshList()}
          >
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
                isLoading={isCopyingToken}
                onClick={() => void copyCreatedToken()}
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
                  <Button
                    variant="outline"
                    size="sm"
                    isLoading={isHistoryBusy(endpoint.slug)}
                    onClick={() => void loadRequests(endpoint)}
                  >
                    Histórico
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    isLoading={isRotateBusy(endpoint.slug)}
                    onClick={() => void rotate(endpoint)}
                  >
                    Rotacionar
                  </Button>
                  <IconButton
                    label="Excluir endpoint"
                    variant="ghost"
                    className="text-status-danger"
                    isLoading={isDeleteBusy(endpoint.slug)}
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
            <Field label="Caminho do nome do lead (opcional)" htmlFor="endpoint-lead-name">
              <Input
                id="endpoint-lead-name"
                value={form.leadNamePath}
                onChange={(event) => setForm({ ...form, leadNamePath: event.target.value })}
                placeholder="body.nome"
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
          <Field label="Caminho da metadata (opcional)" htmlFor="endpoint-metadata">
            <Input
              id="endpoint-metadata"
              value={form.metadataPath}
              onChange={(event) => setForm({ ...form, metadataPath: event.target.value })}
              placeholder="body.metadata"
            />
          </Field>
          <FormSection
            title="Variáveis do endpoint"
            action={
              <Button variant="outline" size="sm" onClick={addEnv}>
                <Plus className="h-3.5 w-3.5" /> Adicionar
              </Button>
            }
          >
            {form.envs.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Nenhuma variável cadastrada. Use para JIDs, nomes e outros valores operacionais.
              </p>
            ) : (
              <div className="space-y-3">
                {form.envs.map((env, index) => (
                  <div key={index} className="flex flex-wrap items-end gap-2">
                    <Field
                      label="Chave"
                      htmlFor={`endpoint-env-key-${index}`}
                      className="min-w-[160px] flex-1"
                    >
                      <Input
                        id={`endpoint-env-key-${index}`}
                        value={env.key}
                        onChange={(event) =>
                          updateEnv(index, {
                            key: event.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''),
                          })
                        }
                        placeholder="MINHA_VARIAVEL"
                      />
                    </Field>
                    <Field label="Tipo" htmlFor={`endpoint-env-type-${index}`} className="w-32">
                      <Select
                        id={`endpoint-env-type-${index}`}
                        value={env.type}
                        onValueChange={(value) => {
                          const nextType = value as EnvType;
                          const nextValue =
                            nextType === 'boolean'
                              ? 'true'
                              : nextType === 'json' && env.type !== 'json'
                                ? '{}'
                                : env.value;
                          updateEnv(index, { type: nextType, value: nextValue });
                        }}
                        options={ENV_TYPE_OPTIONS}
                        ariaLabel="Tipo da variável"
                      />
                    </Field>
                    <Field
                      label="Valor"
                      htmlFor={`endpoint-env-value-${index}`}
                      className="min-w-[220px] flex-[2]"
                    >
                      {env.type === 'boolean' ? (
                        <Select
                          id={`endpoint-env-value-${index}`}
                          value={env.value === 'false' ? 'false' : 'true'}
                          onValueChange={(value) => updateEnv(index, { value })}
                          options={ENV_BOOLEAN_OPTIONS}
                          ariaLabel="Valor booleano"
                        />
                      ) : env.type === 'json' ? (
                        <Textarea
                          id={`endpoint-env-value-${index}`}
                          rows={1}
                          className="!min-h-[2.75rem] max-h-40 resize-y font-mono text-xs"
                          value={env.value}
                          onChange={(event) => updateEnv(index, { value: event.target.value })}
                          placeholder='{"jid":"120363...@g.us"}'
                        />
                      ) : (
                        <Input
                          id={`endpoint-env-value-${index}`}
                          value={env.value}
                          onChange={(event) => updateEnv(index, { value: event.target.value })}
                          placeholder={env.type === 'number' ? '3' : '120363...@g.us'}
                        />
                      )}
                    </Field>
                    <IconButton
                      label="Remover variável"
                      variant="ghost"
                      className="mb-1 text-status-danger"
                      onClick={() => removeEnv(index)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconButton>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">
              Os valores ficam salvos apenas no cadastro deste endpoint. Não armazene segredos.
            </p>
          </FormSection>

          <FormSection
            title="Webhooks de saída"
            action={
              <Button variant="outline" size="sm" onClick={addWebhook}>
                <Plus className="h-3.5 w-3.5" /> Adicionar
              </Button>
            }
          >
            {form.webhooks.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Nenhum webhook cadastrado. Receba eventos de envio e falha neste endpoint.
              </p>
            ) : (
              <div className="space-y-4">
                {form.webhooks.map((webhook, index) => (
                  <div
                    key={webhook.webhookId}
                    className="space-y-3 rounded-[8px] border border-border bg-muted/20 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {webhook.webhookId}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={editing === null || !webhook.hasSecret}
                          isLoading={testingWebhookId === webhook.webhookId}
                          onClick={() => void testWebhook(webhook)}
                        >
                          Testar
                        </Button>
                        <IconButton
                          label="Remover webhook"
                          className="text-status-danger"
                          onClick={() => removeWebhook(index)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </IconButton>
                      </div>
                    </div>
                    <Field label="URL" htmlFor={`webhook-url-${index}`} required>
                      <Input
                        id={`webhook-url-${index}`}
                        value={webhook.url}
                        onChange={(event) => updateWebhook(index, { url: event.target.value })}
                        placeholder="https://exemplo.com/webhooks/wpp"
                      />
                    </Field>
                    <Field
                      label="Secret (Bearer)"
                      htmlFor={`webhook-secret-${index}`}
                      className="max-w-md"
                    >
                      <Input
                        id={`webhook-secret-${index}`}
                        type="password"
                        value={webhook.secret}
                        onChange={(event) => updateWebhook(index, { secret: event.target.value })}
                        placeholder={
                          webhook.hasSecret
                            ? 'Secret salvo — deixe vazio para manter'
                            : 'Mínimo 16 caracteres'
                        }
                      />
                    </Field>
                    <div className="space-y-2">
                      <span className="text-xs font-medium text-foreground">Eventos</span>
                      <div className="flex flex-wrap gap-1.5">
                        {WEBHOOK_EVENT_OPTIONS.map((option) => (
                          <ToggleChip
                            key={option.value}
                            active={webhook.events.includes(option.value)}
                            ariaLabel={option.label}
                            onClick={() =>
                              updateWebhook(index, {
                                events: toggleWebhookEvent(webhook.events, option.value),
                              })
                            }
                          >
                            {option.label}
                          </ToggleChip>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-4">
                      <Checkbox
                        label="Ativo"
                        className="text-xs"
                        checked={webhook.enabled}
                        onChange={(event) =>
                          updateWebhook(index, { enabled: event.target.checked })
                        }
                      />
                      <Checkbox
                        label="Incluir texto"
                        className="text-xs"
                        checked={webhook.includeText}
                        onChange={(event) =>
                          updateWebhook(index, { includeText: event.target.checked })
                        }
                      />
                      <Checkbox
                        label="Incluir destinatário"
                        className="text-xs"
                        checked={webhook.includeRecipient}
                        onChange={(event) =>
                          updateWebhook(index, { includeRecipient: event.target.checked })
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">
              O secret é write-only: a API não retorna o valor salvo. Webhooks são best-effort e não
              bloqueiam o envio principal.
            </p>
          </FormSection>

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
          <Button
            variant="primary"
            size="sm"
            isLoading={isTestRunning}
            onClick={() => void runTest()}
          >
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
        className="max-w-5xl"
      >
        {requests === null ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <RefreshCw className="h-4 w-4 animate-spin" /> Carregando histórico...
          </div>
        ) : requests.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum request registrado.</p>
        ) : (
          <div className="space-y-3">
            {requests.items.map((item) => {
              const isExpanded = expandedRequestId === item.requestId;
              const requestTone = REQUEST_TONE[item.requestStatus] ?? 'neutral';
              const messageTone = MESSAGE_TONE[item.messageStatus ?? 'MISSING'] ?? 'neutral';
              return (
                <div key={item.requestId} className="rounded-[8px] border border-border bg-card">
                  <button
                    type="button"
                    className="w-full p-4 text-left"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedRequestId(isExpanded ? null : item.requestId)}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={requestTone}>{item.requestStatus}</Badge>
                          <Badge tone={messageTone}>{item.messageStatus ?? 'MISSING'}</Badge>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {item.requestId}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {formatDateTime(item.receivedAt)} · HTTP {item.httpStatus} ·{' '}
                          {item.durationMs}ms · {item.payloadBytes} bytes
                        </p>
                      </div>
                      <span className="text-[11px] font-medium text-navy">
                        {isExpanded ? 'Recolher' : 'Ver detalhes'}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-muted-foreground">
                      <span>Para: {item.to ?? '—'}</span>
                      <span>
                        Variante: {item.variantId ?? '—'}
                        {item.strategy === undefined ? '' : ` · ${item.strategy}`}
                      </span>
                      <span>Mensagem: {item.messageId ?? '—'}</span>
                      <span>Tentativas: {item.attempts ?? '—'}</span>
                    </div>
                    {item.textPreview !== undefined && item.textPreview.length > 0 ? (
                      <p className="mt-2 line-clamp-2 whitespace-pre-wrap text-xs text-foreground">
                        {item.textPreview}
                        {(item.textLength ?? 0) > item.textPreview.length ? '…' : ''}
                      </p>
                    ) : null}
                    {(item.messageError ?? item.errorMessage) !== undefined ? (
                      <p className="mt-1 text-xs text-status-danger">
                        {item.messageError ?? item.errorMessage}
                      </p>
                    ) : null}
                  </button>

                  {isExpanded ? (
                    <div className="space-y-4 border-t border-border p-4">
                      <dl className="grid gap-x-4 gap-y-2 text-xs sm:grid-cols-[160px_minmax(0,1fr)]">
                        <dt className="text-muted-foreground">Request ID</dt>
                        <dd className="break-all font-mono text-foreground">{item.requestId}</dd>
                        <dt className="text-muted-foreground">Recebido em</dt>
                        <dd className="text-foreground">{formatDateTime(item.receivedAt)}</dd>
                        <dt className="text-muted-foreground">Ingresso</dt>
                        <dd className="text-foreground">
                          {item.requestStatus} · HTTP {item.httpStatus}
                        </dd>
                        <dt className="text-muted-foreground">Mensagem</dt>
                        <dd className="text-foreground">{item.messageStatus ?? 'MISSING'}</dd>
                        <dt className="text-muted-foreground">Message ID</dt>
                        <dd className="break-all font-mono text-foreground">
                          {item.messageId ?? '—'}
                        </dd>
                        <dt className="text-muted-foreground">Provider ID</dt>
                        <dd className="break-all font-mono text-foreground">
                          {item.providerMessageId ?? '—'}
                        </dd>
                        <dt className="text-muted-foreground">Destinatário</dt>
                        <dd className="text-foreground">{item.to ?? '—'}</dd>
                        <dt className="text-muted-foreground">Variante</dt>
                        <dd className="text-foreground">
                          {item.variantId ?? '—'}
                          {item.strategy === undefined ? '' : ` · ${item.strategy}`}
                        </dd>
                        <dt className="text-muted-foreground">Tentativas</dt>
                        <dd className="text-foreground">{item.attempts ?? '—'}</dd>
                        <dt className="text-muted-foreground">Duração</dt>
                        <dd className="text-foreground">{item.durationMs}ms</dd>
                        <dt className="text-muted-foreground">Payload</dt>
                        <dd className="text-foreground">{item.payloadBytes} bytes</dd>
                        <dt className="text-muted-foreground">Mensagem criada</dt>
                        <dd className="text-foreground">
                          {item.messageCreatedAt === undefined
                            ? '—'
                            : formatDateTime(item.messageCreatedAt)}
                        </dd>
                        <dt className="text-muted-foreground">Mensagem atualizada</dt>
                        <dd className="text-foreground">
                          {item.messageUpdatedAt === undefined
                            ? '—'
                            : formatDateTime(item.messageUpdatedAt)}
                        </dd>
                        <dt className="text-muted-foreground">Erro de ingresso</dt>
                        <dd className="text-foreground">
                          {item.errorCode ?? '—'}
                          {item.errorMessage === undefined ? '' : ` · ${item.errorMessage}`}
                        </dd>
                        <dt className="text-muted-foreground">Erro de mensagem</dt>
                        <dd className="text-foreground">{item.messageError ?? '—'}</dd>
                      </dl>

                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                          Mensagem enviada
                        </p>
                        {item.text !== undefined && item.text.length > 0 ? (
                          <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-[6px] border border-border bg-muted/30 p-3 text-xs text-foreground">
                            {item.text}
                          </pre>
                        ) : (
                          <p className="rounded-[6px] border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
                            Conteúdo não disponível para esta entrega antiga.
                          </p>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}

            {requests.nextCursor !== undefined ? (
              <div className="flex justify-center pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  isLoading={isRequestsLoading}
                  onClick={() => void loadMoreRequests()}
                >
                  Carregar mais
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </Modal>
    </>
  );
}
