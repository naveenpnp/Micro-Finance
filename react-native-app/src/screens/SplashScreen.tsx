import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BrandEmblem } from '../components/BrandEmblem';
import { COLORS } from '../theme';

interface SplashScreenProps {
  businessName: string;
  onContinue: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ businessName, onContinue }) => {
  return (
    <Pressable style={styles.container} onPress={onContinue}>
      <View style={styles.glowTop} />
      <View style={styles.center}>
        <BrandEmblem size={116} />
        <Text style={styles.title}>{businessName || 'Micro Finance'}</Text>
        <Text style={styles.subtitle}>Collection Manager</Text>
        <Text style={styles.tamil}>தினசரி பேரேடு</Text>
      </View>
      <View style={styles.footer}>
        <Text style={styles.footerText}>Loan  •  Collection  •  Customers</Text>
        <View style={styles.progressTrack}>
          <View style={styles.progressFill} />
        </View>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bgCanvas,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 64,
    paddingHorizontal: 24,
  },
  glowTop: {
    position: 'absolute',
    top: '22%',
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(212, 168, 58, 0.08)',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    marginTop: 22,
    fontSize: 32,
    fontWeight: '800',
    color: COLORS.goldLight,
    letterSpacing: 0.4,
  },
  subtitle: {
    marginTop: 6,
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.cream,
    letterSpacing: 0.5,
  },
  tamil: {
    marginTop: 10,
    fontSize: 14,
    color: COLORS.gold,
    fontWeight: '600',
  },
  footer: {
    alignItems: 'center',
    width: '100%',
  },
  footerText: {
    fontSize: 13,
    color: COLORS.muted,
    letterSpacing: 0.8,
  },
  progressTrack: {
    marginTop: 18,
    width: 110,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(212, 168, 58, 0.18)',
    overflow: 'hidden',
  },
  progressFill: {
    width: '68%',
    height: '100%',
    backgroundColor: COLORS.gold,
    borderRadius: 2,
  },
});
