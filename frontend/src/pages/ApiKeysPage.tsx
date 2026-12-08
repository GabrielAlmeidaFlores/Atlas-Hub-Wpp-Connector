import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Check, Copy, KeyRound, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import type { ApiKeySummary, ApiKeysResponse, CreatedApiKey } from '@/lib/api/types';
import { PageHeader } from '@/components/ui/page-header';
import { DataTable } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Alert } from '@/components/ui/alert';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { SkeletonTable } from '@/components/ui/skeleton';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { useBusyKeys } from '@/lib/use-busy-keys';
import { useToastStore } from '@/stores/toast';
import { formatDate, formatDateTime } from '@/lib/utils';

const COLUMNS = [
  { label: 'Nome' },
  { label: 'Permissão' },
  { label: 'Criada em' },
  { label: 'Expira em' },
  { label: 'Último uso' },
  { label: 'Status' },
  { label: '', align: 'right' as const },
];

const PERMISSION_OPTIONS = [
  { value: 'write', label: 'Leitura e escrita' },
  { value: 'read', label: 'Leitura' },
];

const EXPIRY_OPTIONS = [
  { value: '30', label: '30 dias' },
  { value: '60', label: '60 dias' },
  { value: '90', label: '90 dias' },
  { value: '180', label: '180 dias' },
  { value: '365', label: '365 dias' },
  { value: 'never', label: 'Sem expiração' },
];

type Permission = 'read' | 'write';

function permissionLabel(permission: Permission): string {
  const isWrite = permission === 'write';
  return isWrite ? 'Leitura e escrita' : 'Leitura';
}

function tokenStatus(item: ApiKeySummary): { readonly label: string; readonly tone: BadgeTone } {
  const isRevoked = item.revokedAt !== undefined;
  if (isRevoked) {
    return { label: 'Revogada', tone: 'neutral' };
  }
  const hasExpiry = item.expiresAt !== undefined;
  const isExpired = hasExpiry && Date.parse(item.expiresAt ?? '') <= Date.now();
  if (isExpired) {
    return { label: 'Expirada', tone: 'warning' };
  }
  return { label: 'Ativa', tone: 'success' };
}

