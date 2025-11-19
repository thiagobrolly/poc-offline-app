import { Platform } from 'react-native';

/**
 * Configuração da URL da API
 * 
 * IMPORTANTE: Ajuste estas URLs conforme seu ambiente:
 * 
 * 1. Para Android Emulator:
 *    - Use 10.0.2.2 (endereço especial que aponta para o localhost do host)
 * 
 * 2. Para iOS Simulator:
 *    - Use localhost normalmente
 * 
 * 3. Para dispositivo físico (Android ou iOS):
 *    - Use o IP local da sua máquina (ex: 192.168.1.100)
 *    - Descubra seu IP com: ipconfig (Windows) ou ifconfig (Mac/Linux)
 *    - IMPORTANTE: Seu dispositivo e computador devem estar na mesma rede WiFi!
 * 
 * 4. Para testar em produção:
 *    - Substitua por sua URL de produção (ex: https://api.seuapp.com)
 */

// ⚠️ SE ESTIVER USANDO DISPOSITIVO FÍSICO, SUBSTITUA PELO SEU IP LOCAL
const LOCAL_IP = '192.168.1.100'; // <-- MUDE AQUI para seu IP local se necessário

export const API_CONFIG = {
  // URL base da API conforme a plataforma
  BASE_URL: Platform.select({
    android: __DEV__ 
      ? 'http://10.0.2.2:3000/api'  // Emulador Android
      : `http://${LOCAL_IP}:3000/api`, // Dispositivo físico Android
    ios: __DEV__
      ? 'http://localhost:3000/api'    // Simulator iOS
      : `http://${LOCAL_IP}:3000/api`, // Dispositivo físico iOS
    default: 'http://localhost:3000/api',
  }),
  
  // Timeout em milissegundos (35s - maior que o timeout do sync service)
  TIMEOUT: 35000,
  
  // Headers padrão
  HEADERS: {
    'Content-Type': 'application/json',
  },
};

// Log da configuração atual (apenas em desenvolvimento)
if (__DEV__) {
  console.log('🌐 Configuração da API:');
  console.log(`   Platform: ${Platform.OS}`);
  console.log(`   URL: ${API_CONFIG.BASE_URL}`);
  console.log(`   Timeout: ${API_CONFIG.TIMEOUT}ms`);
}
