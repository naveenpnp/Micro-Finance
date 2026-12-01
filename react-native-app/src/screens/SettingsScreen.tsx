import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { COLORS } from '../theme';
import type { LedgerDatabaseState } from '../types/ledger';

interface SettingsScreenProps {
  state: LedgerDatabaseState;
  onUpdateBusiness: (businessName: string, ownerMobile: string) => void;
  onOpenRoutes: () => void;
  onTogglePinLock: (enabled: boolean) => void;
  onSetupPin: () => void;
  onLockNow: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  state,
  onUpdateBusiness,
  onOpenRoutes,
  onTogglePinLock,
  onSetupPin,
  onLockNow,
}) => {
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [bizName, setBizName] = useState(state.settings.businessName);
  const [mobile, setMobile] = useState(state.settings.ownerMobile);

  const handleExportJSONBackup = async () => {
    try {
      const payload = JSON.stringify(state, null, 2);
      const stamp = new Date().toISOString().slice(0, 10);
      const uri = `${FileSystem.cacheDirectory}micro_finance_backup_${stamp}.json`;
      await FileSystem.writeAsStringAsync(uri, payload, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/json',
          dialogTitle: 'Save Micro Finance Backup JSON',
        });
      } else {
        Alert.alert('Backup Saved', `Saved JSON backup to ${uri}`);
      }
    } catch (err) {
      Alert.alert('Backup Failed', String(err));
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Settings</Text>
      <Text style={styles.subtitle}>அமைப்புகள் — Security, Backup & Business</Text>

      <View style={styles.menuList}>
        {/* Profile & Business */}
        <Pressable
          style={styles.menuRow}
          onPress={() => {
            setBizName(state.settings.businessName);
            setMobile(state.settings.ownerMobile);
            setProfileModalOpen(true);
          }}
        >
          <View style={styles.iconBox}>
            <Ionicons name="person-circle-outline" size={22} color={COLORS.goldLight} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>Profile & Business</Text>
            <Text style={styles.rowSub}>
              {state.settings.businessName} {state.settings.ownerMobile ? `• ${state.settings.ownerMobile}` : ''}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.subtle} />
        </Pressable>

        {/* Manage Areas / Routes */}
        <Pressable style={styles.menuRow} onPress={onOpenRoutes}>
          <View style={styles.iconBox}>
            <Ionicons name="location-outline" size={22} color={COLORS.goldLight} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>Manage Areas / Routes</Text>
            <Text style={styles.rowSub}>{state.routes.length} routes configured</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.subtle} />
        </Pressable>

        {/* Backup & Restore (JSON Export) */}
        <Pressable style={styles.menuRow} onPress={handleExportJSONBackup}>
          <View style={styles.iconBox}>
            <Ionicons name="cloud-download-outline" size={22} color={COLORS.goldLight} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>Export Offline JSON Backup</Text>
            <Text style={styles.rowSub}>
              Share full ledger backup to Drive, WhatsApp, or Phone Storage
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.subtle} />
        </Pressable>

        {/* App Lock (PIN) Switch matching Screen 16 */}
        <View style={styles.menuRow}>
          <View style={styles.iconBox}>
            <Ionicons name="lock-closed-outline" size={22} color={COLORS.goldLight} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>App Lock (4-Digit PIN)</Text>
            <Text style={styles.rowSub}>
              {state.settings.pinEnabled ? 'Enabled (Salted SHA-256)' : 'Disabled'}
            </Text>
          </View>
          <Switch
            value={state.settings.pinEnabled}
            onValueChange={(val) => {
              if (val && !state.settings.pinHash) {
                onSetupPin();
              } else {
                onTogglePinLock(val);
              }
            }}
            trackColor={{ false: '#333', true: COLORS.gold }}
            thumbColor="#FFFFFF"
          />
        </View>

        {state.settings.pinEnabled && (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable style={styles.secondaryBtn} onPress={onSetupPin}>
              <Text style={styles.secondaryBtnText}>Change PIN</Text>
            </Pressable>
            <Pressable style={styles.secondaryBtn} onPress={onLockNow}>
              <Text style={styles.secondaryBtnText}>Lock App Now</Text>
            </Pressable>
          </View>
        )}

        {/* About App */}
        <View style={styles.aboutCard}>
          <Text style={styles.aboutTitle}>Micro Finance — தினசரி பேரேடு</Text>
          <Text style={styles.aboutSub}>
            React Native Android Edition (100% Offline). Integer-only rupee math, append-only
            payment history with void & audit trail, and Tamil notebook customer ledgers.
          </Text>
        </View>
      </View>

      {/* Profile Modal */}
      <Modal
        visible={profileModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setProfileModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Business Profile</Text>
            <TextInput
              style={styles.input}
              placeholder="Business Name"
              placeholderTextColor={COLORS.subtle}
              value={bizName}
              onChangeText={setBizName}
            />
            <TextInput
              style={styles.input}
              placeholder="Owner Mobile Number"
              placeholderTextColor={COLORS.subtle}
              keyboardType="phone-pad"
              value={mobile}
              onChangeText={setMobile}
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.bgElevated }]}
                onPress={() => setProfileModalOpen(false)}
              >
                <Text style={{ color: COLORS.cream, fontWeight: '700' }}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.gold }]}
                onPress={() => {
                  onUpdateBusiness(bizName.trim() || 'Micro Finance', mobile.trim());
                  setProfileModalOpen(false);
                }}
              >
                <Text style={{ color: '#11100C', fontWeight: '800' }}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.bgCanvas,
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.goldLight,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.muted,
    marginBottom: 16,
  },
  menuList: {
    gap: 12,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 14,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    color: COLORS.cream,
    fontSize: 15,
    fontWeight: '800',
  },
  rowSub: {
    marginTop: 2,
    color: COLORS.subtle,
    fontSize: 12,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: COLORS.bgSurface,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: COLORS.goldLight,
    fontSize: 13,
    fontWeight: '800',
  },
  aboutCard: {
    marginTop: 6,
    backgroundColor: COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    padding: 16,
  },
  aboutTitle: {
    color: COLORS.goldLight,
    fontSize: 15,
    fontWeight: '800',
  },
  aboutSub: {
    marginTop: 6,
    color: COLORS.subtle,
    fontSize: 12,
    lineHeight: 18,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 18,
    gap: 10,
  },
  modalTitle: {
    color: COLORS.goldLight,
    fontSize: 18,
    fontWeight: '800',
  },
  input: {
    backgroundColor: COLORS.bgInput,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 46,
    color: COLORS.cream,
    fontSize: 14,
  },
  modalBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
