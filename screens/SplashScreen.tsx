import React, { useEffect } from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import DeviceInfo from 'react-native-device-info';
import { RootStackParamList } from '../App';

type NavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'SplashScreen'
>;

const API_BASE_URL = 'http://192.168.1.204:3000';
const STARTUP_TIMEOUT_MS = 10000;

export default function SplashScreen() {
  const navigation = useNavigation<NavigationProp>();
  const [isChecking, setIsChecking] = React.useState(true);
  const [serverUnavailable, setServerUnavailable] = React.useState(false);

  useEffect(() => {
    checkLogin();
  }, []);

  const checkLogin = async () => {
    setIsChecking(true);
    setServerUnavailable(false);
    let deviceId = '';
    try {
      deviceId = await DeviceInfo.getUniqueId();
      console.log('Device ID =>', deviceId);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), STARTUP_TIMEOUT_MS);
      let response: Response;
      try {
        response = await fetch(`${API_BASE_URL}/api/app_check_device_login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          signal: controller.signal,
          body: JSON.stringify({
            device_id: deviceId,
          }),
        });
      } finally {
        clearTimeout(timeout);
      }

      const rawText = (await response.text()).trim();
      console.log('Device check response =>', rawText);

     if (response.ok && rawText === '1') {
        setIsChecking(false);
        navigation.replace('Dashboard', {
          user_id: '',
          device_id: deviceId,
        });
      } else {
        setIsChecking(false);
        navigation.replace('Login', { device_id: deviceId });
      }
    } catch (error) {
      console.log('Device login check unavailable; opening login:', error);
      setIsChecking(false);
      setServerUnavailable(true);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>CALL BRIDGE</Text>
      {serverUnavailable ? (
        <View style={styles.serverActions}>
          <Text style={styles.hint}>CallBridge isn’t supported yet</Text>
          <Text style={styles.detail}>The server didn’t respond in 10 seconds.</Text>
          <Text onPress={checkLogin} style={styles.waitButton}>Wait and try again</Text>
          <Text onPress={() => navigation.replace('Login', { device_id: '' })} style={styles.loginButton}>Continue to Login</Text>
        </View>
      ) : (
        <>
          {isChecking ? <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 20 }} /> : null}
          <Text style={styles.hint}>{isChecking ? 'Connecting…' : ''}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#EEF4FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 30,
    fontWeight: 'bold',
    color: '#2563EB',
  },
  hint: {
    color: '#64748B',
    fontSize: 14,
    marginTop: 10,
  },
  detail: { color: '#64748B', fontSize: 13, marginTop: 6, textAlign: 'center' },
  serverActions: { alignItems: 'center', marginTop: 18 },
  waitButton: { color: 'white', backgroundColor: '#2563EB', overflow: 'hidden', borderRadius: 9, paddingVertical: 11, paddingHorizontal: 20, marginTop: 16, fontWeight: '700' },
  loginButton: { color: '#2563EB', paddingVertical: 12, paddingHorizontal: 20, marginTop: 4, fontWeight: '700' },
});
