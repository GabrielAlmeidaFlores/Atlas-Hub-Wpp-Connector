# Worker local com fallback no Lambda

O daemon é o mesmo processo em qualquer ambiente. Ele pode rodar no PC, em uma EC2 ou em ECS/Fargate; só mudam as variáveis de ambiente e as credenciais.

## Quando usar

- PC ligado: o daemon mantém o socket aberto, processa a fila e recebe ACKs.
- PC desligado: o lock expira e o Lambda assume a fila automaticamente.
- PC religado: o daemon readquire o lock e o Lambda deixa de processar.

## Requisitos

- Node.js 20+
- Credenciais AWS com acesso a DynamoDB, SQS e leitura dos endpoints
- WhatsApp já pareado no Connector
- `npm ci` no diretório `backend`

## Configuração

1. Copie o exemplo:

```bash
cd backend
cp .env.worker.example .env.worker
```

2. Ajuste `STAGE`, região e URLs se necessário.

3. Exporte o profile AWS:

```bash
export AWS_PROFILE=default
```

4. Inicie o daemon:

```bash
cd ..
./scripts/worker-local.sh
```

O script usa `caffeinate` no macOS para evitar suspensão. Alternativa direta:

```bash
cd backend && npm run worker:daemon:env
```

O daemon:

- adquire `LOCK/worker` com um owner único;
- registra heartbeat a cada 30 s;
- renova o lock a cada metade do TTL;
- processa a fila FIFO;
- mantém `messages.update` aberto para ACKs;
- libera o lock no SIGTERM/SIGINT.

## Instalação automática no macOS

Para iniciar no login e reiniciar sozinho após falhas:

```bash
./scripts/worker-local-install.sh
```

O instalador:

- empacota o daemon em `~/Library/Application Support/atlas-hub-wpp-worker`;
- copia `backend/.env.worker` para o diretório instalado;
- registra o LaunchAgent `com.atlas-hub.wpp-worker`;
- inicia o worker imediatamente.

Para parar e devolver o processamento ao Lambda:

```bash
./scripts/worker-local-stop.sh
```

O supervisor reabilita o Lambda em até 1 minuto.

Para atualizar o worker após mudanças no código, rode o instalador novamente.

## Evitar suspensão no macOS

O script usa `caffeinate -ims`, que evita suspensão por inatividade mantendo a tela livre para dormir. Para executar manualmente:

```bash
caffeinate -ims npm run worker:daemon:env
```

## Fallback

- Encerramento normal: o daemon libera o lock e o supervisor reabilita o Lambda em até 1 minuto.
- Queda sem aviso: o lock expira em até 16 minutos; o supervisor reabilita o Lambda em seguida.
- Enquanto o daemon está ativo, o supervisor desabilita o event source SQS do Lambda. Se uma invocação ocorrer na transição, o Lambda espera 60 s e devolve as mensagens como falha, sem descartá-las.

## Tampa fechada e hibernação

Nenhum processo roda durante hibernação. Para o worker continuar ativo com a tampa fechada, o Mac precisa ser impedido de dormir:

```bash
sudo ./scripts/worker-local-power.sh
```

O script desabilita sleep, standby e hibernação, e ativa `disablesleep`. Reverter:

```bash
sudo pmset -a sleep 1 disksleep 10 hibernatemode 3 standby 1 powernap 1 disablesleep 0
```

Atenção: com a tampa fechada e na bateria, o consumo será alto e o equipamento aquecerá. O ideal é manter o Mac na energia.

## Limitações

- ACK tardio só é recebido enquanto o daemon estiver online.
- Se o PC dormir antes do ACK, o receipt pode ser perdido.
- Após 30 minutos sem ACK, o job vira `DELIVERY_UNKNOWN`.
- Duas instâncias do daemon não podem compartilhar as mesmas credenciais do WhatsApp; o lock evita concorrência normal, mas não protege contra cópia manual da sessão.

## Migração futura

O mesmo `src/worker/daemon-main.ts` roda em EC2/ECS. Basta:

- criar a imagem com `Dockerfile.worker`;
- configurar as mesmas variáveis de ambiente;
- usar uma role IAM equivalente à do worker;
- manter apenas uma instância ativa.

Nenhuma alteração de código é necessária para trocar PC por EC2/ECS.
