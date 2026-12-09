import { View, Text } from 'react-native';
import { bankColor, bankInitials } from './names';

// Banka logosu yerine kendi rozetimiz: bankanın rengine yakın daire, içinde baş harfler
export default function BankBadge({ bank, size = 26 }: { bank: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bankColor(bank), alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.85)' }}>
      <Text style={{ color: 'white', fontWeight: '800', fontSize: size * 0.4 }} numberOfLines={1}>
        {bankInitials(bank)}
      </Text>
    </View>
  );
}
