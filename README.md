# Noite de Autógrafos — Sistema em Tempo Real

Sistema web elegante (estilo Apple — azul marinho, branco, preto e dourado) para gestão completa da **Noite de Autógrafos** em tempo real, suportando com folga **55 a 100+ usuários simultâneos** em hospedagem **100% gratuita** (Supabase + Vercel).

## Rotas Principais

- `/` — **Tela dos Pais (Check-in / Cadastro)**: busca tolerante a erros de digitação, alocação automática (Confirmados → Andar Inferior; Avulsos → Andar Superior), QR Code instantâneo e reconsulta do QR Code.
- `/a/:codigo` — **Cartão Ao Vivo do Pai**: aberto ao escanear o QR Code (sem login), mostra andar, sala, mesa, fila e tempo de espera em tempo real com aviso ao ser chamado.
- `/salas` — **Central de Salas & TVs**: acesso rápido à TV e ao Controle de cada sala.
- `/sala/:id` — **Tela Pública da Sala (TV / Projetor)**: modo escuro elegante com cadeiras, cronômetros e lista de espera + modo professor retrátil.
- `/sala/:id/controle` — **Controle Mobile do Professor**: confirmar que o aluno sentou (inicia timer), encerrar/dispensar, resetar, +5 min e pular.
- `/admin` — **Administração do Evento**: Start Global (+5 min) com reversão, KPIs, mover alunos manualmente entre andares/salas/mesas, importar Excel/CSV, salas/mesas, histórico com botão **Desfazer (Undo)**, QR Code de entrada e exportação CSV.
- `/apresentacao` — **Tutorial Interativo para a Equipe**: apresentação passo-a-passo com simulador ao vivo isolado (não altera os dados reais do evento).

### PINs Padrão (editáveis em `/admin` → Configurações)
- **Professor:** `1234`
- **Administração:** `2026`

---

## Como colocar no ar gratuitamente em 5 minutos (Supabase + Vercel)

### Passo 1 — Banco em Tempo Real Gratuito no Supabase
1. Acesse [supabase.com](https://supabase.com) e crie um projeto gratuito (**Free Tier**).
2. No menu lateral, clique em **SQL Editor** → **New query**.
3. Copie todo o conteúdo de `supabase/schema.sql`, cole no editor e clique em **Run**.
4. Vá em **Project Settings → API** e copie:
   - **Project URL** (`VITE_SUPABASE_URL`)
   - **anon / public key** (`VITE_SUPABASE_ANON_KEY`)

### Passo 2 — Hospedagem Gratuita na Vercel
1. Suba esta pasta para um repositório no GitHub (ou use a CLI da Vercel).
2. Acesse [vercel.com](https://vercel.com) → **Add New Project** → importe o repositório.
3. Em **Environment Variables**, adicione:
   - `VITE_SUPABASE_URL` = *(sua URL do Supabase)*
   - `VITE_SUPABASE_ANON_KEY` = *(sua anon key do Supabase)*
4. Clique em **Deploy** — em ~40 segundos o site estará no ar com HTTPS e CDN global!

### Rodar localmente para testar
```bash
npm install
npm run dev
```
> Sem configurar o `.env`, o sistema opera automaticamente em **Modo Local** (sincronizando abas do mesmo navegador em tempo real) para testes imediatos.
