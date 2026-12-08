import { Platform } from 'react-native';

// Web'de bilgisayar ekranında pencereler sayfa gibi telefon genişliğinde ortada dursun
export const webNarrow = Platform.OS === 'web' ? ({ width: '100%', maxWidth: 520, alignSelf: 'center' } as const) : {};
