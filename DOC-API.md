# API de Posts com Autenticação

API REST desenvolvida em Node.js com TypeScript para gerenciar posts com fotos, descrição e likes, incluindo sistema de autenticação JWT.

## 🚀 Tecnologias

- **Node.js** + **TypeScript**
- **Express** - Framework web
- **Prisma** - ORM para banco de dados
- **SQLite** - Banco de dados
- **JWT** - Autenticação
- **Bcrypt** - Hash de senhas
- **Multer** - Upload de arquivos

## 📋 Funcionalidades

### Autenticação
- ✅ Registro de usuários
- ✅ Login com JWT
- ✅ Proteção de rotas

### Posts
- ✅ Criar post (com foto, descrição)
- ✅ Listar todos os posts
- ✅ Buscar post por ID
- ✅ Atualizar post
- ✅ Deletar post
- ✅ Sistema de likes

## 🔧 Instalação

```bash
# Instalar dependências
npm install

# Gerar Prisma Client
npm run prisma:generate

# Criar banco de dados e executar migrations
npm run prisma:migrate
```

## 🏃 Executar

```bash
# Modo desenvolvimento (com hot reload)
npm run dev

# Build para produção
npm run build

# Executar produção
npm start
```

## 📡 Endpoints da API

### Autenticação

#### Registrar Usuário
```http
POST /api/auth/register
Content-Type: application/json

{
  "email": "usuario@email.com",
  "password": "senha123",
  "name": "Nome do Usuário"
}
```

#### Login
```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "usuario@email.com",
  "password": "senha123"
}
```

**Resposta:**
```json
{
  "user": {
    "id": "uuid",
    "email": "usuario@email.com",
    "name": "Nome do Usuário"
  },
  "token": "jwt_token_aqui"
}
```

### Posts (Requer Autenticação)

**Todas as rotas de posts requerem o header:**
```
Authorization: Bearer {seu_token_jwt}
```

#### Criar Post
```http
POST /api/posts
Authorization: Bearer {token}
Content-Type: multipart/form-data

photo: [arquivo de imagem]
description: "Descrição do post"
```

#### Listar Todos os Posts
```http
GET /api/posts
Authorization: Bearer {token}
```

#### Buscar Post por ID
```http
GET /api/posts/:id
Authorization: Bearer {token}
```

#### Atualizar Post
```http
PUT /api/posts/:id
Authorization: Bearer {token}
Content-Type: multipart/form-data

photo: [arquivo de imagem] (opcional)
description: "Nova descrição" (opcional)
```

#### Deletar Post
```http
DELETE /api/posts/:id
Authorization: Bearer {token}
```

#### Dar Like em Post
```http
POST /api/posts/:id/like
Authorization: Bearer {token}
```

## 📂 Estrutura do Projeto

```
backend/
├── prisma/
│   └── schema.prisma      # Schema do banco de dados
├── src/
│   ├── middleware/
│   │   ├── auth.ts        # Middleware de autenticação JWT
│   │   └── upload.ts      # Configuração do Multer
│   ├── routes/
│   │   ├── auth.ts        # Rotas de autenticação
│   │   └── posts.ts       # Rotas de posts (CRUD)
│   └── server.ts          # Arquivo principal
├── uploads/               # Pasta para armazenar fotos
├── .env                   # Variáveis de ambiente
├── package.json
└── tsconfig.json
```

## 🔐 Variáveis de Ambiente

Crie um arquivo `.env` na raiz do projeto:

```env
DATABASE_URL="file:./dev.db"
JWT_SECRET="seu-secret-muito-seguro-aqui-mude-em-producao"
PORT=3000
```

## 🗄️ Banco de Dados

O projeto usa SQLite com Prisma ORM. O schema inclui:

- **User**: id, email, password, name, timestamps
- **Post**: id, description, photo, likes, userId, timestamps

Para visualizar o banco de dados:
```bash
npm run prisma:studio
```

## 📝 Exemplos de Uso

### 1. Registrar e fazer login
```bash
# Registrar
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"teste@email.com","password":"senha123","name":"Teste"}'

# Login
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"teste@email.com","password":"senha123"}'
```

### 2. Criar um post
```bash
curl -X POST http://localhost:3000/api/posts \
  -H "Authorization: Bearer SEU_TOKEN" \
  -F "photo=@/caminho/para/imagem.jpg" \
  -F "description=Meu primeiro post!"
```

### 3. Listar posts
```bash
curl http://localhost:3000/api/posts \
  -H "Authorization: Bearer SEU_TOKEN"
```

### 4. Dar like
```bash
curl -X POST http://localhost:3000/api/posts/POST_ID/like \
  -H "Authorization: Bearer SEU_TOKEN"
```

## 📄 Licença

ISC
