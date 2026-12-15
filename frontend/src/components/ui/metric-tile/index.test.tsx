import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { MetricTile } from '@/components/ui/metric-tile';
import { Field, Input } from '@/components/ui/field';
import { Select } from '@/components/ui/select';

describe('primitivas do admin', () => {
  test('MetricTile exibe label, valor e footer', () => {
    render(<MetricTile label="Fila" value={42} footer={<span>detalhe</span>} />);
    expect(screen.getByText('Fila')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('detalhe')).toBeInTheDocument();
  });

  test('Field associa hint e erro', () => {
    render(
      <Field label="Nome" htmlFor="name" error="Obrigatório">
        <Input id="name" invalid describedBy="name-error" />
      </Field>,
    );
    const input = screen.getByLabelText('Nome');
    expect(input).toHaveClass('field-error');
    expect(input).toHaveAccessibleDescription('Obrigatório');
  });

  test('Select aceita tamanho sm e seleciona opção', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Select
        value=""
        onValueChange={onChange}
        size="sm"
        ariaLabel="Status"
        options={[
          { value: 'all', label: 'Todos' },
          { value: 'sent', label: 'Enviados' },
        ]}
      />,
    );
    const trigger = screen.getByRole('combobox', { name: 'Status' });
    expect(trigger).toHaveClass('h-9');
    await user.click(trigger);
    await user.click(await screen.findByRole('option', { name: 'Enviados' }));
    expect(onChange).toHaveBeenCalledWith('sent');
  });
});
