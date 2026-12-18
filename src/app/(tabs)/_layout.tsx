import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/use-app-theme';

export default function TabLayout() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const icon = (name: React.ComponentProps<typeof Ionicons>['name'], focused: boolean, color: ColorValue) => (
    <View style={{ width: 46, height: 29, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: focused ? colors.primarySoft : 'transparent' }}>
      <Ionicons name={name} size={20} color={color} />
    </View>
  );
  return (
    <Tabs backBehavior="history" screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.primary,
      tabBarInactiveTintColor: colors.textMuted,
      tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border,
        height: 58 + Math.max(insets.bottom, 8), paddingTop: 7, paddingBottom: Math.max(insets.bottom, 8), elevation: 0 },
      tabBarLabelStyle: { fontSize: 10, fontWeight: '600', marginTop: 2 },
    }}>
      <Tabs.Screen name="index" options={{ title: 'Dashboard',
        tabBarIcon: ({ color, focused }) => icon(focused ? 'grid' : 'grid-outline', focused, color) }} />
      <Tabs.Screen name="transactions" options={{ title: 'Transactions',
        tabBarIcon: ({ color, focused }) => icon(focused ? 'receipt' : 'receipt-outline', focused, color) }} />
      <Tabs.Screen name="reports" options={{ title: 'Reports',
        tabBarIcon: ({ color, focused }) => icon(focused ? 'bar-chart' : 'bar-chart-outline', focused, color) }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings',
        tabBarIcon: ({ color, focused }) => icon(focused ? 'settings' : 'settings-outline', focused, color) }} />
    </Tabs>
  );
}
