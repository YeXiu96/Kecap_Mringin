import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Alert,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'hero_user_token';

// Storage helper functions using expo-secure-store (with web localStorage fallback)
export async function saveAuthToken(token: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(TOKEN_KEY, token);
    }
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function getAuthToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(TOKEN_KEY);
    }
    return null;
  }
  return await SecureStore.getItemAsync(TOKEN_KEY);
}

export async function deleteAuthToken(): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(TOKEN_KEY);
    }
    return;
  }
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export default function SecureVaultDemo() {
  const [inputToken, setInputToken] = useState('');
  const [vaultValue, setVaultValue] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleSave = async () => {
    if (!inputToken.trim()) {
      setStatusMessage('Please enter a valid token to save.');
      return;
    }
    try {
      await saveAuthToken(inputToken.trim());
      setStatusMessage('Token saved successfully!');
      setInputToken('');
    } catch (err: any) {
      setStatusMessage(`Error saving: ${err.message}`);
    }
  };

  const handleLoad = async () => {
    try {
      const retrieved = await getAuthToken();
      if (retrieved) {
        setVaultValue(retrieved);
        setStatusMessage(
          Platform.OS === 'web'
            ? 'Token loaded from localStorage.'
            : 'Token loaded from SecureStore.'
        );
      } else {
        setVaultValue(null);
        setStatusMessage('No token found in storage.');
      }
    } catch (err: any) {
      setStatusMessage(`Error loading: ${err.message}`);
    }
  };

  const handleWipe = async () => {
    try {
      await deleteAuthToken();
      setVaultValue(null);
      setStatusMessage('Token wiped from storage.');
    } catch (err: any) {
      setStatusMessage(`Error wiping: ${err.message}`);
    }
  };

  const platformLabel =
    Platform.OS === 'web'
      ? 'Platform: Web Browser (localStorage)'
      : `Platform: Native (${Platform.OS === 'ios' ? 'iOS Keychain' : 'Android Keystore'})`;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Encrypted Vault Demo</Text>

      <View style={styles.badge}>
        <Text style={styles.badgeText}>{platformLabel}</Text>
      </View>

      <TextInput
        style={styles.input}
        placeholder="Enter Hero License Token..."
        placeholderTextColor="#64748b"
        value={inputToken}
        onChangeText={setInputToken}
        autoCapitalize="none"
        autoCorrect={false}
      />

      <TouchableOpacity style={styles.saveButton} onPress={handleSave}>
        <Text style={styles.saveButtonText}>Save Token</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.loadButton} onPress={handleLoad}>
        <Text style={styles.loadButtonText}>Load Token</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.wipeButton} onPress={handleWipe}>
        <Text style={styles.wipeButtonText}>Wipe Token</Text>
      </TouchableOpacity>

      {statusMessage && (
        <View style={styles.statusBox}>
          <Text style={styles.statusText}>{statusMessage}</Text>
        </View>
      )}

      {vaultValue !== null && (
        <View style={styles.vaultCard}>
          <Text style={styles.vaultLabel}>VAULT VALUE</Text>
          <Text style={styles.vaultText}>{vaultValue}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#090d16',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#1e293b',
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    marginVertical: 12,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#ffffff',
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  badge: {
    backgroundColor: '#1e293b',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 4,
    alignSelf: 'center',
    marginVertical: 12,
  },
  badgeText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 10,
    color: '#ffffff',
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
    marginBottom: 14,
  },
  saveButton: {
    backgroundColor: '#f8fafc',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 10,
  },
  saveButtonText: {
    color: '#090d16',
    fontSize: 14,
    fontWeight: '700',
  },
  loadButton: {
    backgroundColor: '#1e293b',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  loadButtonText: {
    color: '#f8fafc',
    fontSize: 14,
    fontWeight: '600',
  },
  wipeButton: {
    backgroundColor: '#1e293b',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#dc2626',
  },
  wipeButtonText: {
    color: '#f87171',
    fontSize: 14,
    fontWeight: '600',
  },
  statusBox: {
    backgroundColor: '#111827',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#1f2937',
    alignItems: 'center',
    marginBottom: 12,
  },
  statusText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '500',
  },
  vaultCard: {
    backgroundColor: '#0f172a',
    borderRadius: 10,
    padding: 16,
    borderWidth: 1,
    borderColor: '#22c55e',
    alignItems: 'center',
  },
  vaultLabel: {
    color: '#64748b',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 6,
  },
  vaultText: {
    color: '#4ade80',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
});
