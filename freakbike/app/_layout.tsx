import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ui } from '../src/render/theme';

export default function RootLayout(): React.ReactElement {
  return (
    // GestureHandlerRootView must wrap everything, or nothing on the canvas
    // responds to touch.
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: ui.canvas }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: ui.canvas },
            headerTintColor: ui.text,
            headerTitleStyle: { fontWeight: '600' },
            contentStyle: { backgroundColor: ui.canvas },
          }}
        >
          <Stack.Screen name="index" options={{ title: 'Freakbike' }} />
          <Stack.Screen name="editor/[id]" options={{ headerShown: false }} />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
