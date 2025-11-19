import { Text, View } from '@/components/Themed';
import { useSync } from '@/context/SyncContext';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { postsService } from '@/services/posts';
import { syncService } from '@/services/sync';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
} from 'react-native';

export default function CreatePostScreen() {
  const [description, setDescription] = useState('');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const { startSync, finishSync, updateProgress } = useSync();
  const { isOnline } = useNetworkStatus({
    onSyncStart: startSync,
    onSyncFinish: finishSync,
    onSyncProgress: updateProgress,
  });
  const router = useRouter();

  useEffect(() => {
    loadPendingCount();
  }, []);

  async function loadPendingCount() {
    try {
      const count = await syncService.getPendingCount();
      setPendingCount(count);
    } catch (error) {
      console.error('Error loading pending count:', error);
    }
  }

  async function pickImage() {
    const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
    
    if (permissionResult.granted === false) {
      Alert.alert('Erro', 'Permissão para acessar a galeria é necessária!');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false, // Desabilita edição para evitar problemas de UI
      quality: 0.8,
      exif: false,
    });

    if (!result.canceled && result.assets[0]) {
      setImageUri(result.assets[0].uri);
    }
  }

  async function takePhoto() {
    const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
    
    if (permissionResult.granted === false) {
      Alert.alert('Erro', 'Permissão para usar a câmera é necessária!');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: false, // Desabilita edição para evitar problemas de UI
      quality: 0.8,
      exif: false,
    });

    if (!result.canceled && result.assets[0]) {
      setImageUri(result.assets[0].uri);
    }
  }

  async function handleSubmit() {
    if (!imageUri || !description.trim()) {
      Alert.alert('Erro', 'Por favor, selecione uma foto e adicione uma descrição');
      return;
    }

    setLoading(true);
    try {
      console.log('📝 Iniciando criação do post...');
      const formData = new FormData();
      
      // Adiciona a imagem ao FormData
      const uriParts = imageUri.split('.');
      const fileType = uriParts[uriParts.length - 1];
      
      formData.append('photo', {
        uri: imageUri,
        name: `photo.${fileType}`,
        type: `image/${fileType}`,
      } as any);
      
      formData.append('description', description);

      console.log('📤 Chamando postsService.create...');
      const result = await postsService.create(formData);
      console.log('✅ Post criado:', result);
      
      // Para o loading imediatamente após criar
      setLoading(false);
      
      // Limpa os campos
      setDescription('');
      setImageUri(null);
      
      const message = isOnline 
        ? 'Post criado com sucesso!' 
        : 'Post criado! Será sincronizado quando você voltar a ficar online.';
      
      // Mostra o alerta e navega
      Alert.alert('Sucesso', message, [
        {
          text: 'OK',
          onPress: () => {
            router.push('/(tabs)');
          },
        },
      ]);
      
      // Navega automaticamente após 1 segundo, mesmo se o usuário não clicar
      setTimeout(() => {
        router.push('/(tabs)');
      }, 1000);
      
    } catch (error: any) {
      setLoading(false);
      Alert.alert(
        'Erro',
        error.response?.data?.message || 'Não foi possível criar o post'
      );
      console.error('❌ Create post error:', error);
    }
  }

  return (
    <ScrollView style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>Criar Post</Text>
        
        {!isOnline && (
          <View style={styles.offlineBanner}>
            <Text style={styles.offlineText}>
              📵 Modo Offline - O post será sincronizado automaticamente
            </Text>
            {pendingCount > 0 && (
              <Text style={styles.pendingText}>
                📋 {pendingCount} {pendingCount === 1 ? 'item pendente' : 'itens pendentes'}
              </Text>
            )}
          </View>
        )}

        <View style={styles.imageContainer}>
          {imageUri ? (
            <Image source={{ uri: imageUri }} style={styles.image} />
          ) : (
            <View style={styles.imagePlaceholder}>
              <Text style={styles.placeholderText}>Nenhuma imagem selecionada</Text>
            </View>
          )}
        </View>

        <View style={styles.buttonRow}>
          <TouchableOpacity style={styles.imageButton} onPress={pickImage}>
            <Text style={styles.imageButtonText}>📷 Galeria</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.imageButton} onPress={takePhoto}>
            <Text style={styles.imageButtonText}>📸 Câmera</Text>
          </TouchableOpacity>
        </View>

        <TextInput
          style={styles.input}
          placeholder="Descrição do post"
          value={description}
          onChangeText={setDescription}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
        />

        <TouchableOpacity
          style={[styles.submitButton, loading && styles.buttonDisabled]}
          onPress={handleSubmit}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.submitButtonText}>Publicar</Text>
          )}
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 20,
  },
  offlineBanner: {
    backgroundColor: '#FFA500',
    padding: 10,
    borderRadius: 8,
    marginBottom: 15,
    alignItems: 'center',
  },
  offlineText: {
    color: '#fff',
    fontSize: 12,
    textAlign: 'center',
  },
  pendingText: {
    color: '#fff',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 4,
    fontWeight: '600',
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    marginBottom: 20,
    textAlign: 'center',
  },
  imageContainer: {
    marginBottom: 20,
    alignItems: 'center',
  },
  image: {
    width: '100%',
    height: 300,
    borderRadius: 10,
  },
  imagePlaceholder: {
    width: '100%',
    height: 300,
    borderRadius: 10,
    backgroundColor: '#f0f0f0',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#ddd',
    borderStyle: 'dashed',
  },
  placeholderText: {
    color: '#999',
    fontSize: 16,
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  imageButton: {
    flex: 1,
    backgroundColor: '#f0f0f0',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginHorizontal: 5,
  },
  imageButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  input: {
    backgroundColor: '#f5f5f5',
    padding: 15,
    borderRadius: 8,
    marginBottom: 20,
    fontSize: 16,
    minHeight: 100,
  },
  submitButton: {
    backgroundColor: '#007AFF',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
});
