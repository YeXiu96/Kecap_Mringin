import { Stack } from 'expo-router';

export default function RootLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: {
          backgroundColor: '#ffffff',
        },
        headerTintColor: '#111827',
        headerBackTitle: 'Kembali',
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          title: 'Device Access',
          headerTitleAlign: 'center',
        }}
      />
      <Stack.Screen
        name="location"
        options={{
          title: 'Location',
          headerBackTitle: 'Kembali',
        }}
      />
      <Stack.Screen
        name="document"
        options={{
          title: 'Documents',
          headerBackTitle: 'Kembali',
        }}
      />
      <Stack.Screen
        name="camera"
        options={{
          title: 'Camera',
          headerBackTitle: 'Kembali',
        }}
      />
    </Stack>
  );
}
