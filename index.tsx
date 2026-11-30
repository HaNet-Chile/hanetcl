// HaNet's entry: expo-router's own (`expo-router/entry`).
// `@expo/metro-runtime` must stay the first import (Fast Refresh on the web).
import '@expo/metro-runtime';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance, Platform } from 'react-native';
import { App } from 'expo-router/build/qualified-entry';
import { renderRootComponent } from 'expo-router/build/renderRootComponent';

// HaNet only has the dark theme now (the light one was removed on
// 2026-11-30): forget the old Configuraciones → Apariencia choice.
void AsyncStorage.removeItem('hanet.colorScheme').catch(() => {});

// …and tell the system so too. Liquid Glass, alerts, pickers and the keyboard
// follow the phone's mode, not HaNet's colors: with the phone in light mode the
// glass turned milky white over the dark screens (muxp, 2026-11-30). A glass
// inside a GlassContainer (the Calendar's days) ignores its own colorScheme,
// so only the whole app being dark fixes it. app.json says the same for
// native builds; this covers Expo Go.
if (Platform.OS !== 'web') Appearance.setColorScheme('dark');

renderRootComponent(App);
