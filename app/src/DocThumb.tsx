import { View, Text, Image, StyleSheet } from 'react-native';
import { isPdfDoc } from './receipts';

// Belge önizlemesi: fotoğrafsa küçük resim, PDF ise kırmızı "PDF" kutusu
export function DocThumb({ uri, w = 90, h = 120 }: { uri: string; w?: number; h?: number }) {
  if (isPdfDoc(uri)) {
    return (
      <View style={[s.pdf, { width: w, height: h }]}>
        <Text style={[s.pdfText, { fontSize: Math.max(11, w / 5) }]}>PDF</Text>
      </View>
    );
  }
  return <Image source={{ uri }} style={{ width: w, height: h, borderRadius: 8, backgroundColor: '#e8ecf6' }} />;
}

const s = StyleSheet.create({
  pdf: { borderRadius: 8, backgroundColor: '#fdecea', borderWidth: 1, borderColor: '#f3b5ad', alignItems: 'center', justifyContent: 'center' },
  pdfText: { color: '#c0392b', fontWeight: '800' },
});
