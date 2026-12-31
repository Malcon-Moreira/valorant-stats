# ValoStats

Estatísticas, ranking e recordes de um grupo de amigos no Valorant.

- **Backend** (raiz): Flask no Render, Postgres no Neon, dados da API da HenrikDev.
- **Site** (`valorant-dashboard/`): React e Vite na Vercel.

## Rodar localmente

```bash
pip install -r requirements.txt pytest
python app.py                       # lê as variáveis de um arquivo .env

cd valorant-dashboard && npm install
VITE_API_URL=http://localhost:5000 npm run dev
```

Testes: `DATABASE=postgresql+psycopg://... python -m pytest tests` (**o banco indicado é apagado**; use um só para testes) e, no site, `npm run lint` e `npm test`.

## Variáveis do backend

| Variável | Para quê |
|---|---|
| `DATABASE`, `CHAVE_API`, `API_KEY`, `REGION` | Banco, assinatura dos logins (32+ caracteres), API da HenrikDev e região |
| `GREEN_API_URL`, `GREEN_API_ID`, `GREEN_API_TOKEN`, `WHATSAPP_GROUP_ID` | Mensagens no grupo |
| `WHATSAPP_ADMIN_ID` | Opcional: quem recebe os pedidos de conta e o aviso de 80% da cota grátis |
| `NEON_API_KEY`, `NEON_PROJECT_ID` | Opcional: cópia semanal do banco e consumo do Neon |
| `BREVO_API_KEY`, `EMAIL_REMETENTE` | Opcional: recuperação de senha e avisos de conta por e-mail |

## Contas e admin (`contas.py`)

Uma conta nova nasce pendente e só entra depois que o admin a aprova na tela Admin do site. O aviso de pedido novo vai para `WHATSAPP_ADMIN_ID` ou, sem ele, por e-mail, se o Brevo estiver configurado. Só pode haver um admin, definido direto no banco:

```sql
UPDATE player SET admin = TRUE WHERE id_player = ...;
```

## Tarefas automáticas (`tarefas.py`)

O backend fica ligado das 14h às 3h de Brasília para caber nas horas grátis do Render. A Vercel o acorda (`valorant-dashboard/api/acordar.js`); depois ele se mantém ligado, sincroniza as partidas, manda as mensagens do grupo e faz a cópia do banco. O esquema do banco é atualizado sozinho por `banco.py`.
