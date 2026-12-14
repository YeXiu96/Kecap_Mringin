import * as Notifications from 'expo-notifications';
import {
  DarkTheme,
  DefaultTheme,
  Href,
  Stack,
  ThemeProvider,
  router,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef } from 'react';
import { Platform, useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

// Ensure the foreground notification handler is registered at app startup.
import '@/lib/notificationService';

SplashScreen.preventAutoHideAsync();

const ALLOWED_SCREENS = new Set(['/', '/local', '/push']);

/**
 * CODELAB 3: Tactical Dispatcher (In-App Payload Routing)
 * Reads notification payload data and routes the user to the target screen,
 * falling back to the home screen ('/') if no valid destination is specified.
 */
export function routeToMissionScreen(
  response: Notifications.NotificationResponse | null
): void {
  if (!response) return;

  const data = response.notification.request.content.data as
    | Record<string, unknown>
    | undefined;
  const targetScreen = typeof data?.screen === 'string' ? data.screen.trim() : '';

  if (targetScreen && ALLOWED_SCREENS.has(targetScreen)) {
    if (targetScreen === '/') {
      router.replace('/');
    } else {
      router.push(targetScreen as Href);
    }
    return;
  }

  // Fallback to home screen if destination is not specified or unrecognized.
  router.replace('/');
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const notificationListener = useRef<Notifications.EventSubscription | null>(null);
  const responseListener = useRef<Notifications.EventSubscription | null>(null);
  const lastHandledResponseId = useRef<string | null>(null);

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});

    // expo-notifications listeners and cold-start API are native-only (iOS/Android).
    if (Platform.OS === 'web') {
      return;
    }

    // 1. Cold-Start Handling: app launched from killed state by tapping a notification.
    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse) {
      const responseId = lastResponse.notification.request.identifier;
      if (lastHandledResponseId.current !== responseId) {
        lastHandledResponseId.current = responseId;
        const data = lastResponse.notification.request.content.data;
        console.log('App launched from killed state by notification:', data);
        routeToMissionScreen(lastResponse);
      }
    }

    // 2. Foreground Arrival Listener: triggered when notification arrives while app is open.
    notificationListener.current = Notifications.addNotificationReceivedListener(
      (notification) => {
        console.log('Foreground notification received:', notification.request.content);
      }
    );

    // 3. Notification Tap / Interaction Listener (Foreground & Background).
    responseListener.current = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const responseId = response.notification.request.identifier;
        lastHandledResponseId.current = responseId;
        const data = response.notification.request.content.data;
        console.log('Notification tapped with payload:', data);
        routeToMissionScreen(response);
      }
    );

    // 4. Cleanup subscriptions to prevent memory leaks.
    return () => {
      notificationListener.current?.remove();
      responseListener.current?.remove();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <Stack
          screenOptions={{
            headerShown: true,
            headerTransparent: false,
            headerBackButtonDisplayMode: 'minimal',
            headerStyle: {
              backgroundColor: colorScheme === 'dark' ? '#0F172A' : '#FFFFFF',
            },
            headerTintColor: colorScheme === 'dark' ? '#F8FAFC' : '#0F172A',
            headerTitleStyle: {
              fontWeight: '700',
            },
          }}>
          <Stack.Screen
            name="index"
            options={{ title: 'Modul 6: Push Notification' }}
          />
          <Stack.Screen
            name="local"
            options={{ title: 'Local & Scheduled (Codelab 1 & 2)' }}
          />
          <Stack.Screen
            name="push"
            options={{ title: 'Remote Push & Token' }}
          />
        </Stack>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