export function ApiKeysPage(): ReactNode {
  const addToast = useToastStore((state) => state.addToast);
  const confirm = useConfirm();
  const [items, setItems] = useState<readonly ApiKeySummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [createdToken, setCreatedToken] = useState<CreatedApiKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const {
    isBusy: isRevokeBusy,
    start: startRevoke,
    finish: finishRevoke,
  } = useBusyKeys();
  const [form, setForm] = useState({
    name: '',
    permission: 'write' as Permission,
    expires: '90',
  });

  const closeForm = (): void => {
    setShowCreate(false);
    setCreatedToken(null);
    setCopied(false);
    setForm({ name: '', permission: 'write', expires: '90' });
  };

  const load = async (): Promise<void> => {
    const response = await apiRequest<ApiKeysResponse>('/admin/api-keys');
    setItems(response.items);
    setError('');
  };

  const refreshList = async (): Promise<void> => {
    try {
      await load();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao atualizar a lista';
      addToast({ type: 'error', title: 'Falha ao atualizar a lista', description: message });
    }
  };

  useEffect(() => {
    let isMounted = true;

    const run = async (): Promise<void> => {
      try {
        await load();
      } catch (caught) {
        if (isMounted) {
          setError(caught instanceof Error ? caught.message : 'Falha ao carregar API keys');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void run();

    return () => {
      isMounted = false;
    };
  }, []);

  const handleCreate = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setIsSaving(true);
    try {
      const expiresInDays = form.expires === 'never' ? null : Number(form.expires);
      const created = await apiRequest<CreatedApiKey>('/admin/api-keys', {
        method: 'POST',
        body: {
          name: form.name.trim(),
          permission: form.permission,
          expiresInDays,
        },
      });
      setCreatedToken(created);
      setCopied(false);
      setForm({ name: '', permission: 'write', expires: '90' });
      addToast({
        type: 'success',
        title: 'API key criada',
        description: 'Copie a chave agora; ela não será exibida novamente.',
      });
      await refreshList();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao criar API key';
      addToast({ type: 'error', title: 'Erro ao criar API key', description: message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleRevoke = async (item: ApiKeySummary): Promise<void> => {
    const confirmed = await confirm({
      title: 'Revogar API key',
      description: `Revogar a chave “${item.name}”? Integrações que a utilizam perderão o acesso imediatamente.`,
      confirmLabel: 'Revogar API key',
    });
    if (!confirmed) {
      return;
    }
    startRevoke(item.tokenId);
    try {
      await apiRequest(`/admin/api-keys/${item.tokenId}`, { method: 'DELETE' });
      addToast({ type: 'success', title: 'API key revogada' });
      await refreshList();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao revogar API key';
      addToast({ type: 'error', title: 'Erro ao revogar API key', description: message });
    } finally {
      finishRevoke(item.tokenId);
    }
  };

  const copyToken = async (): Promise<void> => {
    if (createdToken === null) {
      return;
    }
    setIsCopying(true);
    try {
      await navigator.clipboard.writeText(createdToken.token);
      setCopied(true);
    } catch {
      addToast({
        type: 'error',
        title: 'Não foi possível copiar',
        description: 'Copie a chave manualmente.',
      });
    } finally {
      setIsCopying(false);
    }
  };

  const header = (
    <PageHeader
      title="API keys"
      description="Chaves de integração entre o Atlas Hub e o conector de WhatsApp."
      action={
        <Button
          variant="primary"
          size="sm"
          disabled={isLoading}
          onClick={() => {
            setShowCreate(true);
          }}
        >
          <Plus className="h-3.5 w-3.5" /> Nova API key
        </Button>
      }
    />
  );

  if (isLoading) {
    return (
      <>
        {header}
        <div className="page-content space-y-5">
          <SkeletonTable columns={COLUMNS.length} rows={5} minWidth={960} />
        </div>
      </>
    );
  }

  return (
    <>
      {header}

      <div className="page-content space-y-5">
        {error.length > 0 ? <Alert>{error}</Alert> : null}

        {error.length > 0 ? null : items.length === 0 ? (
          <EmptyState
            icon={KeyRound}
            title="Nenhuma API key criada"
            description="Crie uma chave para liberar o acesso programático ao conector."
            action={
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setShowCreate(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Criar API key
              </Button>
            }
          />
        ) : (
          <DataTable columns={COLUMNS} total={items.length} minWidth={960}>
            {items.map((item) => {
              const status = tokenStatus(item);
              return (
                <tr key={item.tokenId} className="table-row">
                  <td className="font-medium text-foreground">{item.name}</td>
                  <td className="text-muted-foreground">{permissionLabel(item.permission)}</td>
                  <td className="text-muted-foreground">{formatDateTime(item.createdAt)}</td>
                  <td className="text-muted-foreground">
                    {item.expiresAt === undefined ? 'Sem expiração' : formatDate(item.expiresAt)}
                  </td>
                  <td className="text-muted-foreground">
                    {item.lastUsedAt === undefined ? 'Nunca' : formatDateTime(item.lastUsedAt)}
                  </td>
                  <td>
                    <Badge tone={status.tone}>{status.label}</Badge>
                  </td>
                  <td className="text-right">
                    {item.revokedAt === undefined ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-status-danger"
                        isLoading={isRevokeBusy(item.tokenId)}
                        onClick={() => {
                          void handleRevoke(item);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Revogar
                      </Button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </DataTable>
        )}
      </div>

      <Modal
        open={showCreate}
        onOpenChange={(next) => {
          if (!next) {
            closeForm();
          }
        }}
        title={createdToken !== null ? 'API key criada' : 'Nova API key'}
        description={
          createdToken !== null
            ? 'Copie a chave agora. Ela não será exibida novamente.'
            : 'A chave herda as permissões escolhidas abaixo.'
        }
        className="max-w-2xl"
      >
        {createdToken !== null ? (
          <div className="space-y-5">
            <Alert tone="warning">
              Guarde esta chave em um local seguro. Ela não poderá ser exibida novamente.
            </Alert>
            <div className="space-y-3 rounded-[8px] border border-border bg-muted/20 p-4">
              <div className="grid gap-1 text-sm sm:grid-cols-[110px_minmax(0,1fr)]">
                <span className="text-muted-foreground">Nome</span>
                <span className="font-medium text-foreground">{createdToken.name}</span>
                <span className="text-muted-foreground">Permissão</span>
                <span className="font-medium text-foreground">
                  {permissionLabel(createdToken.permission)}
                </span>
              </div>
              <p className="break-all rounded-[6px] border border-border bg-card px-3 py-2 font-mono text-xs font-semibold text-foreground">
                {createdToken.token}
              </p>
              <Button
                variant="outline"
                size="sm"
                fullWidth
                isLoading={isCopying}
                onClick={() => {
                  void copyToken();
                }}
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Chave copiada' : 'Copiar chave'}
              </Button>
            </div>
            <div className="flex justify-end">
              <Button variant="primary" onClick={closeForm}>
                Fechar
              </Button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(event) => {
              void handleCreate(event);
            }}
            className="space-y-5"
          >
            <Field label="Nome da chave" htmlFor="api-key-name" required>
              <Input
                id="api-key-name"
                value={form.name}
                onChange={(event) => {
                  setForm((current) => ({ ...current, name: event.target.value }));
                }}
                placeholder="Ex.: Integração Atlas Hub"
                maxLength={80}
                required
                autoFocus
              />
            </Field>
            <Field label="Permissão" htmlFor="api-key-permission">
              <Select
                id="api-key-permission"
                value={form.permission}
                onValueChange={(value) => {
                  setForm((current) => ({
                    ...current,
                    permission: value === 'read' ? 'read' : 'write',
                  }));
                }}
                options={PERMISSION_OPTIONS}
                ariaLabel="Permissão"
              />
            </Field>
            <Field label="Expiração" htmlFor="api-key-expiry">
              <Select
                id="api-key-expiry"
                value={form.expires}
                onValueChange={(value) => {
                  setForm((current) => ({ ...current, expires: value }));
                }}
                options={EXPIRY_OPTIONS}
                ariaLabel="Expiração"
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={closeForm}>
                Cancelar
              </Button>
              <Button type="submit" variant="primary" isLoading={isSaving}>
                {isSaving ? 'Criando...' : 'Criar API key'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
