// HaNet's entry: expo-router's own (`expo-router/entry`).
// `@expo/metro-runtime` must stay the first import (Fast Refresh on the web).
import '@expo/metro-runtime';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { App } from 'expo-router/build/qualified-entry';
import { renderRootComponent } from 'expo-router/build/renderRootComponent';

// HaNet only has the dark theme now (the light one was removed on
// 2026-11-30): forget the old Configuraciones → Apariencia choice.
void AsyncStorage.removeItem('hanet.colorScheme').catch(() => {});

renderRootComponent(App);
