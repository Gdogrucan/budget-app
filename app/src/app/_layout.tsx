import '../i18n';
import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StoreProvider } from '../store';

export default function RootLayout() {
  const { t } = useTranslation();
  return (
    <StoreProvider>
      <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: '#0B1F4B' }}>
        <Tabs.Screen name="index" options={{ title: t('tabs.home') }} />
        <Tabs.Screen name="invest" options={{ title: t('tabs.invest') }} />
        <Tabs.Screen name="settings" options={{ title: t('tabs.settings') }} />
      </Tabs>
    </StoreProvider>
  );
}
