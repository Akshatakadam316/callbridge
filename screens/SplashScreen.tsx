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

export default function SplashScreen() {
  const navigation = useNavigation<NavigationProp>();

  useEffect(() => {
    checkLogin();
  }, []);

  const checkLogin = async () => {
    let deviceId = '';
    try {
      deviceId = await DeviceInfo.getUniqueId();
      console.log('Device ID =>', deviceId);

      const response = await fetch(
        'http://192.168.1.204:3000/api/app_check_device_login',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            device_id: deviceId,
          }),
        },
      );

      const rawText = (await response.text()).trim();
      console.log('Device check response =>', rawText);

     if (response.ok && rawText === '1') {
        navigation.replace('Dashboard', {
          user_id: '',
          device_id: deviceId,
        });
      } else {
        navigation.replace('Login', { device_id: deviceId });
      }
    } catch (error) {
      console.log(error);
      navigation.replace('Login', { device_id: deviceId });
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>CALL BRIDGE</Text>
      <ActivityIndicator
        size="large"
        color="#2563EB"
        style={{ marginTop: 20 }}
      />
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
});