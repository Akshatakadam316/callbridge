import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Video from 'react-native-video';
import type { VideoRef } from 'react-native-video';
import MaterialDesignIcons from '@react-native-vector-icons/material-design-icons';
import {
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  StatusBar,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../App';

type Props = NativeStackScreenProps<RootStackParamList, 'Dashboard'>;
type MainTab = 'Audio' | 'Broadcast';
type AudioSection = 'Library' | 'Upload' | 'Record';
type AudioStorageTab = 'Vehicle Units Audio' | 'Master Recorded Clips';
type BroadcastTab = 'Play' | 'Schedule' | 'Commands';
type Target = 'All units' | 'Fleet profile' | 'Specific vehicles';
type Command = { id: number; clip: string; target: string; channel: string; state: string };
type AudioClip = { id: string; title: string };
type AudioClipDetails = AudioClip & { file_name?: string; original_name?: string; description?: string; file_size?: number; duration_seconds?: number; audio_format?: string; is_recording?: boolean; usage_count?: number; created_at?: string };
type FleetGroup = { id: string; name: string; deviceCount: number; deviceIds: string[]; description?: string };
type DeviceAudioFile = { id: string; slot_number: number; file_name: string; custom_name?: string; actual_audio_name?: string; file_size?: number; audio_id?: string; is_recorded?: boolean };
type DeviceUnit = { id: string; plate: string; deviceId: string; ward: string; status: string; checked: boolean; vehicleType?: string; rssi?: number; freeStorage?: number; totalStorage?: number; audioCount: number; uploadCount: number; hasRecorded: boolean; nextSlot?: number; audioFiles: DeviceAudioFile[] };
type FleetStats = { total_devices: number; online_devices: number; playing_devices: number; devices_with_audio: number; total_clips: number };
type SlotInfo = {
  success: boolean;
  slot_number: number;
  slot_filename: string;
  clip_title: string;
  audio_id?: number | null;
  clip_uuid?: string | null;
  duration_seconds?: number | null;
  audio_url: string;
  total_targets: number;
  units_with_clip: number;
  units_missing_clip: number;
};

const API_BASE_URL = 'http://192.168.1.204:3000';
const AUDIO_URL = `${API_BASE_URL}/audio`;
const SLOT_INFO_URL = `${API_BASE_URL}/playback/slot-info`;
const REQUEST_TIMEOUT_MS = 10000;

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

const formatAudioTime = (seconds: number) => {
  const safeSeconds = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(safeSeconds / 60)}:${String(safeSeconds % 60).padStart(2, '0')}`;
};

export default function DashboardScreen({ route, navigation }: Props) {
  const [mainTab, setMainTab] = useState<MainTab>('Audio');
  const [audioSection, setAudioSection] = useState<AudioSection>('Library');
  const [audioStorageTab, setAudioStorageTab] = useState<AudioStorageTab>('Vehicle Units Audio');
  const [audioTitle, setAudioTitle] = useState('');
  const [audioDescription, setAudioDescription] = useState('');
  const [audioProfileName, setAudioProfileName] = useState('');
  const [audioProfile, setAudioProfile] = useState('All vehicles');
  const [profileDescription, setProfileDescription] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [recordModalVisible, setRecordModalVisible] = useState(false);
  const [recordModalTab, setRecordModalTab] = useState<'Record Voice' | 'Upload File'>('Record Voice');
  const [deploySlot, setDeploySlot] = useState('1');
  const [audioActionBusy, setAudioActionBusy] = useState(false);
  const [audioNotice, setAudioNotice] = useState('');
  const [broadcastTab, setBroadcastTab] = useState<BroadcastTab>('Play');
  const [clips, setClips] = useState<AudioClip[]>([]);
  const [clipDetails, setClipDetails] = useState<AudioClipDetails[]>([]);
  const [clipListLoading, setClipListLoading] = useState(true);
  const [selectedClip, setSelectedClip] = useState<AudioClip | null>(null);
  const [clipPickerVisible, setClipPickerVisible] = useState(false);
  const [clipListError, setClipListError] = useState('');
  const [target, setTarget] = useState<Target>('Specific vehicles');
  const [groups, setGroups] = useState<FleetGroup[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<FleetGroup | null>(null);
  const [devices, setDevices] = useState<DeviceUnit[]>([]);
  const [selectedDeviceIds, setSelectedDeviceIds] = useState<string[]>([]);
  const [channel, setChannel] = useState('Play in Cabin');
  const [loop, setLoop] = useState(false);
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleTime, setScheduleTime] = useState('');
  const [repeat, setRepeat] = useState('Once');
  const [commands, setCommands] = useState<Command[]>([]);
  const [nextCommandId, setNextCommandId] = useState(1);
  const [refreshing, setRefreshing] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [slotInfo, setSlotInfo] = useState<SlotInfo | null>(null);
  const [slotInfoError, setSlotInfoError] = useState('');
  const [uploadFile, setUploadFile] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [fleetStats, setFleetStats] = useState<FleetStats | null>(null);
  const playerRef = useRef<VideoRef>(null);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [progressWidth, setProgressWidth] = useState(1);
  const userId = route.params.user_id;

  const fetchSlotInfo = useCallback(async () => {
    setSlotInfoError('');
    try {
      const params = new URLSearchParams({ slot_number: '1' });
      if (target === 'All units') {
        params.append('target_type', 'all');
      } else if (target === 'Fleet profile') {
        params.append('target_type', 'group');
        if (selectedGroup) params.append('group_id', selectedGroup.id);
      } else {
        params.append('target_type', 'devices');
        selectedDeviceIds.forEach(id => params.append('device_ids[]', id));
      }
      if (selectedClip) params.append('audio_id', selectedClip.id);
      const response = await fetchWithTimeout(`${SLOT_INFO_URL}?${params.toString()}`, {
        credentials: 'include',
        headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      }, 5000);
      const contentType = response.headers.get('content-type') ?? '';
      const responseBody = await response.text();
      if (!response.ok) throw new Error(`HTTP ${response.status} from ${response.url}`);
      if (!contentType.includes('application/json')) {
        throw new Error(`Expected JSON but received ${contentType || 'an unknown content type'} from ${response.url}. The server may have returned its login page.`);
      }
      let data: SlotInfo;
      try {
        data = JSON.parse(responseBody);
      } catch {
        throw new Error(`The response from ${response.url} was not valid JSON. The server may have returned its login page.`);
      }
      if (!data.success) throw new Error('The slot-info request was not successful.');
      setSlotInfo(data);
      console.log('Slot info:', data);
    } catch (error) {
      console.error('Failed to fetch slot info:', error);
      setSlotInfoError(error instanceof Error && error.name === 'AbortError' ? 'Slot status is taking too long. You can still use the Audio library.' : error instanceof Error ? error.message : 'Could not load slot information.');
    }
  }, [selectedClip, selectedDeviceIds, selectedGroup, target]);

  const fetchAudioClips = useCallback(async () => {
    setClipListLoading(true);
    setClipListError('');
    try {
      const response = await fetchWithTimeout(AUDIO_URL, {
        credentials: 'include',
        headers: { Accept: 'text/html', 'X-Requested-With': 'XMLHttpRequest' },
      }, 10000);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const html = await response.text();
      if (/name=["']password["']|action=["'][^"']*\/login/i.test(html) && !html.includes('fleetDevices')) {
        throw new Error('Audio session expired. Please sign out and sign in again.');
      }
      const decodePayload = <T,>(name: string): T => {
        const pattern = new RegExp(`const\\s+${name}\\s*=\\s*(\\[[\\s\\S]*?\\]|\\{[\\s\\S]*?\\});`);
        const match = html.match(pattern);
        if (!match) throw new Error(`The Audio page did not include its ${name} live data.`);
        return JSON.parse(match[1]) as T;
      };
      const loadedClipDetails = decodePayload<AudioClipDetails[]>('masterClips');
      const loadedGroupsData = decodePayload<Array<{ id: string | number; group_name: string; description?: string; device_count: number; device_ids?: Array<string | number> }>>('fleetProfiles');
      const loadedDevicesData = decodePayload<Array<Record<string, any>>>('fleetDevices');
      const total_devices = loadedDevicesData.length;
      const online_devices = loadedDevicesData.filter(device => device.device_status === 'online' || device.device_status === 'playing').length;
      const stats: FleetStats = {
        total_devices,
        devices_with_audio: loadedDevicesData.filter(device => Number(device.audio_count || 0) > 0).length,
        online_devices,
        total_clips: loadedClipDetails.length,
        playing_devices: loadedDevicesData.filter(device => device.device_status === 'playing').length,
      };
      const loadedClips = loadedClipDetails.map(clip => ({ id: String(clip.id), title: clip.original_name || clip.file_name || `Clip ${clip.id}` }));
      const loadedGroups = loadedGroupsData.map(group => ({ id: String(group.id), name: group.group_name, description: group.description, deviceCount: Number(group.device_count || 0), deviceIds: (group.device_ids || []).map(String) }));
      const loadedDevices: DeviceUnit[] = loadedDevicesData.map(device => ({
        id: String(device.id), plate: device.plate_number || device.device_id || `Device ${device.id}`,
        deviceId: device.device_id || '', ward: device.ward_name || '', status: device.device_status || 'unknown', checked: false,
        vehicleType: device.vehicle_type || '', rssi: device.rssi == null ? undefined : Number(device.rssi),
        freeStorage: device.free_storage == null ? undefined : Number(device.free_storage), totalStorage: device.total_storage == null ? undefined : Number(device.total_storage),
        audioCount: Number(device.audio_count || 0), uploadCount: Number(device.upload_count || 0), hasRecorded: Boolean(device.has_recorded),
        nextSlot: device.next_slot == null ? undefined : Number(device.next_slot), audioFiles: (device.audio_files || []).map((audio: Record<string, any>) => ({
          id: String(audio.id), slot_number: Number(audio.slot_number), file_name: audio.file_name, custom_name: audio.custom_name,
          actual_audio_name: audio.actual_audio_name, file_size: Number(audio.file_size || 0), audio_id: audio.audio_id == null ? undefined : String(audio.audio_id), is_recorded: Boolean(audio.is_recorded),
        })),
      }));
      setClipDetails(loadedClipDetails);
      setFleetStats(stats);
      setClips(loadedClips);
      setGroups(loadedGroups);
      setDevices(loadedDevices);
      setSelectedDeviceIds(current => current.filter(id => loadedDevices.some(device => device.id === id)));
      setSelectedClip(current => current && loadedClips.some(clip => clip.id === current.id) ? current : null);
      console.log('Live Audio page data loaded:', stats);
    } catch (error) {
      console.error('Failed to load live audio data:', error);
      if (error instanceof Error && error.name === 'AbortError') {
        setClipListError('CallBridge isn’t responding yet. Choose Wait to try again.');
      } else {
        setClipListError(error instanceof Error ? error.message : 'Could not load live audio data.');
      }
    } finally {
      setClipListLoading(false);
    }
  }, []);

  const postAudioForm = async (path: string, body: FormData | URLSearchParams) => {
    const isMultipart = body instanceof FormData;
    const response = await fetchWithTimeout(`${API_BASE_URL}${path}`, {
      method: 'POST', credentials: 'include',
      headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', ...(isMultipart ? {} : { 'Content-Type': 'application/x-www-form-urlencoded' }) },
      body: isMultipart ? body as any : body.toString(),
    });
    const text = await response.text();
    let result: { success?: boolean; message?: string; error?: string };
    try { result = JSON.parse(text); } catch { throw new Error(`Server returned HTTP ${response.status} without a JSON result.`); }
    if (!response.ok || !result.success) throw new Error(result.error || `Request failed (HTTP ${response.status}).`);
    return result;
  };

  const saveAudioProfile = async () => {
    if (!audioProfileName.trim()) { Alert.alert('Profile name required', 'Enter a name for this vehicle profile.'); return; }
    setProfileSaving(true);
    try {
      const form = new URLSearchParams({ profile_name: audioProfileName.trim(), description: profileDescription });
      selectedDeviceIds.forEach(id => form.append('device_ids[]', id));
      const result = await postAudioForm('/audio/profile/create', form);
      setAudioNotice(result.message || 'Profile saved.');
      await fetchAudioClips();
      setAudioProfile(audioProfileName.trim());
      setAudioProfileName(''); setProfileDescription('');
    } catch (error) { Alert.alert('Could not save profile', error instanceof Error ? error.message : 'Request failed.'); }
    finally { setProfileSaving(false); }
  };

  const deploySelectedAudio = async () => {
    if (!selectedClip) { Alert.alert('Choose an audio clip', 'Select a clip from the live library first.'); return; }
    const slot = Number(deploySlot);
    if (!Number.isInteger(slot) || slot < 1 || slot > 24) { Alert.alert('Invalid slot', 'Choose a slot from 1 to 24 for a library clip.'); return; }
    setAudioActionBusy(true);
    try {
      const form = new FormData();
      form.append('clip_id', selectedClip.id);
      form.append('slot_number', String(slot));
      const group = groups.find(item => item.name === audioProfile);
      if (audioProfile !== 'All vehicles' && !group) throw new Error('This profile is not in the live profile list yet. Refresh the Audio tab and try again.');
      form.append('profile_id', audioProfile === 'All vehicles' ? 'all' : group!.id);
      form.append('is_recording', '0');
      const result = await postAudioForm('/audio/deploy', form);
      setAudioNotice(result.message || 'Deployment command sent to the server.');
      await fetchAudioClips();
    } catch (error) { Alert.alert('Deployment failed', error instanceof Error ? error.message : 'Request failed.'); }
    finally { setAudioActionBusy(false); }
  };

  const previewAudioClip = async (clip: AudioClip) => {
    setIsAudioPlaying(false);
    setAudioCurrentTime(0);
    setSelectedClip(clip);
    setAudioSection('Library');
    setMainTab('Audio');
    setClipPickerVisible(false);
  };

  const selectAudioFile = () => {
    Alert.alert('Audio file selection', 'This app needs a native document picker to choose an audio file. The server upload endpoint is ready, but no document picker is installed yet.');
  };

  const logout = () => {
    if (isLoggingOut) return;
    Alert.alert('Log out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out',
        style: 'destructive',
        onPress: handleLogout,
      },
    ]);
  };

  useEffect(() => {
    fetchSlotInfo();
  }, [fetchSlotInfo]);

  useEffect(() => {
    fetchAudioClips();
  }, [fetchAudioClips]);

  const targetLabel = useMemo(() => {
    if (target === 'Fleet profile') return selectedGroup?.name ?? '';
    if (target === 'Specific vehicles') return selectedDeviceIds.length ? `${selectedDeviceIds.length} vehicle(s)` : '';
    return 'All registered units';
  }, [selectedDeviceIds.length, selectedGroup, target]);

  const selectClip = () => setClipPickerVisible(true);

  const createCommand = (scheduled: boolean) => {
    if (!selectedClip) {
      Alert.alert('Choose an audio clip', 'Select a clip before continuing.');
      return;
    }
    if (!targetLabel) {
      Alert.alert('Choose target units', target === 'Specific vehicles' ? 'Select one or more vehicles.' : 'Select a fleet profile.');
      return;
    }
    if (scheduled && (!scheduleDate.trim() || !scheduleTime.trim())) {
      Alert.alert('Schedule details needed', 'Enter a date and time.');
      return;
    }
    const newCommand = {
      id: nextCommandId,
      clip: selectedClip.title,
      target: targetLabel,
      channel: scheduled ? `${channel} · ${scheduleDate} ${scheduleTime} · ${repeat}` : loop ? `${channel} · Loop` : channel,
      state: 'Demo only',
    };
    setNextCommandId(nextCommandId + 1);
    setCommands([newCommand, ...commands]);
    setBroadcastTab('Commands');
  };

  const updateCommand = (id: number, state: string) => {
    setCommands(commands.map(command => command.id === id ? { ...command, state } : command));
  };

  const handleLogout = async () => {
    if (isLoggingOut) return;

    setIsLoggingOut(true);
    try {
      const response = await fetchWithTimeout(`${API_BASE_URL}/api/logout`, {
        method: 'POST', 
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          device_id: route.params.device_id || '',
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok) {
        navigation.replace('Login', { device_id: route.params.device_id });
      } else {
        Alert.alert(
          'Logout Failed',
          data?.message || 'Unable to log out right now. Please try again.',
        );
      }
    } catch (error) {
      Alert.alert(
        'Network Error',
        'Could not reach the server. Please check your connection.',
      );
    } finally {
      setIsLoggingOut(false);
    }
  };


  const renderPicker = (label: string, value: string, options: string[], onSelect: (choice: string) => void) => (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.choiceWrap}>
        {options.map(option => (
          <TouchableOpacity key={option} style={[styles.choice, value === option && styles.choiceSelected]} onPress={() => onSelect(option)}>
            <Text style={[styles.choiceText, value === option && styles.choiceTextSelected]}>{option}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  const renderTargetSelection = () => (
    <>
      {target === 'Fleet profile' && (
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>CHOOSE VEHICLE PROFILE</Text>
          {groups.length === 0 ? <Text style={styles.emptyState}>{clipListError || 'No vehicle profiles available.'}</Text> : groups.map(group => (
            <TouchableOpacity key={group.id} style={[styles.groupOption, selectedGroup?.id === group.id && styles.groupOptionSelected]} onPress={() => setSelectedGroup(group)}>
              <Text style={styles.groupOptionText}>{group.name}</Text>
              <Text style={styles.groupCount}>{group.deviceCount} devices</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {target === 'Specific vehicles' && (
        <View style={styles.field}>
          <View style={styles.targetListHeader}>
            <View style={styles.targetListTitleWrap}>
              <Text style={styles.fieldLabel}>CHOOSE TARGET VEHICLES ({devices.length} REGISTERED)</Text>
              <Text style={styles.selectedBadge}>{selectedDeviceIds.length} selected</Text>
            </View>
            <View style={styles.selectAllRow}>
              <TouchableOpacity onPress={() => setSelectedDeviceIds(devices.map(device => device.id))}><Text style={styles.selectAllText}>Select All</Text></TouchableOpacity>
              <Text style={styles.selectAllDivider}>|</Text>
              <TouchableOpacity onPress={() => setSelectedDeviceIds([])}><Text style={styles.deselectAllText}>Deselect All</Text></TouchableOpacity>
            </View>
          </View>
          {devices.length === 0 ? <Text style={styles.emptyState}>{clipListError || 'Loading registered vehicles…'}</Text> : (
            <ScrollView nestedScrollEnabled style={styles.deviceList}>
              {devices.map(device => {
                const isSelected = selectedDeviceIds.includes(device.id);
                return (
                  <TouchableOpacity key={device.id} style={[styles.deviceCard, isSelected && styles.deviceCardSelected]} onPress={() => setSelectedDeviceIds(current => isSelected ? current.filter(id => id !== device.id) : [...current, device.id])}>
                    <View style={[styles.checkbox, isSelected && styles.checkboxChecked]}>{isSelected ? <Text style={styles.checkmark}>✓</Text> : null}</View>
                    <View style={styles.deviceCardBody}>
                      <View style={styles.deviceCardHeading}>
                        <Text style={styles.devicePlate} numberOfLines={1}>{device.plate}</Text>
                        <Text style={[styles.deviceStatus, device.status === 'online' ? styles.deviceStatusOnline : device.status === 'playing' ? styles.deviceStatusPlaying : styles.deviceStatusOffline]}>{device.status}</Text>
                      </View>
                      <Text style={styles.deviceMeta} numberOfLines={1}>{device.ward ? `${device.ward} · ` : ''}{device.deviceId}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
        </View>
      )}
    </>
  );

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <View style={styles.brandMark}><MaterialDesignIcons name="bullhorn" size={21} color="#FFFFFF" /></View>
        <View style={styles.brandText}>
          <Text style={styles.brandName}>CALL<Text style={styles.brandAccent}>BRIDGE</Text></Text>
          <Text style={styles.brandCaption}>MCGM VTMS</Text>
        </View>
        <View style={styles.livePill}><View style={styles.liveDot} /><Text style={styles.liveText}>Live</Text></View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Log out" style={styles.menuButton} onPress={logout}>
          <MaterialDesignIcons name="logout" size={24} color="#B9D6E7" />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); Promise.all([fetchSlotInfo(), fetchAudioClips()]).finally(() => setRefreshing(false)); }} />}
      >
        {mainTab === 'Audio' ? (
          <>
            <View style={styles.hero}>
              <Text style={styles.heroTitle}>Audio Message Library &amp; Fleet Deployment</Text>
              <Text style={styles.heroDescription}>Select a clip, choose a vehicle profile, and deploy it to fleet units.</Text>
              <View style={styles.audioQuickActions}>
                <TouchableOpacity style={styles.recordQuickButton} onPress={() => { setRecordModalTab('Record Voice'); setRecordModalVisible(true); }}><MaterialDesignIcons name="microphone" size={15} color="#FFFFFF" /><Text style={styles.quickButtonText}>Record Voice</Text></TouchableOpacity>
                <TouchableOpacity style={styles.uploadQuickButton} onPress={() => { setRecordModalTab('Upload File'); setRecordModalVisible(true); }}><MaterialDesignIcons name="cloud-upload" size={16} color="#FFFFFF" /><Text style={styles.quickButtonText}>Upload File</Text></TouchableOpacity>
              </View>
            </View>
            <View style={styles.statsRow}>
              <View style={styles.statCard}><MaterialDesignIcons name="bus" size={23} color="#3B86B6" /><View style={styles.statCopy}><Text style={styles.statLabel}>TOTAL FLEET UNITS</Text><Text style={styles.statValue}>{fleetStats?.total_devices ?? '—'}</Text></View></View>
              <View style={styles.statCard}><MaterialDesignIcons name="harddisk" size={23} color="#5144C8" /><View style={styles.statCopy}><Text style={styles.statLabel}>UNITS WITH AUDIO</Text><Text style={styles.statValue}>{fleetStats?.devices_with_audio ?? '—'}</Text></View></View>
              <View style={styles.statCard}><MaterialDesignIcons name="signal" size={23} color="#4C9D7B" /><View style={styles.statCopy}><Text style={styles.statLabel}>ONLINE UNITS</Text><Text style={styles.statValue}>{fleetStats?.online_devices ?? '—'}</Text></View></View>
              <View style={styles.statCard}><MaterialDesignIcons name="file-music" size={23} color="#923CD0" /><View style={styles.statCopy}><Text style={styles.statLabel}>MASTER CLIPS</Text><Text style={styles.statValue}>{fleetStats?.total_clips ?? '—'}</Text></View></View>
            </View>
            <View style={styles.panel}>
              <View style={styles.audioStudioHeading}><View style={styles.studioIcon}><MaterialDesignIcons name="access-point" size={21} color="#FFFFFF" /></View><Text style={styles.audioStudioTitle}>Audio Deployment Studio</Text><Text style={styles.syncBadge}>REAL-TIME SYNC</Text></View>
              {clipListError ? <View style={styles.serverWaitCard}><Text style={styles.serverWaitText}>{clipListError}</Text><View style={styles.serverWaitActions}><TouchableOpacity style={styles.waitButton} onPress={fetchAudioClips} disabled={clipListLoading}><Text style={styles.waitButtonText}>{clipListLoading ? 'Waiting…' : 'Wait'}</Text></TouchableOpacity><TouchableOpacity style={styles.unsupportedButton} onPress={() => Alert.alert('CallBridge isn’t supported yet', 'The CallBridge server did not respond. Check the server connection, then choose Wait to try again.')}><Text style={styles.unsupportedButtonText}>CallBridge isn’t supported yet</Text></TouchableOpacity></View></View> : null}
              <Text style={styles.panelDescription}>Select an audio clip, choose a vehicle profile, and deploy it.</Text>
              <TouchableOpacity style={styles.createProfileButton} onPress={() => setProfileModalVisible(true)}><MaterialDesignIcons name="folder-plus" size={15} color="#4C43B2" /><Text style={styles.createProfileText}>Create Profile</Text></TouchableOpacity>
              <View style={styles.stepCard}>
                <View style={styles.stepHeading}><View style={styles.stepTitleWrap}><View style={styles.stepNumber}><Text style={styles.stepNumberText}>1</Text></View><Text style={styles.stepTitle}>SELECT AUDIO CLIP</Text></View><Text style={styles.selectedBadge}>{selectedClip?.title ?? 'None Selected'}</Text></View>
                <View style={styles.innerTabs}>
                  {(['Library', 'Upload', 'Record'] as AudioSection[]).map(section => <TouchableOpacity key={section} onPress={() => setAudioSection(section)} style={[styles.innerTab, audioSection === section && styles.innerTabActive]}><MaterialDesignIcons name={section === 'Upload' ? 'cloud-upload' : section === 'Record' ? 'microphone' : 'format-list-bulleted'} size={15} color={audioSection === section ? '#5145B8' : '#596674'} /><Text style={[styles.innerTabText, audioSection === section && styles.innerTabTextActive]}>{section}</Text></TouchableOpacity>)}
                </View>
                {audioSection === 'Library' ? (
                  <>
                    <Text style={styles.fieldLabel}>Choose from Master Library:</Text>
                    {clipListLoading ? <Text style={styles.emptyState}>Loading audio clips…</Text> : clips.length === 0 ? <Text style={styles.emptyState}>{clipListError || 'No audio clips are available.'}</Text> : (
                      <>
                        <TouchableOpacity style={styles.selectButton} onPress={() => setClipPickerVisible(true)} accessibilityRole="button">
                          <Text style={[styles.selectText, selectedClip && styles.selectTextChosen]}>{selectedClip?.title ?? '-- Choose an Audio Clip --'}</Text>
                          <MaterialDesignIcons name="chevron-down" size={21} color="#71818D" />
                        </TouchableOpacity>
                        <View style={styles.audioPlayerCard}>
                          <View style={styles.audioPlayerHeading}>
                            <Text style={styles.audioPlayerTitle} numberOfLines={1}>{selectedClip?.title ?? 'No clip selected'}</Text>
                            <Text style={styles.audioPlayerDuration}>{selectedClip ? `${clipDetails.find(item => String(item.id) === selectedClip.id)?.duration_seconds ?? 0}s` : '0s'}</Text>
                          </View>
                          {selectedClip ? (
                            <>
                              <Video
                                ref={playerRef}
                                key={selectedClip.id}
                                source={{ uri: `${API_BASE_URL}/audio/preview/${encodeURIComponent(selectedClip.id)}` }}
                                paused={!isAudioPlaying}
                                volume={isAudioMuted ? 0 : 1}
                                playInBackground={false}
                                playWhenInactive={false}
                                style={styles.hiddenAudioSource}
                                onLoad={event => setAudioDuration(event.duration || 0)}
                                onProgress={event => setAudioCurrentTime(event.currentTime || 0)}
                                onEnd={() => { setIsAudioPlaying(false); setAudioCurrentTime(0); playerRef.current?.seek(0); }}
                                onError={() => { setIsAudioPlaying(false); Alert.alert('Playback unavailable', 'Could not play this clip. Check your server connection and try again.'); }}
                              />
                              <View style={styles.audioControlsRow}>
                                <TouchableOpacity style={styles.playControl} onPress={() => setIsAudioPlaying(!isAudioPlaying)} accessibilityRole="button" accessibilityLabel={isAudioPlaying ? 'Pause audio' : 'Play audio'}>
                                  <MaterialDesignIcons name={isAudioPlaying ? 'pause' : 'play'} size={20} color="#89939A" />
                                </TouchableOpacity>
                                <Text style={styles.audioTimeText}>{formatAudioTime(audioCurrentTime)} / {formatAudioTime(audioDuration)}</Text>
                                <TouchableOpacity style={styles.audioProgressTouch} onLayout={event => setProgressWidth(event.nativeEvent.layout.width)} onPress={event => { const ratio = Math.max(0, Math.min(1, event.nativeEvent.locationX / progressWidth)); const nextTime = ratio * audioDuration; setAudioCurrentTime(nextTime); playerRef.current?.seek(nextTime); }} accessibilityRole="adjustable" accessibilityLabel="Seek audio">
                                  <View style={styles.audioProgressTrack}><View style={[styles.audioProgressFill, { width: `${audioDuration ? Math.min(100, audioCurrentTime / audioDuration * 100) : 0}%` }]} /></View>
                                </TouchableOpacity>
                                <TouchableOpacity style={styles.volumeControl} onPress={() => setIsAudioMuted(!isAudioMuted)} accessibilityRole="button" accessibilityLabel={isAudioMuted ? 'Unmute audio' : 'Mute audio'}><MaterialDesignIcons name={isAudioMuted ? 'volume-mute' : 'volume-high'} size={19} color="#849098" /></TouchableOpacity>
                              </View>
                            </>
                          ) : <View style={styles.audioPlayerEmpty}><Text style={styles.audioPlayerEmptyText}>Choose a clip to play its preview.</Text></View>}
                        </View>
                      </>
                    )}
                    <TouchableOpacity style={styles.secondaryButton} onPress={fetchAudioClips} disabled={clipListLoading}><Text style={styles.secondaryButtonText}>{clipListLoading ? 'Refreshing…' : 'Refresh Library'}</Text></TouchableOpacity>
                  </>
                ) : audioSection === 'Upload' ? (
                  <View style={styles.unavailableCard}><Text style={styles.unavailableTitle}>Upload Audio File</Text><Text style={styles.helperText}>The server upload route is ready; this app still needs a native document picker to select an audio file.</Text><TextInput value={audioTitle} onChangeText={setAudioTitle} placeholder="Audio title" placeholderTextColor="#8293A0" style={styles.input} /><TextInput value={audioDescription} onChangeText={setAudioDescription} placeholder="Description (optional)" placeholderTextColor="#8293A0" style={[styles.input, styles.descriptionInput]} multiline /><TouchableOpacity style={styles.secondaryButton} onPress={selectAudioFile}><Text style={styles.secondaryButtonText}>{uploadFile?.name || 'Choose Audio File'}</Text></TouchableOpacity></View>
                ) : (
                  <View style={styles.unavailableCard}><Text style={styles.unavailableTitle}>Record Voice Announcement</Text><Text style={styles.helperText}>Recording requires a native audio recorder and microphone permission in this app.</Text><View style={styles.recordReady}><Text style={styles.recordReadyText}>● READY TO RECORD</Text><Text style={styles.recordClock}>00:00</Text></View><TouchableOpacity style={styles.recordButton} onPress={() => Alert.alert('Recorder setup required', 'Add native audio recording and microphone permission to record on this device.')}><Text style={styles.quickButtonText}>🎙 Start Recording</Text></TouchableOpacity><TextInput value={audioTitle} onChangeText={setAudioTitle} placeholder="Announcement title" placeholderTextColor="#8293A0" style={styles.input} /></View>
                )}
              </View>
              <View style={styles.stepCard}>
                <View style={styles.stepHeading}><View style={styles.stepTitleWrap}><View style={styles.stepNumber}><Text style={styles.stepNumberText}>2</Text></View><Text style={styles.stepTitle}>SELECT VEHICLE PROFILE</Text></View><Text style={styles.selectedBadge}>{audioProfile === 'All vehicles' ? `${devices.length} units` : `${groups.find(group => group.name === audioProfile)?.deviceCount ?? 0} units`}</Text></View>
                <Text style={styles.fieldLabel}>Choose Vehicle Profile:</Text>
                <View style={styles.choiceWrap}>{['All vehicles', ...groups.map(group => group.name)].map(profile => <TouchableOpacity key={profile} style={[styles.choice, audioProfile === profile && styles.choiceSelected]} onPress={() => setAudioProfile(profile)}><Text style={[styles.choiceText, audioProfile === profile && styles.choiceTextSelected]}>{profile}{profile === 'All vehicles' && devices.length ? ` (${devices.length} units)` : profile !== 'All vehicles' ? ` (${groups.find(group => group.name === profile)?.deviceCount ?? 0})` : ''}</Text></TouchableOpacity>)}</View>
                <Text style={styles.fieldLabel}>SAVED PROFILES</Text>
                {groups.length ? groups.map(group => <TouchableOpacity key={group.id} style={styles.savedProfileRow} onPress={() => setAudioProfile(group.name)}><Text style={styles.groupOptionText}>{group.name}</Text><Text style={styles.groupCount}>{group.deviceCount} units</Text><Text style={styles.helperText}>{group.description || 'Select profile'}</Text></TouchableOpacity>) : <Text style={styles.helperText}>No saved profiles loaded.</Text>}
                <Text style={styles.fieldLabel}>DEPLOYMENT SLOT (1–24)</Text><TextInput value={deploySlot} onChangeText={setDeploySlot} keyboardType="number-pad" style={styles.input} />
                <View style={styles.slotPreview}><Text style={styles.slotPreviewTitle}>{audioProfile === 'All vehicles' ? 'All Fleet Vehicles' : audioProfile}</Text><Text style={styles.slotPreviewMeta}>{audioProfile === 'All vehicles' ? `${devices.length} live units` : `${groups.find(group => group.name === audioProfile)?.deviceCount ?? 0} live profile units`}</Text>{(audioProfile === 'All vehicles' ? devices : devices.filter(device => groups.find(group => group.name === audioProfile)?.deviceIds.includes(device.id))).length > 0 ? <Text style={styles.slotPreviewMeta}>Target vehicles: {(audioProfile === 'All vehicles' ? devices : devices.filter(device => groups.find(group => group.name === audioProfile)?.deviceIds.includes(device.id))).map(device => device.plate).join(' · ')}</Text> : null}</View>
              </View>
              <View style={styles.hardwareNotice}><Text style={styles.hardwareNoticeText}>◈ Hardware safe: Units confirm erasure before downloading new audio.</Text></View>
              {audioNotice ? <Text style={styles.audioNotice}>{audioNotice}</Text> : null}
              <TouchableOpacity style={[styles.deployButton, audioActionBusy && styles.disabledButton]} onPress={deploySelectedAudio} disabled={audioActionBusy}><Text style={styles.deployButtonText}>{audioActionBusy ? 'Deploying…' : '🚀 Deploy Audio'}</Text></TouchableOpacity>
            </View>
            <View style={styles.storageTabs}>{(['Vehicle Units Audio', 'Master Recorded Clips'] as AudioStorageTab[]).map(tab => <TouchableOpacity key={tab} style={[styles.storageTab, audioStorageTab === tab && styles.storageTabActive]} onPress={() => setAudioStorageTab(tab)}><Text style={[styles.storageTabText, audioStorageTab === tab && styles.storageTabTextActive]}>{tab} {tab === 'Vehicle Units Audio' ? `(${devices.length})` : `(${clips.length})`}</Text></TouchableOpacity>)}</View>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>{audioStorageTab === 'Vehicle Units Audio' ? 'Fleet Units Audio Storage Management' : `Master Audio Clips (${clips.length})`}</Text>
              <Text style={styles.panelDescription}>{audioStorageTab === 'Vehicle Units Audio' ? 'Review audio stored on each fleet unit.' : 'Audio clips available in the connected master library.'}</Text>
              {audioStorageTab === 'Vehicle Units Audio' ? devices.length ? devices.map(device => <View key={device.id} style={styles.storageDeviceCard}><View style={styles.storageDeviceRow}><View style={styles.libraryClipBody}><Text style={styles.libraryClipTitle}>{device.plate}</Text><Text style={styles.libraryClipMeta}>{device.deviceId} · {device.vehicleType || 'Vehicle'} · {device.ward || 'No ward'} · {device.status}</Text></View><Text style={styles.selectedBadge}>{device.uploadCount}/24 uploads{device.hasRecorded ? ' + rec' : ''}</Text></View><Text style={styles.libraryClipMeta}>Storage: {device.freeStorage == null || device.totalStorage == null ? 'Unknown' : `${device.freeStorage} free / ${device.totalStorage} total`} · Signal: {device.rssi ?? '—'}</Text>{device.audioFiles.map(audio => <View key={audio.id} style={styles.deviceAudioRow}><Text style={styles.deviceAudioTitle}>Slot {audio.slot_number}: {audio.actual_audio_name || audio.custom_name || audio.file_name}</Text><Text style={styles.deviceAudioMeta}>{audio.file_size ?? 0} bytes{audio.is_recorded ? ' · Recorded' : ''}</Text></View>)}</View>) : <Text style={styles.emptyState}>{clipListError || 'No vehicle unit details loaded.'}</Text> : clipListLoading ? <Text style={styles.emptyState}>Loading clips…</Text> : clipDetails.length ? clipDetails.map(clip => <View key={clip.id} style={styles.storageDeviceRow}><View style={styles.libraryClipBody}><Text style={styles.libraryClipTitle}>{clip.original_name || clip.title}</Text><Text style={styles.libraryClipMeta}>{clip.duration_seconds ?? '—'} sec · {clip.audio_format || 'Audio'} · {((clip.file_size || 0) / (1024 * 1024)).toFixed(2)} MB · Used in {clip.usage_count ?? 0} job(s)</Text><Text style={styles.libraryClipMeta}>{clip.description || 'No description provided.'} · {clip.created_at || ''}</Text></View><TouchableOpacity onPress={() => previewAudioClip(clip)}><Text style={styles.libraryClipAction}>Preview</Text></TouchableOpacity></View>) : <Text style={styles.emptyState}>{clipListError || 'No master clips available.'}</Text>}
            </View>
            <Text style={styles.userId}>Account: {userId}</Text>
          </>
        ) : mainTab === 'Broadcast' ? (
          <>
            <View style={styles.hero}>
              <Text style={styles.heroTitle}>Audio Broadcast & Playback Engine</Text>
              <Text style={styles.heroDescription}>Issue immediate public announcements or schedule future broadcasts across single vehicles or vehicle profiles.</Text>
            </View>
            <View style={styles.innerTabs}>
              {(['Play', 'Schedule', 'Commands'] as BroadcastTab[]).map(tab => (
                <TouchableOpacity key={tab} onPress={() => setBroadcastTab(tab)} style={[styles.innerTab, broadcastTab === tab && styles.innerTabActive]}>
                  <Text style={[styles.innerTabText, broadcastTab === tab && styles.innerTabTextActive]}>{tab}{tab === 'Commands' && commands.length > 0 ? ` (${commands.length})` : ''}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {broadcastTab !== 'Commands' ? (
              <View style={styles.panel}>
                <Text style={styles.panelTitle}>{broadcastTab === 'Play' ? 'Immediate Audio Announcement (Play Now)' : 'Schedule Future Audio Broadcast'}</Text>
                <Text style={styles.Description}>Select target vehicle(s) and click Play on PA or Play in Cabin. The audio clip present in the unit will play.

</Text>
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>Audio Message Clip
</Text>
                  <TouchableOpacity style={styles.selectButton} onPress={selectClip}>
                    <Text style={[styles.selectText, selectedClip && styles.selectTextChosen]}>{selectedClip?.title ?? (clips.length ? 'Select audio clip' : 'Loading audio clips…')}</Text>
                    <MaterialDesignIcons name="chevron-down" size={21} color="#71818D" />
                  </TouchableOpacity>
                  <Text style={styles.helperText}>Auto-matches slot per unit.</Text>
                </View>
                {renderPicker('TARGET MODE', target, ['Specific vehicles', 'Fleet profile', 'All units'], choice => setTarget(choice as Target))}
                <View style={styles.slotPreview}>
                  <Text style={styles.slotPreviewTitle}>{slotInfo?.clip_title ?? (slotInfoError || 'Loading audio slot information…')}</Text>
                  <Text style={styles.slotPreviewMeta}>Slot: {slotInfo?.slot_filename ?? '—'} · Duration: {slotInfo?.duration_seconds != null ? `${slotInfo.duration_seconds}s` : 'N/A'}</Text>
                  <Text style={styles.slotPreviewMeta}>
                    {!slotInfo ? 'Checking unit readiness…' : slotInfo.total_targets === 0 ? '0 target units selected' : `Ready on ${slotInfo.units_with_clip}/${slotInfo.total_targets} target units${slotInfo.units_missing_clip > 0 ? ` (${slotInfo.units_missing_clip} pending)` : ''}`}
                  </Text>
                  {slotInfo ? <Text style={styles.slotPreviewMeta}>Audio: {slotInfo.audio_url}</Text> : null}
                </View>
                {renderTargetSelection()}
                {renderPicker('PLAYBACK CHANNEL', channel, ['Play in Cabin', 'Play on PA'], setChannel)}
                {broadcastTab === 'Play' ? (
                  <TouchableOpacity style={[styles.loopRow, loop && styles.loopRowActive]} onPress={() => setLoop(!loop)}>
                    <View style={[styles.checkbox, loop && styles.checkboxChecked]}>{loop ? <Text style={styles.checkmark}>✓</Text> : null}</View>
                    <View><Text style={styles.loopTitle}>Loop playback</Text><Text style={styles.helperText}>Repeat the audio clip on selected units</Text></View>
                  </TouchableOpacity>
                ) : (
                  <>
                    <View style={styles.dateRow}>
                      <View style={styles.halfField}><Text style={styles.fieldLabel}>DATE</Text><TextInput value={scheduleDate} onChangeText={setScheduleDate} placeholder="YYYY-MM-DD" placeholderTextColor="#8293A0" style={styles.input} /></View>
                      <View style={styles.halfField}><Text style={styles.fieldLabel}>TIME</Text><TextInput value={scheduleTime} onChangeText={setScheduleTime} placeholder="HH:MM" placeholderTextColor="#8293A0" style={styles.input} /></View>
                    </View>
                    {renderPicker('REPEAT', repeat, ['Once', 'Daily', 'Selected weekdays'], setRepeat)}
                    {repeat === 'Selected weekdays' && <Text style={styles.helperText}>Weekday selection will be available when scheduling is connected.</Text>}
                  </>
                )}
                <TouchableOpacity style={styles.primaryButton} onPress={() => createCommand(broadcastTab === 'Schedule')}>
                  <Text style={styles.primaryButtonText}>{broadcastTab === 'Play' ? 'Create Play Command' : 'Save Schedule'}</Text>
                </TouchableOpacity>
                {broadcastTab === 'Play' && (
                  <TouchableOpacity style={styles.stopButton} onPress={() => Alert.alert('Stop command unavailable', 'Connect the command API to send STOP to selected units.')}>
                    <Text style={styles.stopButtonText}>Stop selected units</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              <View style={styles.panel}>
                <Text style={styles.panelTitle}>Active &amp; Pending Broadcast Commands ({commands.length})</Text>
                <Text style={styles.helperText}>Command status is reported by units after server connection.</Text>
                {commands.length === 0 ? <Text style={styles.emptyState}>No commands yet. Create a play command or schedule first.</Text> : commands.map(command => (
                  <View key={command.id} style={styles.commandCard}>
                    <View style={styles.commandHeading}><Text style={styles.commandTitle}>{command.clip}</Text><Text style={styles.demoBadge}>{command.state}</Text></View>
                    <Text style={styles.commandMeta}>{command.target}</Text>
                    <Text style={styles.commandMeta}>{command.channel}</Text>
                    <View style={styles.countRow}><Text style={styles.countText}>Downloaded —</Text><Text style={styles.countText}>Playing —</Text><Text style={styles.countText}>Done —</Text><Text style={styles.countText}>Failed —</Text></View>
                    <View style={styles.commandActions}>
                      <TouchableOpacity onPress={() => Alert.alert('Retry unavailable', 'Connect the command API to retry failed units.')}><Text style={styles.commandAction}>Retry</Text></TouchableOpacity>
                      <TouchableOpacity onPress={() => updateCommand(command.id, 'Cancelled locally')}><Text style={styles.commandAction}>Cancel</Text></TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            )}
            <Text style={styles.userId}>Account: {userId}</Text>
          </>
        ) : (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Devices</Text>
            <Text style={styles.panelDescription}>Registered fleet units</Text>
            <Text style={styles.emptyState}>Connect the unit API to load device details and online status.</Text>
          </View>
        )}
      </ScrollView>

      <Modal transparent animationType="fade" visible={recordModalVisible} onRequestClose={() => setRecordModalVisible(false)}>
        <View style={styles.recordModalBackdrop}>
          <View style={styles.recordModalCard}>
            <View style={styles.recordModalHeader}>
              <View style={styles.recordModalHeading}>
                <MaterialDesignIcons name={recordModalTab === 'Record Voice' ? 'microphone' : 'cloud-upload'} size={20} color={recordModalTab === 'Record Voice' ? '#E91E4D' : '#078BC8'} />
                <Text style={styles.recordModalTitle}>{recordModalTab === 'Record Voice' ? 'Record Voice Announcement' : 'Upload Audio File'}</Text>
              </View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={() => setRecordModalVisible(false)}>
                <MaterialDesignIcons name="close" size={21} color="#8293A0" />
              </TouchableOpacity>
            </View>

            <View style={styles.recordModalBody}>
              <View style={styles.recordModalTabs}>
                {(['Record Voice', 'Upload File'] as const).map(tab => (
                  <TouchableOpacity key={tab} style={[styles.recordModalTab, recordModalTab === tab && styles.recordModalTabActive, recordModalTab === tab && tab === 'Upload File' && styles.recordModalTabUploadActive]} onPress={() => setRecordModalTab(tab)}>
                    <MaterialDesignIcons name={tab === 'Record Voice' ? 'microphone' : 'cloud-upload'} size={16} color={recordModalTab === tab ? tab === 'Record Voice' ? '#E91E4D' : '#078BC8' : '#718198'} />
                    <Text style={[styles.recordModalTabText, recordModalTab === tab && styles.recordModalTabTextActive, recordModalTab === tab && tab === 'Upload File' && styles.recordModalTabUploadTextActive]}>{tab}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {recordModalTab === 'Record Voice' ? (
                <View style={styles.recordModalRecorder}>
                  <View style={styles.recordModalStatusRow}>
                    <Text style={styles.recordModalReady}><Text style={styles.recordModalReadyDot}>● </Text>READY TO RECORD</Text>
                    <Text style={styles.recordModalClock}>00:00</Text>
                  </View>
                  <TouchableOpacity style={styles.recordModalMicButton} accessibilityRole="button" accessibilityLabel="Start recording" onPress={() => Alert.alert('Recorder setup required', 'Voice recording needs a native audio recorder and microphone permission in this app.')}>
                    <MaterialDesignIcons name="microphone" size={25} color="#FFFFFF" />
                  </TouchableOpacity>
                  <Text style={styles.recordModalHint}>Click the microphone to start recording.</Text>
                </View>
              ) : (
                <View style={styles.recordModalUpload}>
                  <Text style={styles.recordModalFieldLabel}>Select Audio File (All Formats Supported) *</Text>
                  <TouchableOpacity style={styles.recordModalChooseFile} onPress={selectAudioFile}>
                    <Text style={styles.recordModalChooseFileText}>{uploadFile?.name || 'Choose file'}</Text>
                  </TouchableOpacity>
                  <Text style={styles.recordModalFieldLabel}>Title *</Text>
                  <TextInput value={audioTitle} onChangeText={setAudioTitle} placeholder="e.g. Swachh Bharat Anthem" placeholderTextColor="#94A3B8" style={styles.recordModalTitleInput} />
                  <Text style={styles.recordModalFieldLabel}>Description (Optional)</Text>
                  <TextInput value={audioDescription} onChangeText={setAudioDescription} placeholder="Brief notes about this announcement..." placeholderTextColor="#94A3B8" style={[styles.recordModalTitleInput, styles.recordModalDescriptionInput]} multiline />
                </View>
              )}

              {recordModalTab === 'Record Voice' ? <TextInput value={audioTitle} onChangeText={setAudioTitle} placeholder="Announcement title (e.g., Morning Segregation Reminder)" placeholderTextColor="#94A3B8" style={styles.recordModalTitleInput} /> : null}
              <View style={styles.recordModalActions}>
                <TouchableOpacity style={styles.recordModalCancel} onPress={() => setRecordModalVisible(false)}><Text style={styles.recordModalCancelText}>Cancel</Text></TouchableOpacity>
                <TouchableOpacity style={[styles.recordModalSave, recordModalTab === 'Upload File' && styles.recordModalUploadAction]} onPress={() => Alert.alert(recordModalTab === 'Record Voice' ? 'Recording not available' : 'File picker setup required', recordModalTab === 'Record Voice' ? 'Add the native recorder and microphone permission before saving a voice clip.' : 'Add a native document picker to select and upload an audio file.')}><Text style={styles.recordModalSaveText}>{recordModalTab === 'Record Voice' ? 'Save Voice Clip' : 'Upload to Library'}</Text></TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      <Modal transparent animationType="fade" visible={profileModalVisible} onRequestClose={() => setProfileModalVisible(false)}>
        <View style={styles.clipModalBackdrop}>
          <View style={styles.clipModalCard}>
            <Text style={styles.clipModalTitle}>Create Vehicle Profile</Text>
            <TextInput value={audioProfileName} onChangeText={setAudioProfileName} placeholder="Profile name" placeholderTextColor="#8293A0" style={styles.input} />
            <TextInput value={profileDescription} onChangeText={setProfileDescription} placeholder="Description (optional)" placeholderTextColor="#8293A0" style={[styles.input, styles.descriptionInput]} multiline />
            <Text style={styles.fieldLabel}>SELECT VEHICLES ({selectedDeviceIds.length} SELECTED)</Text>
            <ScrollView style={styles.profileDeviceList} nestedScrollEnabled>
              {devices.map(device => {
                const checked = selectedDeviceIds.includes(device.id);
                return <TouchableOpacity key={device.id} style={styles.profileDeviceOption} onPress={() => setSelectedDeviceIds(current => checked ? current.filter(id => id !== device.id) : [...current, device.id])}><View style={[styles.checkbox, checked && styles.checkboxChecked]}>{checked ? <Text style={styles.checkmark}>✓</Text> : null}</View><Text style={styles.profileDeviceText}>{device.plate} · {device.deviceId}</Text></TouchableOpacity>;
              })}
            </ScrollView>
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelButton} onPress={() => setProfileModalVisible(false)}><Text style={styles.modalCancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={styles.createProfileButton} onPress={async () => { await saveAudioProfile(); setProfileModalVisible(false); }} disabled={profileSaving}><Text style={styles.createProfileText}>{profileSaving ? 'Saving…' : 'Save Profile'}</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal transparent animationType="fade" visible={clipPickerVisible} onRequestClose={() => setClipPickerVisible(false)}>
        <View style={mainTab === 'Audio' ? styles.clipModalBackdropAudio : styles.clipModalBackdrop}>
          <View style={mainTab === 'Audio' ? styles.clipModalCardAudio : styles.clipModalCard}>
            {mainTab === 'Audio' ? (
              <TouchableOpacity style={styles.clipPickerPrompt} onPress={() => setClipPickerVisible(false)}>
                <Text style={styles.clipPickerPromptText}>{selectedClip?.title ?? '-- Choose an Audio Clip --'}</Text>
                <View style={styles.clipPickerRadio}>{selectedClip ? <View style={styles.clipPickerRadioDot} /> : null}</View>
              </TouchableOpacity>
            ) : <Text style={styles.clipModalTitle}>Choose an audio clip</Text>}
            {clips.length === 0 ? (
              <Text style={styles.emptyState}>{clipListError || (clipListLoading ? 'Loading active audio clips…' : 'No active audio clips were returned by the server.')}</Text>
            ) : (
              <ScrollView style={styles.clipOptionsList}>
                {clips.map(item => (
                  <TouchableOpacity
                    key={item.id}
                    style={mainTab === 'Audio' ? styles.clipOptionAudio : styles.clipOption}
                    onPress={() => {
                      setIsAudioPlaying(false);
                      setAudioCurrentTime(0);
                      setSelectedClip(item);
                      setClipPickerVisible(false);
                    }}
                  >
                    {mainTab === 'Audio' ? null : <View style={styles.clipOptionIcon}><MaterialDesignIcons name="music-note" size={19} color="#087CAB" /></View>}
                    <View style={styles.clipOptionBody}><Text style={mainTab === 'Audio' ? styles.clipOptionTextAudio : styles.clipOptionText}>{item.title}{mainTab === 'Audio' ? ` (${clipDetails.find(info => String(info.id) === item.id)?.duration_seconds ?? '—'}s)` : ''}</Text>{mainTab !== 'Audio' ? <Text style={styles.libraryClipMeta}>{clipDetails.find(info => String(info.id) === item.id)?.duration_seconds ?? '—'} sec · {clipDetails.find(info => String(info.id) === item.id)?.audio_format || 'Audio'}</Text> : null}</View>
                    {mainTab === 'Audio' ? <View style={styles.clipPickerRadio}>{selectedClip?.id === item.id ? <View style={styles.clipPickerRadioDot} /> : null}</View> : <Text style={styles.clipOptionSelect}>{selectedClip?.id === item.id ? 'Selected' : 'Select'}</Text>}
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
            {mainTab === 'Audio' ? null : <TouchableOpacity style={styles.clipModalClose} onPress={() => setClipPickerVisible(false)}><Text style={styles.clipModalCloseText}>Close</Text></TouchableOpacity>}
          </View>
        </View>
      </Modal>

      <View style={styles.tabBar}>
        {(['Audio', 'Broadcast'] as MainTab[]).map(tab => (
          <TouchableOpacity key={tab} accessibilityRole="button" accessibilityState={{ selected: mainTab === tab }} style={styles.tab} onPress={() => setMainTab(tab)}>
            <MaterialDesignIcons
              name={tab === 'Broadcast' ? 'bullhorn' : 'music-note'}
              size={21}
              color={mainTab === tab ? '#078ECC' : '#91A1B0'}
              style={styles.tabIcon}
            />
            <Text style={[styles.tabText, mainTab === tab && styles.activeTabText]}>{tab}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F8FA' },
  header: { height: 72, marginTop:45, backgroundColor: '#102F43', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: '#183D54' },
  brandMark: { width: 34, height: 34, borderRadius: 11, backgroundColor: '#52B2E5', alignItems: 'center', justifyContent: 'center' },
  brandText: { marginLeft: 9 },
  brandName: { color: 'white', fontSize: 17, fontWeight: '900', letterSpacing: 0.5 },
  brandAccent: { color: '#20B8ED' },
  brandCaption: { color: '#84C8E3', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  livePill: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#087C5C', backgroundColor: '#073E38', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 15 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#19D49B', marginRight: 5 },
  liveText: { color: '#25D9A1', fontSize: 11, fontWeight: '700' },
  menuButton: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center', marginLeft: 15 },
  content: { padding: 11, paddingBottom: 22 },
  hero: { backgroundColor: 'transparent', borderRadius: 0, padding: 0, marginTop: 13, marginBottom: 18, elevation: 0 },
  heroTitle: { color: '#202B39', fontSize: 22, lineHeight: 29, fontWeight: '900', marginBottom: 5 },
  heroDescription: { color: '#75818F', fontSize: 13, lineHeight: 19 },
  connectionNotice: { color: '#FFDE9A', fontSize: 10, fontWeight: '700', marginTop: 12 },
  innerTabs: { flexDirection: 'row', backgroundColor: '#F2F4F8', borderRadius: 12, padding: 4, marginBottom: 14, borderWidth: 0 },
  innerTab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 9, gap: 6 },
  innerTabActive: { backgroundColor: 'white', elevation: 2, shadowColor: '#243047', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  innerTabText: { color: '#56616F', fontSize: 12, fontWeight: '800' },
  innerTabTextActive: { color: '#5145A9' },
  panel: { backgroundColor: 'white', borderRadius: 19, padding: 15, borderWidth: 1, borderColor: '#F0F1F3', elevation: 2, shadowColor: '#223044', shadowOpacity: 0.05, shadowRadius: 5, shadowOffset: { width: 0, height: 2 } },
  panelTitle: { color: '#202B39', fontSize: 19, fontWeight: '900', marginBottom: 5 },
  panelDescription: { color: '#75818F', fontSize: 13, lineHeight: 18, marginTop: 0, marginBottom: 12 },
  audioLibraryHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  audioQuickActions: { flexDirection: 'row', marginTop: 14 },
  recordQuickButton: { backgroundColor: '#C93450', paddingVertical: 11, paddingHorizontal: 13, borderRadius: 12, marginRight: 9, flexDirection: 'row', alignItems: 'center', gap: 7 },
  uploadQuickButton: { backgroundColor: '#3488BD', paddingVertical: 11, paddingHorizontal: 13, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 7 },
  quickButtonText: { color: 'white', fontSize: 12, fontWeight: '800' },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 14 },
  statCard: { width: '48.5%', minHeight: 72, backgroundColor: 'white', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 15, padding: 13, marginBottom: 9, flexDirection: 'row', alignItems: 'center', gap: 11, elevation: 1, shadowColor: '#1F2937', shadowOpacity: 0.05, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  statCopy: { flex: 1, minWidth: 0 },
  statLabel: { color: '#98A3B0', fontSize: 9, fontWeight: '900', letterSpacing: 0.65 },
  statValue: { color: '#111827', fontSize: 21, fontWeight: '900', marginTop: 3 },
  audioStudioHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginBottom: 7 },
  profileCreateForm: { borderBottomWidth: 1, borderColor: '#E2E8EC', paddingBottom: 10, marginBottom: 5 },
  profileDeviceList: { maxHeight: 190, borderWidth: 1, borderColor: '#E0E8ED', borderRadius: 10, paddingHorizontal: 8, marginTop: 5 },
  profileDeviceOption: { minHeight: 42, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#EEF1F3' },
  profileDeviceText: { color: '#354656', fontSize: 11, flex: 1 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', marginTop: 12 },
  modalCancelButton: { paddingVertical: 10, paddingHorizontal: 14, marginRight: 7 },
  modalCancelText: { color: '#657584', fontSize: 12, fontWeight: '700' },
  studioIcon: { width: 31, height: 31, backgroundColor: '#5245D7', borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  audioStudioTitle: { color: '#172033', fontSize: 17, fontWeight: '900', marginRight: 7 },
  syncBadge: { color: '#4C45A9', backgroundColor: '#E8E9FF', overflow: 'hidden', borderRadius: 13, paddingHorizontal: 8, paddingVertical: 5, fontSize: 8, fontWeight: '900' },
  createProfileButton: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: '#F0F2FF', borderWidth: 1, borderColor: '#CFD5F3', borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10, marginBottom: 13 },
  createProfileText: { color: '#4C43B2', fontSize: 12, fontWeight: '800' },
  stepCard: { borderWidth: 1, borderColor: '#E4E6E9', borderRadius: 16, padding: 14, marginTop: 12 },
  stepHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 10 },
  stepTitleWrap: { flexDirection: 'row', alignItems: 'center' },
  stepNumber: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#5545D6', alignItems: 'center', justifyContent: 'center', marginRight: 6 },
  stepNumberText: { color: 'white', fontSize: 11, fontWeight: '900' },
  stepTitle: { color: '#394653', fontSize: 12, fontWeight: '900' },
  libraryList: { maxHeight: 300 },
  unavailableCard: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E1E7EB', borderRadius: 12, padding: 12 },
  unavailableTitle: { color: '#273543', fontSize: 15, fontWeight: '800', marginBottom: 6 },
  descriptionInput: { minHeight: 70, textAlignVertical: 'top', marginTop: 9 },
  recordReady: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#EEF2F5', borderRadius: 10, padding: 12, marginVertical: 12 },
  recordReadyText: { color: '#667583', fontSize: 11, fontWeight: '800' },
  recordClock: { color: '#253443', fontSize: 14, fontWeight: '800' },
  recordButton: { alignSelf: 'center', backgroundColor: '#C93450', borderRadius: 22, paddingVertical: 11, paddingHorizontal: 18, marginBottom: 12 },
  savedProfileRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', borderWidth: 1, borderColor: '#E0E8ED', borderRadius: 10, padding: 10, marginVertical: 4 },
  hardwareNotice: { borderTopWidth: 1, borderColor: '#E2E8EC', paddingTop: 13, marginTop: 16, marginBottom: 12 },
  hardwareNoticeText: { color: '#748390', fontSize: 11, lineHeight: 17 },
  deployButton: { minHeight: 50, backgroundColor: '#5145DC', borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  deployButtonText: { color: 'white', fontSize: 15, fontWeight: '900' },
  storageTabs: { flexDirection: 'row', marginTop: 18, marginBottom: 12 },
  storageTab: { flex: 1, borderWidth: 1, borderColor: '#DCE5EB', backgroundColor: 'white', paddingVertical: 11, paddingHorizontal: 7, borderRadius: 11, alignItems: 'center', marginRight: 7 },
  storageTabActive: { backgroundColor: '#3488BD', borderColor: '#3488BD' },
  storageTabText: { color: '#566675', fontSize: 10, fontWeight: '800', textAlign: 'center' },
  storageTabTextActive: { color: 'white' },
  storageDeviceRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#E8EDF0', paddingVertical: 9 },
  storageDeviceCard: { backgroundColor: '#FAFBFC', borderWidth: 1, borderColor: '#E3E9ED', borderRadius: 11, paddingHorizontal: 10, paddingVertical: 5, marginBottom: 9 },
  deviceAudioRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', borderTopWidth: 1, borderColor: '#E8EDF0', paddingVertical: 7 },
  deviceAudioTitle: { color: '#455564', fontSize: 10, fontWeight: '700', flexShrink: 1 },
  deviceAudioMeta: { color: '#8293A0', fontSize: 9, marginLeft: 5 },
  previewClipButton: { marginRight: 8 },
  audioNotice: { color: '#087A55', backgroundColor: '#E5F7EF', borderRadius: 8, padding: 9, fontSize: 11, marginVertical: 9 },
  serverWaitCard: { backgroundColor: '#FFF8E8', borderColor: '#F3D995', borderWidth: 1, borderRadius: 10, padding: 11, marginBottom: 12 },
  serverWaitText: { color: '#765A12', fontSize: 11, lineHeight: 16 },
  serverWaitActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 8 },
  waitButton: { backgroundColor: '#E9AD2B', borderRadius: 8, paddingVertical: 8, paddingHorizontal: 15, marginRight: 10, marginBottom: 5 },
  waitButtonText: { color: '#382A07', fontSize: 11, fontWeight: '900' },
  unsupportedButton: { paddingVertical: 7, paddingHorizontal: 4, marginBottom: 5 },
  unsupportedButtonText: { color: '#64748B', fontSize: 10, fontWeight: '700' },
  disabledButton: { opacity: 0.65 },
  selectedAudioCard: { backgroundColor: '#F0F8FC', borderRadius: 10, padding: 12, marginBottom: 10 },
  selectedAudioTitle: { color: '#18394E', fontSize: 15, fontWeight: '800', marginBottom: 7 },
  libraryClip: { flexDirection: 'row', alignItems: 'center', minHeight: 62, borderWidth: 1, borderColor: '#E0E8ED', borderRadius: 11, padding: 10, marginBottom: 8, backgroundColor: 'white' },
  libraryClipSelected: { borderColor: '#159FD2', backgroundColor: '#F0FAFE' },
  libraryClipIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#E7F6FC', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  libraryClipIconText: { color: '#087CAB', fontSize: 20, fontWeight: '800' },
  libraryClipBody: { flex: 1, minWidth: 0 },
  libraryClipTitle: { color: '#18394E', fontSize: 12, fontWeight: '800' },
  libraryClipMeta: { color: '#8293A0', fontSize: 10, marginTop: 3 },
  libraryClipAction: { color: '#087CAB', fontSize: 10, fontWeight: '800', marginLeft: 8 },
  secondaryButton: { minHeight: 42, borderWidth: 1, borderColor: '#B8DCEB', backgroundColor: '#F0FAFE', borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 5 },
  secondaryButtonText: { color: '#087CAB', fontSize: 12, fontWeight: '800' },
  field: { marginBottom: 14 },
  fieldLabel: { color: '#8394A1', fontSize: 10, fontWeight: '800', letterSpacing: 0.9, marginBottom: 7, paddingTop: 5, },
  selectButton: { borderWidth: 1, borderColor: '#D7E1E8', borderRadius: 10, minHeight: 44, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectText: { color: '#8293A0', fontSize: 13 },
  selectTextChosen: { color: '#15374C', fontWeight: '600' },
  clipModalBackdrop: { flex: 1, backgroundColor: 'rgba(3, 22, 34, 0.58)', justifyContent: 'center', padding: 22 },
  recordModalBackdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.62)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  recordModalCard: { width: '100%', maxWidth: 704, backgroundColor: '#FFFFFF', borderRadius: 16, overflow: 'hidden', elevation: 18 },
  recordModalHeader: { minHeight: 68, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 21, borderBottomWidth: 1, borderBottomColor: '#E3EAF0' },
  recordModalHeading: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  recordModalTitle: { color: '#182638', fontSize: 16, fontWeight: '800' },
  recordModalBody: { padding: 21 },
  recordModalTabs: { flexDirection: 'row', marginBottom: 17 },
  recordModalTab: { flex: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  recordModalTabActive: { borderBottomColor: '#E91E4D' },
  recordModalTabUploadActive: { borderBottomColor: '#078BC8' },
  recordModalTabText: { color: '#718198', fontSize: 13, fontWeight: '700' },
  recordModalTabTextActive: { color: '#E91E4D' },
  recordModalTabUploadTextActive: { color: '#078BC8' },
  recordModalRecorder: { minHeight: 166, backgroundColor: '#F8FAFD', borderWidth: 1, borderColor: '#DCE5EF', borderRadius: 12, alignItems: 'center', padding: 15, marginBottom: 16 },
  recordModalStatusRow: { width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  recordModalReady: { color: '#647894', fontSize: 11, fontWeight: '800', letterSpacing: 0.4 },
  recordModalReadyDot: { color: '#94A3B8' },
  recordModalClock: { color: '#34445B', fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  recordModalMicButton: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#E91E4D', alignItems: 'center', justifyContent: 'center', marginTop: 19, elevation: 3 },
  recordModalHint: { color: '#718198', fontSize: 12, fontWeight: '600', textAlign: 'center', marginTop: 7 },
  recordModalUpload: { backgroundColor: '#FFFFFF', paddingVertical: 1, marginBottom: 0 },
  recordModalFieldLabel: { color: '#394B60', fontSize: 11, fontWeight: '700', marginTop: 8, marginBottom: 6 },
  recordModalChooseFile: { alignSelf: 'flex-start', backgroundColor: '#EEF7FC', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6, marginBottom: 8 },
  recordModalChooseFileText: { color: '#087CAB', fontSize: 12, fontWeight: '600' },
  recordModalTitleInput: { minHeight: 42, borderWidth: 1, borderColor: '#C9D7E6', borderRadius: 11, paddingHorizontal: 12, color: '#25364B', fontSize: 12 },
  recordModalDescriptionInput: { minHeight: 52, textAlignVertical: 'top', paddingTop: 10 },
  recordModalActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', marginTop: 18 },
  recordModalCancel: { borderWidth: 1, borderColor: '#DCE5EF', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 9, marginRight: 9 },
  recordModalCancelText: { color: '#34445B', fontSize: 12, fontWeight: '700' },
  recordModalSave: { backgroundColor: '#E91E4D', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  recordModalUploadAction: { backgroundColor: '#078BC8' },
  recordModalSaveText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  clipModalCard: { backgroundColor: 'white', borderRadius: 16, padding: 16, maxHeight: '75%' },
  clipModalBackdropAudio: { flex: 1, backgroundColor: 'rgba(5, 14, 22, 0.72)', justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 24 },
  clipModalCardAudio: { backgroundColor: '#4B4B50', borderRadius: 24, maxHeight: '91%', overflow: 'hidden', borderWidth: 1, borderColor: '#5A5A60', elevation: 14 },
  clipPickerPrompt: { minHeight: 72, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 21, borderBottomWidth: 1, borderBottomColor: '#69696F' },
  clipPickerPromptText: { color: '#F7F7F8', fontSize: 18, flex: 1, marginRight: 15 },
  clipPickerRadio: { width: 24, height: 24, borderWidth: 2, borderColor: '#F1F2F5', borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  clipPickerRadioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#5788FF' },
  clipModalTitle: { color: '#073653', fontSize: 17, fontWeight: '800', marginBottom: 10 },
  clipOptionsList: { flexGrow: 0, flexShrink: 1 },
  clipOptionAudio: { minHeight: 58, flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 21, borderBottomWidth: 1, borderBottomColor: '#626267' },
  clipOptionTextAudio: { color: '#F4F4F5', fontSize: 17, fontWeight: '400' },
  clipOption: { minHeight: 60, flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: '#E5ECF0' },
  clipOptionIcon: { width: 34, height: 34, borderRadius: 9, backgroundColor: '#E7F6FC', alignItems: 'center', justifyContent: 'center', marginRight: 9 },
  clipOptionBody: { flex: 1, minWidth: 0 },
  clipOptionText: { color: '#18394E', fontSize: 13, fontWeight: '700' },
  clipOptionSelect: { color: '#087CAB', fontSize: 10, fontWeight: '800', marginLeft: 8 },
  audioPlayerCard: { borderWidth: 1, borderColor: '#DCE5EB', borderRadius: 12, padding: 10, marginTop: 10, backgroundColor: 'white' },
  audioPlayerHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 7 },
  audioPlayerTitle: { color: '#263746', fontSize: 12, fontWeight: '800', flex: 1, marginRight: 8 },
  audioPlayerDuration: { color: '#7A8995', fontSize: 10 },
  hiddenAudioSource: { width: 1, height: 1, opacity: 0 },
  audioControlsRow: { minHeight: 42, flexDirection: 'row', alignItems: 'center', backgroundColor: '#F0F2F4', borderRadius: 24, paddingHorizontal: 8 },
  playControl: { width: 31, height: 31, alignItems: 'center', justifyContent: 'center' },
  audioTimeText: { color: '#26343D', fontSize: 11, marginHorizontal: 8, fontVariant: ['tabular-nums'] },
  audioProgressTouch: { flex: 1, height: 30, justifyContent: 'center', paddingHorizontal: 2 },
  audioProgressTrack: { height: 5, backgroundColor: '#CBD0D3', borderRadius: 3, overflow: 'hidden' },
  audioProgressFill: { height: '100%', backgroundColor: '#818C92', borderRadius: 3 },
  volumeControl: { minWidth: 34, height: 32, alignItems: 'center', justifyContent: 'center', marginLeft: 6 },
  audioPlayerEmpty: { height: 42, backgroundColor: '#F0F2F4', borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  audioPlayerEmptyText: { color: '#7A8995', fontSize: 11 },
  clipModalClose: { minHeight: 42, backgroundColor: '#073653', borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  clipModalCloseText: { color: 'white', fontSize: 12, fontWeight: '800' },
  helperText: { color: '#7B8B97', fontSize: 10, lineHeight: 15, marginTop: 5 },
  choiceWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  choice: { borderWidth: 1, borderColor: '#D7E1E8', borderRadius: 9, paddingVertical: 8, paddingHorizontal: 10, marginRight: 6, marginBottom: 4 },
  choiceSelected: { backgroundColor: '#E7F6FC', borderColor: '#159FD2' },
  choiceText: { color: '#5E707D', fontSize: 11, fontWeight: '600' },
  choiceTextSelected: { color: '#087CAB', fontWeight: '800' },
  input: { borderWidth: 1, borderColor: '#D7E1E8', borderRadius: 10, minHeight: 43, paddingHorizontal: 11, color: '#15374C', fontSize: 12 },
  groupOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 11, borderWidth: 1, borderColor: '#DCE5EB', borderRadius: 9, marginBottom: 7 },
  groupOptionSelected: { backgroundColor: '#E7F6FC', borderColor: '#159FD2' },
  groupOptionText: { color: '#18394E', fontSize: 12, fontWeight: '700' },
  groupCount: { color: '#71818D', fontSize: 10 },
  targetListHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 },
  targetListTitleWrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  selectedBadge: { color: '#647789', backgroundColor: '#EEF2F6', overflow: 'hidden', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 3, fontSize: 9, fontWeight: '700', marginLeft: 5 },
  selectAllRow: { flexDirection: 'row', alignItems: 'center', marginLeft: 'auto' },
  selectAllText: { color: '#078ECC', fontSize: 10, fontWeight: '800' },
  selectAllDivider: { color: '#C0CBD2', marginHorizontal: 7, fontSize: 10 },
  deselectAllText: { color: '#71818D', fontSize: 10 },
  deviceList: { maxHeight: 280, borderWidth: 1, borderColor: '#DCE5EB', borderRadius: 10, backgroundColor: '#F7F9FB', padding: 7 },
  deviceCard: { minHeight: 52, flexDirection: 'row', alignItems: 'center', backgroundColor: 'white', borderWidth: 1, borderColor: '#E0E8ED', borderRadius: 9, paddingHorizontal: 9, paddingVertical: 7, marginBottom: 6 },
  deviceCardSelected: { borderColor: '#159FD2', backgroundColor: '#F0FAFE' },
  deviceCardBody: { flex: 1, minWidth: 0 },
  deviceCardHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  devicePlate: { flex: 1, color: '#18394E', fontSize: 11, fontWeight: '800', marginRight: 6 },
  deviceStatus: { fontSize: 9, borderRadius: 5, overflow: 'hidden', paddingHorizontal: 5, paddingVertical: 2 },
  deviceStatusOnline: { color: '#087A55', backgroundColor: '#E5F7EF' },
  deviceStatusPlaying: { color: '#4F46A5', backgroundColor: '#ECEBFF' },
  deviceStatusOffline: { color: '#71818D', backgroundColor: '#EEF2F5' },
  deviceMeta: { color: '#8293A0', fontSize: 9, marginTop: 3 },
  loopRow: { flexDirection: 'row', alignItems: 'center', padding: 10, borderRadius: 10, backgroundColor: '#F7FAFC', marginBottom: 14 },
  loopRowActive: { backgroundColor: '#EAF8FC' },
  checkbox: { width: 19, height: 19, borderRadius: 5, borderWidth: 1, borderColor: '#AAB8C2', alignItems: 'center', justifyContent: 'center', marginRight: 9 },
  checkboxChecked: { backgroundColor: '#078ECC', borderColor: '#078ECC' },
  checkmark: { color: 'white', fontSize: 13, fontWeight: '900' },
  loopTitle: { color: '#18394E', fontSize: 12, fontWeight: '700' },
  dateRow: { flexDirection: 'row', marginBottom: 12 },
  halfField: { flex: 1, marginRight: 7 },
  estimateCard: { backgroundColor: '#F0F8FC', borderRadius: 10, padding: 11, marginBottom: 14 },
  estimateTitle: { color: '#237A9D', fontSize: 10, fontWeight: '800', letterSpacing: 0.7, marginBottom: 4 },
  estimateText: { color: '#617783', fontSize: 11, lineHeight: 16 },
  slotPreview: { backgroundColor: '#F0F8FC', borderRadius: 10, padding: 11, marginBottom: 14 },
  slotPreviewTitle: { color: '#18394E', fontSize: 13, fontWeight: '800', marginBottom: 5 },
  slotPreviewMeta: { color: '#617783', fontSize: 11, lineHeight: 16, marginTop: 2 },
  primaryButton: { minHeight: 46, backgroundColor: '#0BAF82', borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  primaryButtonText: { color: 'white', fontSize: 13, fontWeight: '800' },
  stopButton: { minHeight: 42, borderWidth: 1, borderColor: '#D9A0A0', borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 9 },
  stopButtonText: { color: '#AF4545', fontSize: 12, fontWeight: '700' },
  emptyState: { color: '#758692', fontSize: 12, lineHeight: 18, marginVertical: 16 },
  commandCard: { padding: 12, borderWidth: 1, borderColor: '#E0E8ED', borderRadius: 12, marginTop: 12 },
  commandHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 7 },
  commandTitle: { color: '#18394E', fontSize: 13, fontWeight: '800' },
  demoBadge: { color: '#946515', backgroundColor: '#FFF4D9', overflow: 'hidden', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 4, fontSize: 9, fontWeight: '800' },
  commandMeta: { color: '#71818D', fontSize: 11, marginTop: 3 },
  countRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 },
  countText: { color: '#7B8B97', fontSize: 9, marginRight: 8, marginBottom: 4 },
  commandActions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8 },
  commandAction: { color: '#087CAB', fontSize: 11, fontWeight: '800', marginLeft: 18 },
  userId: { color: '#81909B', fontSize: 10, marginTop: 13, textAlign: 'right' },
  tabBar: { height: 62, flexDirection: 'row', backgroundColor: 'white', borderTopWidth: 1, borderTopColor: '#E0E7EC', paddingBottom: 3, marginBottom: 50 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabIcon: { marginBottom: 2 },
  tabText: { fontSize: 11, color: '#91A1B0', fontWeight: '600' },
  activeTabText: { color: '#078ECC', fontWeight: '900' },
  Description:{paddingTop:1}
});
