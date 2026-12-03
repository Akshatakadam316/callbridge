import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import {
  CommonActions,
  RouteProp,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import LinearGradient from 'react-native-linear-gradient';
import AntDesign from 'react-native-vector-icons/AntDesign';
import DeviceInfo from 'react-native-device-info';
import { RootStackParamList } from '../App';

type DashboardRouteProp = RouteProp<RootStackParamList, 'Dashboard'>;
type DashboardNavProp = NativeStackNavigationProp<
  RootStackParamList,
  'Dashboard'
>;


export default function Dashboard() {
  const navigation = useNavigation<DashboardNavProp>();
  const route = useRoute<DashboardRouteProp>();

  const [deviceId, setDeviceId] = useState<string>(
    route.params?.device_id || '',
  );
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);

  useEffect(() => {
    const hydrateDeviceId = async () => {
      if (route.params?.device_id) {
        setDeviceId(route.params.device_id);
      } else {
        const fallbackId = await DeviceInfo.getUniqueId();
        setDeviceId(fallbackId);
      }
    };

    hydrateDeviceId();
  }, [route.params?.device_id]);

  // Reset navigation stack and redirect to the Login screen
  const navigateToLogin = (activeDeviceId: string) => {
    navigation.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: 'Login', params: { device_id: activeDeviceId } }],
      }),
    );
  };

  // Call the logout API and navigate to Login on success
  const handleLogout = async () => {
    if (isLoggingOut) return;

    setIsLoggingOut(true);
    const currentDeviceId = deviceId || (await DeviceInfo.getUniqueId());

    try {
      const response = await fetch(`http://192.168.1.204:3000/api/logout`, {
        method: 'POST', 
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          device_id: currentDeviceId,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok) {
        
        navigateToLogin(currentDeviceId);
      } else {
        Alert.alert(
          'Logout Failed',
          data?.message || 'Unable to log out right now. Please try again.',
        );
      }
    } catch (error) {
      Alert.alert(
        'Network Error',
        'Could not reach the server. Please check your connection.',
      );
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <LinearGradient
      colors={['#0f172a', '#082f49', '#0f172a']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.gradient}
    >
      {/* Top Bar with Logout Button */}
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={handleLogout}
          disabled={isLoggingOut}
          style={[styles.logoutBtn, isLoggingOut && styles.logoutBtnDisabled]}
          activeOpacity={0.8}
          accessibilityLabel="Logout"
        >
          {isLoggingOut ? (
            <ActivityIndicator size="small" color="#ef4444" />
          ) : (
            <AntDesign name="logout" size={16} color="#ef4444" />
          )}
          <Text style={styles.logoutText}>
            {isLoggingOut ? 'Logging out...' : 'Logout'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Center Welcome Message */}
      <View style={styles.centerContainer}>
        <Text style={styles.welcomeText}>Welcome to CallBridge</Text>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradient: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    paddingTop: 24,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fef2f2',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  logoutBtnDisabled: {
    opacity: 0.65,
  },
  logoutText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#dc2626',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  welcomeText: {
    fontSize: 24,
    fontWeight: '800',
    color: '#ffffff',
    textAlign: 'center',
  },
});