import { HelpCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Tooltip } from '@/components/ui/tooltip';
import { IconButton } from '@/components/ui/icon-button';

interface HelpHintProps {
  readonly content: string;
}

export function HelpHint({ content }: HelpHintProps): ReactNode {
  if (content === '') return null;

  return (
    <Tooltip content={content} side="top">
      <IconButton
        label="Ajuda"
        variant="ghost"
        size="icon"
        className="h-5 w-5 text-muted-foreground/70"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </IconButton>
    </Tooltip>
  );
}
