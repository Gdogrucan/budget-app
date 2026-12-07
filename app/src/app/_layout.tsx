import '../i18n';
import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StoreProvider } from '../store';
import { MoneyIcon, DocIcon, ChartIcon, GearIcon, CardIcon } from '../TabIcons';

export default function RootLayout() {
  const { t } = useTranslation();
  return (
    <StoreProvider>
      <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: '#0B1F4B' }}>
        <Tabs.Screen name="index" options={{ title: t('tabs.home'), tabBarIcon: ({ color }) => <MoneyIcon color={color} /> }} />
        <Tabs.Screen name="cards" options={{ title: t('tabs.cards'), tabBarIcon: ({ color }) => <CardIcon color={color} /> }} />
        <Tabs.Screen name="documents" options={{ title: t('tabs.documents'), tabBarIcon: ({ color }) => <DocIcon color={color} /> }} />
        <Tabs.Screen name="invest" options={{ title: t('tabs.invest'), tabBarIcon: ({ color }) => <ChartIcon color={color} /> }} />
        <Tabs.Screen name="settings" options={{ title: t('tabs.settings'), tabBarIcon: ({ color }) => <GearIcon color={color} /> }} />
      </Tabs>
    </StoreProvider>
  );
}
