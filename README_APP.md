# App de Posts - React Native com Expo

Aplicativo mobile desenvolvido com React Native e Expo Router para consumir a API de posts com autenticação JWT.

## 🚀 Funcionalidades Implementadas

### ✅ Autenticação
- Tela de login e registro
- Gerenciamento de token JWT com SecureStore
- Roteamento protegido (redirecionamento automático)
- Logout com limpeza de sessão

### ✅ Posts
- Listar todos os posts com scroll infinito
- Visualizar fotos dos posts
- Sistema de likes (curtir posts)
- Pull-to-refresh para atualizar lista
- Criar novos posts com foto e descrição
- Selecionar foto da galeria ou tirar foto com câmera
- Upload de imagens para API

## 📱 Estrutura de Telas

```
/login                    # Tela de login/registro
/(tabs)/index            # Feed de posts (Tab 1)
/(tabs)/two              # Criar post (Tab 2)
```

## 🗂️ Arquitetura

```
app/
├── (tabs)/              # Telas com navegação por tabs
│   ├── _layout.tsx      # Layout das tabs com ícones e logout
│   ├── index.tsx        # Tela de feed de posts
│   └── two.tsx          # Tela de criar post
├── login.tsx            # Tela de autenticação
└── _layout.tsx          # Layout raiz com AuthProvider e roteamento

context/
└── AuthContext.tsx      # Context de autenticação global

services/
└── api.ts               # Configuração do Axios e endpoints da API
```

## 🔧 Configuração

### 1. Instalar Dependências

```bash
npm install
```

### 2. Configurar URL da API

Edite o arquivo `services/api.ts` e altere a URL da API:

```typescript
const API_URL = 'http://SEU_IP:3000/api';
// Para Android Emulator: http://10.0.2.2:3000/api
// Para iOS Simulator: http://localhost:3000/api
// Para dispositivo físico: http://SEU_IP_LOCAL:3000/api
```

### 3. Executar o App

```bash
# Iniciar o Expo
npm start

# Ou diretamente em uma plataforma
npm run android
npm run ios
```

## 📡 Integração com API

O app consome os seguintes endpoints:

### Autenticação
- `POST /api/auth/register` - Registrar novo usuário
- `POST /api/auth/login` - Login de usuário

### Posts
- `GET /api/posts` - Listar todos os posts
- `POST /api/posts` - Criar novo post (multipart/form-data)
- `POST /api/posts/:id/like` - Curtir um post
- `GET /api/posts/:id` - Buscar post específico
- `PUT /api/posts/:id` - Atualizar post
- `DELETE /api/posts/:id` - Deletar post

## 🔐 Gerenciamento de Autenticação

- Token JWT armazenado com `expo-secure-store`
- Interceptor automático do Axios adiciona o token em todas as requisições
- Verificação de autenticação no layout raiz
- Redirecionamento automático para login se não autenticado

## 📦 Dependências Principais

```json
{
  "axios": "^1.x",                                    // Cliente HTTP
  "expo-image-picker": "^15.x",                      // Seleção de imagens
  "expo-secure-store": "^13.x",                      // Armazenamento seguro
  "@react-native-async-storage/async-storage": "^1.x" // Storage async
}
```

## 🎨 Features da UI

- Modo claro/escuro automático
- Pull-to-refresh nos posts
- Loading states
- Alerts para feedback do usuário
- Preview de imagem antes de postar
- Ícones do FontAwesome
- Design responsivo

## 🔄 Fluxo do Usuário

1. **Primeira vez**: App abre na tela de login
2. **Login/Registro**: Usuário se autentica
3. **Feed**: Visualiza posts, pode curtir
4. **Criar Post**: Seleciona foto, adiciona descrição, publica
5. **Logout**: Pode fazer logout pelo botão no header

## ⚠️ Observações Importantes

### URL da API
- Para testar no emulador Android, use `http://10.0.2.2:3000/api`
- Para testar no dispositivo físico, use o IP da sua máquina na rede local
- Certifique-se de que o backend está rodando

### Permissões
O app solicita permissões para:
- Acessar galeria de fotos
- Usar câmera

### Upload de Imagens
- As imagens são enviadas como `multipart/form-data`
- Compressão automática com qualidade 0.8
- Suporte a edição antes do upload

## 🐛 Troubleshooting

**Problema**: App não conecta com API
- Verifique se o backend está rodando
- Confirme a URL da API no arquivo `services/api.ts`
- Teste o endpoint no Postman primeiro

**Problema**: Erro ao fazer upload de foto
- Verifique as permissões de câmera/galeria
- Confirme que o backend aceita multipart/form-data
- Verifique o formato da imagem

**Problema**: Token não persiste após fechar app
- Verifique se o expo-secure-store está instalado corretamente
- Limpe o cache: `npx expo start -c`

## 📝 Próximos Passos

Possíveis melhorias:
- [ ] Cache offline com AsyncStorage
- [ ] Editar e deletar posts próprios
- [ ] Perfil de usuário
- [ ] Comentários em posts
- [ ] Pesquisar posts
- [ ] Paginação da lista de posts
- [ ] Otimistic updates nos likes
- [ ] Compartilhar posts
