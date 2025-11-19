# Sistema Offline com WatermelonDB

## 📱 Visão Geral

O aplicativo agora suporta funcionamento completo em modo offline usando **WatermelonDB** como banco de dados local SQLite. Todas as operações de posts (criar, curtir, deletar) funcionam offline e são sincronizadas automaticamente quando a conexão for restaurada.

## 🏗️ Arquitetura

### Componentes Principais

1. **WatermelonDB** - Banco de dados local SQLite
   - `src/database/schema.ts` - Define a estrutura das tabelas
   - `src/database/models/Post.ts` - Model para posts
   - `src/database/models/SyncQueue.ts` - Model para fila de sincronização
   - `src/database/index.ts` - Configuração do banco

2. **Serviço de Posts** (`src/services/posts.ts`)
   - Abstração que usa o banco local para todas as operações
   - Adiciona operações à fila de sincronização
   - Tenta sincronizar imediatamente se estiver online

3. **Serviço de Sincronização** (`src/services/sync.ts`)
   - `syncFromServer()` - Busca posts do servidor e atualiza o banco local
   - `syncToServer()` - Envia ações pendentes da fila para o servidor
   - `fullSync()` - Executa sincronização completa (bidirecional)
   - `addToQueue()` - Adiciona operação à fila para sincronização posterior

4. **Hook de Status de Rede** (`src/hooks/useNetworkStatus.ts`)
   - Monitora o status da conexão (online/offline)
   - Dispara sincronização automática quando volta a ficar online

## 🔄 Fluxo de Funcionamento

### Quando Online
1. Usuário realiza uma ação (criar, curtir, deletar post)
2. Ação é salva no banco local imediatamente
3. Ação é adicionada à fila de sincronização
4. Sistema tenta sincronizar imediatamente com o servidor
5. Se sucesso, remove da fila e marca como sincronizado
6. Se falha, mantém na fila para tentar depois

### Quando Offline
1. Usuário realiza uma ação
2. Ação é salva no banco local imediatamente (resposta instantânea)
3. Ação é adicionada à fila de sincronização
4. Banner laranja aparece informando modo offline
5. Ações ficam pendentes na fila

### Ao Voltar Online
1. Hook detecta mudança de status
2. Dispara `fullSync()` automaticamente
3. Envia todas as ações pendentes da fila
4. Busca atualizações do servidor
5. Atualiza interface com dados sincronizados

## 📊 Estrutura do Banco

### Tabela `posts`
```typescript
- id: string (local)
- server_id: string (ID do servidor após sincronizar)
- description: string
- photo: string
- likes: number
- user_id: string
- user_name: string
- synced: boolean (indica se está sincronizado)
- deleted_at: timestamp (soft delete)
- created_at: timestamp
- updated_at: timestamp
```

### Tabela `sync_queue`
```typescript
- id: string
- action: string ('create' | 'update' | 'delete' | 'like')
- entity: string ('post')
- entity_id: string (ID local do post)
- data: string (JSON com dados da operação)
- retries: number (contador de tentativas)
- created_at: timestamp
```

## 🎯 Funcionalidades Implementadas

### ✅ Listagem de Posts
- Sempre busca do cache local primeiro (resposta instantânea)
- Sincroniza do servidor em background se online
- Atualiza automaticamente quando volta online

### ✅ Criar Post
- Salva localmente imediatamente
- Adiciona à fila de sincronização
- Mostra mensagem diferente se offline
- Sincroniza quando possível

### ✅ Curtir Post
- Incrementa likes localmente (feedback instantâneo)
- Adiciona à fila de sincronização
- Sincroniza com servidor quando online

### ✅ Deletar Post
- Marca como deletado localmente (soft delete)
- Adiciona à fila de sincronização
- Remove do servidor quando online

### ✅ Indicadores Visuais
- Banner laranja quando offline
- Mensagens adaptadas ao status de conexão

## 🔧 Configuração Técnica

### Dependências Adicionadas
```json
{
  "@nozbe/watermelondb": "^0.28.0",
  "@nozbe/with-observables": "^1.6.0",
  "@react-native-community/netinfo": "^11.4.1"
}
```

### Babel Configuration
```js
plugins: [
  ['@babel/plugin-proposal-decorators', { legacy: true }],
  '@babel/plugin-proposal-class-properties',
]
```

### Metro Configuration
```js
config.resolver.sourceExts = [...config.resolver.sourceExts, 'mjs'];
```

### Android Build.gradle
```groovy
ndk {
  abiFilters "armeabi-v7a", "arm64-v8a", "x86", "x86_64"
}
```

## 🚀 Como Usar

### Para Desenvolvedores

1. **Limpar build e reinstalar**
```bash
cd android && ./gradlew clean && cd ..
npx expo run:android
```

2. **Acessar dados do banco**
- Os dados ficam persistidos no SQLite local do dispositivo
- Use o Flipper ou React Native Debugger para inspecionar

3. **Testar modo offline**
- Ative modo avião no dispositivo
- Ou use o Network Link Conditioner no iOS
- Ou simule no Android via Developer Options

### Solução de Problemas

#### Banco não sincroniza
- Verifique os logs do console para erros
- Confirme que a API está acessível
- Verifique se há itens na fila: `syncService.getPendingCount()`

#### Erro ao buildar Android
```bash
cd android
./gradlew clean
cd ..
rm -rf node_modules
npm install --legacy-peer-deps
npx expo run:android
```

## 📝 Próximas Melhorias

- [ ] Resolver conflitos de sincronização
- [ ] Implementar retry exponencial para sincronização
- [ ] Adicionar indicador de itens pendentes
- [ ] Implementar sincronização de imagens offline
- [ ] Adicionar logs de sincronização para debug
- [ ] Implementar limpeza automática de posts antigos

## 🔒 Considerações de Segurança

- Dados sensíveis no SQLite não são criptografados por padrão
- Token de autenticação continua no SecureStore (criptografado)
- Considere usar `@nozbe/watermelondb-sqlite-encrypted` para produção

## 📚 Referências

- [WatermelonDB Documentation](https://watermelondb.dev/docs)
- [React Native NetInfo](https://github.com/react-native-netinfo/react-native-netinfo)
- [Expo SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/)
