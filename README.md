# Raízes do Desporto — Portal de Notícias e Reportagens

Site de notícias e reportagens exclusivamente dedicado ao desporto, com duas áreas:

- **Site público** (`/`) — página inicial com destaques, filtros por tipo/secção, pesquisa, secção de reportagens e página de leitura do artigo.
- **Painel de administração** (`/admin`) — área protegida por contas de administrador para gerir secções, criar, editar, publicar/despublicar e eliminar notícias e reportagens, com carregamento de imagens de capa.

A aplicação está preparada para ser alojada na **Vercel**, usando **Supabase** (PostgreSQL + Storage) como base de dados e armazenamento de imagens.

## Configurar o Supabase

1. Crie um projeto no [Supabase](https://supabase.com).
2. Abra o **SQL Editor** e execute o conteúdo de `supabase/schema.sql`. Este ficheiro cria:
   - `articles` — notícias e reportagens;
   - `users` — contas de administração (passwords em hash `scrypt`);
   - `sessions` — sessões de login;
   - `sections` — secções definidas pelos administradores;
   - `allowed_emails` — emails autorizados a criar conta;
   - o bucket público `uploads` no Storage para imagens de capa.
3. Em **Project Settings → API**, copie:
   - `Project URL` → `SUPABASE_URL`
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY`

> A `service_role` key é secreta. Nunca a coloque no código do frontend nem num repositório público.

### Variáveis de ambiente

Crie um ficheiro `.env` localmente (ou configure-as na Vercel em **Settings → Environment Variables**):

```env
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=a-sua-service-role-key
SUPABASE_UPLOAD_BUCKET=uploads
ALLOWED_EMAILS=
```

### Emails autorizados a criar conta

O registo no painel só funciona para emails autorizados. Pode gerir a lista de duas formas:

- na tabela `allowed_emails` do Supabase (uma coluna `email`), inserindo os emails permitidos;
- ou através da variável `ALLOWED_EMAILS` (lista separada por vírgulas).

## Como arrancar localmente

Requer Node.js 20 ou superior.

```bash
npm install
node --env-file=.env server.js
```

Depois abra:

- Site público: <http://localhost:3000>
- Painel de administração: <http://localhost:3000/admin>

## Alojar na Vercel

1. Envie o repositório para o GitHub/GitLab/Bitbucket e importe-o na Vercel.
2. Adicione as variáveis de ambiente `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `SUPABASE_UPLOAD_BUCKET`.
3. Faça deploy. A pasta `public/` é servida como site estático, as rotas `/api/*` são tratadas pela função `api/index.js` e as páginas `/admin` e `/noticia/:id` são reescritas pelo `vercel.json`.

## Funcionalidades do painel

- Registo e início de sessão com contas individuais (nome/email + palavra-passe), cookie `HttpOnly` (sessão de 8 horas) e limite de tentativas.
- **Visão geral** personalizada com o primeiro nome do administrador, estatísticas e conteúdos recentes.
- **Conteúdos**: pesquisa, filtro por tipo (notícia/reportagem) e estado (publicado/rascunho), publicação/despublicação rápida, edição e eliminação com confirmação.
- **Secções**: adicionar e remover as secções do site.
- **Editor**: título, resumo, conteúdo, tipo, secção, autor, estado, data de publicação, destaque na página inicial, imagem de capa (URL ou upload JPG/PNG/WEBP/GIF até 4 MB) e vídeo opcional (YouTube, Vimeo ou link direto MP4/WebM/OGG).
- Barra de formatação visual no conteúdo: negrito, itálico, sublinhado, rasurado, tamanhos de letra, títulos/subtítulos, citações, alinhamento, listas, links, desfazer/refazer e limpar formatação.
- Atalho `Ctrl/Cmd + S` para guardar no editor.

## Estrutura do projeto

```text
.
├── server.js            # Servidor HTTP, API REST, autenticação (também usado pela Vercel)
├── api/index.js         # Função serverless da Vercel
├── vercel.json          # Rewrites da Vercel
├── supabase/schema.sql  # SQL para criar as tabelas e o bucket no Supabase
├── seed.js              # Conteúdos de exemplo (opcional)
└── public/
    ├── index.html       # Página inicial pública
    ├── noticia.html     # Página de leitura do artigo (/noticia/:id)
    ├── admin.html       # Painel de administração (/admin)
    ├── 404.html
    ├── css/
    │   ├── styles.css   # Estilos do site público
    │   └── admin.css    # Estilos do painel
    ├── js/
    │   ├── shared.js    # Cabeçalho, rodapé e utilitários partilhados
    │   ├── app.js       # Lógica da página inicial
    │   ├── article.js   # Lógica da página de artigo
    │   └── admin.js     # Lógica do painel de administração
    └── images/          # Logótipo e capas de exemplo
```

## API

Rotas públicas:

- `GET /api/articles` — lista de conteúdos publicados (suporta `type`, `category`, `q`, `featured`, `limit`).
- `GET /api/articles/:id` — detalhe de um conteúdo publicado.
- `GET /api/sections` — lista de secções definidas pelos administradores.

Rotas de autenticação:

- `POST /api/auth/register` — `{ "name": "...", "email": "...", "password": "..." }`
- `POST /api/auth/login` — `{ "identifier": "nome ou email", "password": "..." }`
- `POST /api/auth/logout`
- `GET /api/auth/me` — devolve o utilizador autenticado (`name`, `email`)

Rotas protegidas (requerem sessão):

- `GET /api/admin/articles`
- `POST /api/admin/articles`
- `PUT /api/admin/articles/:id`
- `PATCH /api/admin/articles/:id` — publicar/despublicar ou alterar destaque
- `DELETE /api/admin/articles/:id`
- `GET /api/admin/sections` — lista de secções
- `POST /api/admin/sections` — `{ "name": "..." }`
- `DELETE /api/admin/sections` — `{ "name": "..." }`
- `POST /api/admin/upload` — corpo binário da imagem com `Content-Type` de imagem

## Notas

- Os dados dos artigos, contas, sessões, secções e emails autorizados ficam todos no Supabase.
- Os ficheiros antigos em `data/` já não são usados pela aplicação.
- Para colocar em produção, use HTTPS e defina uma palavra-passe forte para cada conta de administrador.
