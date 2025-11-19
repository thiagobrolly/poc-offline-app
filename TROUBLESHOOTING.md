# 🔧 Guia de Troubleshooting - Erro de Network

## ❌ Erro: "Network Error" ou "AxiosError: Network Error"

Este erro significa que o app não consegue se conectar com a API. Siga os passos abaixo:

### ✅ Checklist de Verificação

#### 1. **Verifique se o backend está rodando**
```bash
# No diretório do backend, execute:
npm run dev

# Você deve ver algo como:
# Server running on http://localhost:3000
```

#### 2. **Teste a API manualmente**
```bash
# Abra outro terminal e teste:
curl http://localhost:3000/api/auth/login

# Ou use o Postman/Insomnia para testar
```

#### 3. **Configure a URL correta no app**

Edite o arquivo `config/api.config.ts`:

##### 🤖 **Para Android Emulator (AVD)**
```typescript
const LOCAL_IP = '10.0.2.2'; // Já está configurado por padrão
```

##### 🍎 **Para iOS Simulator**
```typescript
// Funciona com localhost (já está configurado)
```

##### 📱 **Para Dispositivo Físico (Android ou iOS)**

1. **Descubra seu IP local:**

   **No Mac/Linux:**
   ```bash
   ifconfig | grep "inet "
   # Procure por algo como: 192.168.1.100
   ```

   **No Windows:**
   ```bash
   ipconfig
   # Procure por: Endereço IPv4
   ```

2. **Atualize o arquivo `config/api.config.ts`:**
   ```typescript
   const LOCAL_IP = '192.168.1.100'; // ⚠️ MUDE AQUI para seu IP
   ```

3. **IMPORTANTE:** 
   - Seu celular e computador devem estar na **mesma rede WiFi**
   - Desative VPN se estiver usando
   - Alguns roteadores bloqueiam comunicação entre dispositivos

#### 4. **Verifique o Firewall**

##### Mac:
```bash
# Permita conexões na porta 3000
sudo /usr/libexec/ApplicationFirewall/socketfilterfw --add /usr/local/bin/node
```

##### Windows:
- Vá em: Configurações → Firewall → Permitir aplicativo
- Adicione Node.js às exceções

##### Linux:
```bash
sudo ufw allow 3000
```

#### 5. **Força o backend a escutar em todas as interfaces**

Edite o `server.ts` do backend:
```typescript
// Em vez de:
app.listen(3000)

// Use:
app.listen(3000, '0.0.0.0', () => {
  console.log('Server running on http://0.0.0.0:3000');
});
```

#### 6. **Reinicie tudo**
```bash
# Terminal 1 - Backend
cd backend
npm run dev

# Terminal 2 - App
cd app/offline-app
# Pare o Metro (Ctrl+C) e reinicie
npm start

# Depois reconstrua o app:
npx expo run:android
# ou
npx expo run:ios
```

### 🔍 Debug Avançado

#### Veja os logs do app:
```bash
# Android
npx react-native log-android

# iOS
npx react-native log-ios
```

#### No código, você verá logs como:
```
🌐 Configuração da API:
   Platform: android
   URL: http://10.0.2.2:3000/api
   Timeout: 10000ms

🔵 Requisição: POST http://10.0.2.2:3000/api/auth/register
```

Se não aparecer `✅ Resposta`, o problema está na conexão.

### 🆘 Soluções Rápidas por Cenário

| Cenário | Solução |
|---------|---------|
| Android Emulator (AVD) | Use `10.0.2.2:3000` (já configurado) |
| iOS Simulator | Use `localhost:3000` (já configurado) |
| Celular físico | Use seu IP local (ex: `192.168.1.100:3000`) |
| Backend em outro PC | Use o IP do PC do backend |
| Ngrok/Tunneling | Use a URL do ngrok (ex: `https://abc123.ngrok.io`) |

### 🚀 Testando em Produção

Se você já tem uma API em produção:

```typescript
// config/api.config.ts
export const API_CONFIG = {
  BASE_URL: 'https://api.seudominio.com/api',
  // ...
};
```

### ⚠️ Erros Comuns

1. **"Connection refused"** → Backend não está rodando
2. **"Timeout"** → Firewall bloqueando ou URL errada
3. **"Network request failed"** → Problema de CORS ou SSL
4. **"ERR_CONNECTION_REFUSED"** → Porta incorreta

### 📞 Ainda com problemas?

1. Verifique os logs do console do app
2. Verifique os logs do backend
3. Teste a API com curl/Postman primeiro
4. Confirme que está na mesma rede WiFi (dispositivo físico)
5. Tente desabilitar firewall temporariamente para testar
