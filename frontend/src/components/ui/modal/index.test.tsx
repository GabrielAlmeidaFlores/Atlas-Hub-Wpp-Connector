import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { Modal } from '@/components/ui/modal';

describe('Modal', () => {
  test('renderiza título, tamanho e fecha pelo botão', async () => {
    const onOpenChange = vi.fn();
    render(
      <Modal open onOpenChange={onOpenChange} title="Histórico" size="5xl">
        <p>Conteúdo longo</p>
      </Modal>,
    );
    expect(screen.getByRole('dialog')).toHaveClass('max-w-5xl');
    await userEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  test('fecha com Escape', async () => {
    const onOpenChange = vi.fn();
    render(
      <Modal open onOpenChange={onOpenChange} title="Detalhes">
        <p>Conteúdo</p>
      </Modal>,
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });
});
