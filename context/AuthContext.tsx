import * as SecureStore from 'expo-secure-store';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { authApi, LoginData, RegisterData, User } from '../services/api';

interface AuthContextData {
  user: User | null;
  loading: boolean;
  signIn: (data: LoginData) => Promise<void>;
  signUp: (data: RegisterData) => Promise<void>;
  signOut: () => Promise<void>;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextData>({} as AuthContextData);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadStoredData();
  }, []);

  async function loadStoredData() {
    try {
      const storedUser = await SecureStore.getItemAsync('user');
      const storedToken = await SecureStore.getItemAsync('userToken');

      if (storedUser && storedToken) {
        setUser(JSON.parse(storedUser));
      }
    } catch (error) {
      console.error('Error loading stored data:', error);
    } finally {
      setLoading(false);
    }
  }

  async function signIn(data: LoginData) {
    try {
      console.log('🔐 Tentando fazer login...');
      const response = await authApi.login(data);
      
      await SecureStore.setItemAsync('userToken', response.token);
      await SecureStore.setItemAsync('user', JSON.stringify(response.user));
      
      setUser(response.user);
      console.log('✅ Login realizado com sucesso!');
    } catch (error: any) {
      console.error('❌ Sign in error:', error);
      console.error('Detalhes:', error.message);
      throw error;
    }
  }

  async function signUp(data: RegisterData) {
    try {
      console.log('📝 Tentando registrar usuário...');
      const response = await authApi.register(data);
      
      await SecureStore.setItemAsync('userToken', response.token);
      await SecureStore.setItemAsync('user', JSON.stringify(response.user));
      
      setUser(response.user);
      console.log('✅ Registro realizado com sucesso!');
    } catch (error: any) {
      console.error('❌ Sign up error:', error);
      console.error('Detalhes:', error.message);
      throw error;
    }
  }

  async function signOut() {
    try {
      await SecureStore.deleteItemAsync('userToken');
      await SecureStore.deleteItemAsync('user');
      setUser(null);
    } catch (error) {
      console.error('Sign out error:', error);
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signIn,
        signUp,
        signOut,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const context = useContext(AuthContext);
  
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  
  return context;
}
