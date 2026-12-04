
import React, { useState } from 'react';
import {
  Text,
  View,
  Alert,
  BackHandler,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
} from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import SplashScreen from './screens/SplashScreen';
import LoginScreen from './screens/Login';
import Dashboard from './screens/Dashboard';

export type RootStackParamList = {
  SplashScreen: undefined;
  Login: { device_id?: string } | undefined;
  Dashboard: { user_id: string; device_id?: string };
  Logs: { user_id: string };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

function DashboardScreen({ route, navigation }: any) {
  const userId = route.params?.user_id;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Welcome to CallBridge</Text>

      <Text style={styles.subtitle}>Dashboard</Text>

      <Text style={styles.info}>User ID: {userId || 'Not available'}</Text>

      <TouchableOpacity
        style={styles.button}
        onPress={() => navigation.navigate('Logs', { user_id: userId })}
      >
        <Text style={styles.buttonText}>Packet Logs</Text>
      </TouchableOpacity>
    </View>
  );
}

function PacketLogScreen({ route }: any) {
  const userId = route.params?.user_id;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Packet Logs</Text>

      <Text style={styles.info}>User ID: {userId || 'Not available'}</Text>

      <Text style={styles.subtitle}>No packet logs available.</Text>
    </View>
  );
}

export default function App() {
  const [authenticatedUserId, setAuthenticatedUserId] =
    useState<string | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(null);

  return (
    <>
   <StatusBar
  barStyle="light-content"
  hidden={false}
/>

      <NavigationContainer>
        <Stack.Navigator
          initialRouteName="SplashScreen"
          screenOptions={{
            headerStyle: {
              backgroundColor: '#102F43',
            },
            headerTitleStyle: {
              color: 'white',
              fontWeight: 'bold',
            },
            headerTintColor: 'white',
          }}
        >
          <Stack.Screen
            name="SplashScreen"
            component={SplashScreen}
            options={{
              headerShown: false,
            }}
          />

          <Stack.Screen
            name="Login"
            options={{
              title: 'Login',
              headerBackVisible: false,
            }}
          >
            {(props) => {
              const routeDeviceId =
                (props.route.params as { device_id?: string } | undefined)
                  ?.device_id ?? deviceId;

              return (
                <LoginScreen
                  {...props}
                  {...({
                    deviceId: routeDeviceId,
                    onLoginSuccess: (userId: string) => {
                      setAuthenticatedUserId(userId);
                      setDeviceId(routeDeviceId ?? null);
                      props.navigation.replace('Dashboard', {
                        user_id: userId,
                        device_id: routeDeviceId,
                      });
                    },
                  } as any)}
                />
              );
            }}
          </Stack.Screen>

          <Stack.Screen
            name="Dashboard"
            component={Dashboard}
            options={{
              headerShown: false,
            }}
          />

          <Stack.Screen
            name="Logs"
            component={PacketLogScreen}
            options={{
              title: 'Packet Logs',
            }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F7FA',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  title: {
    fontSize: 25,
    fontWeight: 'bold',
    color: '#004868',
    marginBottom: 15,
  },
  subtitle: {
    fontSize: 18,
    color: '#444',
    marginBottom: 15,
  },
  info: {
    fontSize: 15,
    color: '#555',
    marginBottom: 20,
  },
  button: {
    backgroundColor: '#004868',
    paddingVertical: 14,
    paddingHorizontal: 30,
    borderRadius: 8,
  },
  buttonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  closeButton: {
    color: 'white',
    fontSize: 18,
    marginRight: 15,
    fontWeight: 'bold',
  },
});
