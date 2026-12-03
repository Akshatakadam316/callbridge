import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import LinearGradient from 'react-native-linear-gradient';
import Icon from 'react-native-vector-icons/FontAwesome6';
import AntDesign from 'react-native-vector-icons/AntDesign';
import DeviceInfo from 'react-native-device-info';
import { RootStackParamList } from '../App';

type LoginRouteProp = RouteProp<RootStackParamList, 'Login'>;
type LoginNavProp = NativeStackNavigationProp<RootStackParamList, 'Login'>;

interface LoginProps {
  onLogin?: (
    username: string,
    password: string,
    deviceId: string,
  ) => Promise<void> | void;
  initialError?: string | null;
}

type FocusedField = 'username' | 'password' | null;

export default function Login({ onLogin, initialError = null }: LoginProps) {
  const navigation = useNavigation<LoginNavProp>();
  const route = useRoute<LoginRouteProp>();

  const [deviceId, setDeviceId] = useState<string>(
    route.params?.device_id || '',
  );
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [focusedField, setFocusedField] = useState<FocusedField>(null);
  const [error, setError] = useState<string | null>(initialError);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  useEffect(() => {
    const resolveDeviceId = async () => {
      if (route.params?.device_id) {
        setDeviceId(route.params.device_id);
        console.log(
          'Login received device_id from SplashScreen =>',
          route.params.device_id,
        );
      } else {
        const fallbackId = await DeviceInfo.getUniqueId();
        setDeviceId(fallbackId);
        console.log('Login fallback device_id =>', fallbackId);
      }
    };
    resolveDeviceId();
  }, [route.params?.device_id]);

  const handleSubmit = async () => {
    setError(null);

    const trimmedUsername = username.trim();
    const trimmedPassword = password.trim();

    if (!trimmedUsername || !trimmedPassword) {
      setError('Please enter both username and password.');
      return;
    }

    try {
      setIsLoading(true);

      const activeDeviceId = deviceId || (await DeviceInfo.getUniqueId());

      if (onLogin) {
        await onLogin(trimmedUsername, trimmedPassword, activeDeviceId);
        return;
      }

      const response = await fetch('http://192.168.1.204:3000/api/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          username: trimmedUsername,
          password: trimmedPassword,
          device_id: activeDeviceId,
        }),
      });

      const contentType = response.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? await response.json().catch(() => ({}))
        : {};

      const redirectedToLogin =
        response.redirected ||
        (typeof response.url === 'string' && response.url.endsWith('/login'));

      if (!response.ok || redirectedToLogin) {
        throw new Error(
          data?.message || data?.error || 'Invalid username or password.',
        );
      }

      console.log('Login success:', data, 'device_id:', activeDeviceId);

      navigation.replace('Dashboard', {
        user_id: data?.user_id ? String(data.user_id) : '',
        device_id: activeDeviceId,
      });
    } catch (err: any) {
      const msg =
        err?.message || 'Unable to connect to server. Please try again.';
      setError(msg);
      setUsername('');
      setPassword('');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <LinearGradient
      colors={['#0f172a', '#082f49', '#0f172a']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.gradient}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.card}>
            {/* Header */}
            <View style={styles.header}>
              <View style={styles.iconBadge}>
                <Icon name="bullhorn" size={24} color="#ffffff" solid />
              </View>
              <Text style={styles.title}>
                CALL<Text style={styles.titleAccent}>BRIDGE</Text> SERVER
              </Text>
              <Text style={styles.subtitle}>
                AUDIO BROADCAST &amp; WHITELIST PORTAL
              </Text>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>MCGM VTMS Integrated</Text>
              </View>
            </View>

            {/* Error Alert */}
            {error ? (
              <View style={styles.errorBox}>
                <Icon
                  name="circle-exclamation"
                  size={16}
                  color="#ef4444"
                  style={styles.errorIcon}
                />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {/* Username */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>USERNAME</Text>
              <View
                style={[
                  styles.inputWrapper,
                  focusedField === 'username' && styles.inputWrapperFocused,
                ]}
              >
                <Icon
                  name="user"
                  size={14}
                  color={focusedField === 'username' ? '#1e3a8a' : '#94a3b8'}
                  style={styles.leftIcon}
                />
                <TextInput
                  value={username}
                  onChangeText={setUsername}
                  onFocus={() => setFocusedField('username')}
                  onBlur={() =>
                    setFocusedField(prev => (prev === 'username' ? null : prev))
                  }
                  placeholder="Enter your VTMS or admin username"
                  placeholderTextColor="#94a3b8"
                  autoCapitalize="none"
                  autoCorrect={false}
                  underlineColorAndroid="transparent"
                  style={styles.inputWithLeftIcon}
                />
              </View>
            </View>

            {/* Password */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>PASSWORD</Text>
              <View
                style={[
                  styles.inputWrapper,
                  focusedField === 'password' && styles.inputWrapperFocused,
                ]}
              >
                <Icon
                  name="lock"
                  size={14}
                  color={focusedField === 'password' ? '#1e3a8a' : '#94a3b8'}
                  style={styles.leftIcon}
                />
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  onFocus={() => setFocusedField('password')}
                  onBlur={() =>
                    setFocusedField(prev => (prev === 'password' ? null : prev))
                  }
                  placeholder="Enter your password"
                  placeholderTextColor="#94a3b8"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  underlineColorAndroid="transparent"
                  style={styles.inputBothIcons}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword(prev => !prev)}
                  style={styles.rightIconBtn}
                  accessibilityLabel="Toggle password visibility"
                >
                  <Icon
                    name={showPassword ? 'eye-slash' : 'eye'}
                    size={15}
                    color="#94a3b8"
                  />
                </TouchableOpacity>
              </View>
            </View>

            {/* Submit Button */}
            <TouchableOpacity
              onPress={handleSubmit}
              disabled={isLoading}
              activeOpacity={0.85}
              style={[styles.submitBtn, isLoading && styles.submitBtnDisabled]}
            >
              {isLoading ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <View style={styles.btnContent}>
                  <Text style={styles.submitBtnText}>Sign In to Call Bridge</Text>
                  <AntDesign name="arrowright" color="#ffffff" size={20} />
                </View>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradient: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
  },
  header: {
    alignItems: 'center',
    marginBottom: 28,
  },
  iconBadge: {
    backgroundColor: '#0284c7',
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
    elevation: 4,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    color: '#1e293b',
    letterSpacing: -0.5,
  },
  titleAccent: {
    color: '#0284c7',
  },
  subtitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748b',
    letterSpacing: 1.5,
    marginTop: 4,
    textAlign: 'center',
  },
  badge: {
    backgroundColor: '#f0f9ff',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    marginTop: 8,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0369a1',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fef2f2',
    borderLeftWidth: 4,
    borderLeftColor: '#ef4444',
    padding: 12,
    borderRadius: 6,
    marginBottom: 20,
  },
  errorIcon: {
    marginRight: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: '#991b1b',
  },
  fieldGroup: {
    marginBottom: 20,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    backgroundColor: '#f8fafc',
    borderWidth: 1.5,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingLeft: 14,
  },
  inputWrapperFocused: {
    borderColor: '#0284c7',
    borderWidth: 3,
    backgroundColor: '#ffffff',
  },
  leftIcon: {
    marginRight: 10,
  },
  inputWithLeftIcon: {
    flex: 1,
    minHeight: 44,
    paddingRight: 14,
    fontSize: 14,
    color: '#1e293b',
  },
  inputBothIcons: {
    flex: 1,
    minHeight: 44,
    paddingRight: 8,
    fontSize: 14,
    color: '#0284c7',
  },
  rightIconBtn: {
    height: 44,
    width: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  submitBtn: {
    minHeight: 48,
    backgroundColor: '#0284c7',
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
    marginTop: 4,
  },
  submitBtnDisabled: {
    backgroundColor: '#7dd3fc',
  },
  btnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  submitBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
});