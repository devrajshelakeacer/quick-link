import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ThemeMode, TransferPreference } from '../../packages/shared/index.ts';
import { TrashIcon } from '../components/Icons.tsx';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';
import { useDocumentMeta } from '../hooks/useDocumentMeta.ts';

export const SettingsPage: React.FC = () => {
  useDocumentMeta('Settings — Quick Link', 'Configure device name, theme, transport preference, and local data privacy.');
  const { settings, updateSettings, wipeAllLocalData } = useQuickSync();
  const [name, setName] = useState(settings.deviceName);
  const [confirmWipe, setConfirmWipe] = useState(false);

  useEffect(() => {
    setName(settings.deviceName);
  }, [settings.deviceName]);

  return (
    <div className="space-y-8 max-w-2xl">
      <div className="border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
        <h1 className="text-3xl sm:text-4xl font-bold">Settings</h1>
        <p className="mt-1 text-sm text-[#5A5852] dark:text-[#9A988F]">Stored locally in IndexedDB on this device.</p>
      </div>

      <section className="space-y-3">
        <label htmlFor="qs-device-name" className="block font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">DEVICE NAME</label>
        <div className="flex gap-2">
          <input id="qs-device-name" type="text" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} className="flex-1 border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-white dark:bg-[#171715] px-4 py-2.5 text-sm min-h-[44px]" />
          <button type="button" onClick={() => void updateSettings({ deviceName: name.trim() || settings.deviceName })} className="bg-[#111110] dark:bg-[#F2F1EC] text-[#F2F1EC] dark:text-[#111110] px-5 font-mono text-xs min-h-[44px]">Save</button>
        </div>
      </section>

      <section className="space-y-2">
        <label htmlFor="qs-theme" className="block font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">THEME</label>
        <select id="qs-theme" value={settings.theme} onChange={(e) => void updateSettings({ theme: e.target.value as ThemeMode })} className="w-full border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-white dark:bg-[#171715] px-4 py-2.5 font-mono text-xs min-h-[44px]">
          <option value="system">System default</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </section>

      <section className="space-y-2">
        <label htmlFor="qs-pref" className="block font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">TRANSPORT PREFERENCE</label>
        <select id="qs-pref" value={settings.transferPreference} onChange={(e) => void updateSettings({ transferPreference: e.target.value as TransferPreference })} className="w-full border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-white dark:bg-[#171715] px-4 py-2.5 font-mono text-xs min-h-[44px]">
          <option value="auto">Auto (Prefer Direct P2P, fallback to Encrypted Relay)</option>
          <option value="p2p-only">Direct WebRTC P2P only</option>
          <option value="relay-only">Encrypted Cloud Relay only</option>
        </select>
      </section>

      <section className="flex items-center justify-between gap-4 border-t border-[#D6D3CB] dark:border-[#2D2C27] pt-5">
        <div>
          <p className="font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">DESKTOP NOTIFICATIONS</p>
          <p className="text-xs text-[#5A5852] dark:text-[#9A988F] mt-0.5">Alert when incoming files arrive while Quick Link is in the background.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.notificationsEnabled}
          onClick={async () => {
            if (!settings.notificationsEnabled && typeof Notification !== 'undefined' && Notification.permission === 'default') {
              const perm = await Notification.requestPermission().catch(() => 'denied');
              if (perm !== 'granted') return;
            }
            void updateSettings({ notificationsEnabled: !settings.notificationsEnabled });
          }}
          className={`px-3.5 py-2 font-mono text-xs border min-h-[40px] shrink-0 transition-colors ${
            settings.notificationsEnabled
              ? 'border-[#FF4F17] bg-[#FF4F17] text-white'
              : 'border-[#D6D3CB] dark:border-[#2D2C27] text-[#5A5852] dark:text-[#9A988F]'
          }`}
        >
          {settings.notificationsEnabled ? 'On' : 'Off'}
        </button>
      </section>

      <section className="flex flex-wrap gap-3 border-t border-[#D6D3CB] dark:border-[#2D2C27] pt-6">
        <Link to="/help" className="inline-flex items-center border border-[#D6D3CB] dark:border-[#2D2C27] px-4 py-2.5 font-mono text-xs min-h-[44px] hover:border-[#111110] dark:hover:border-[#F2F1EC]">
          Help &amp; Security
        </Link>
        <Link to="/device" className="inline-flex items-center border border-[#D6D3CB] dark:border-[#2D2C27] px-4 py-2.5 font-mono text-xs min-h-[44px] hover:border-[#111110] dark:hover:border-[#F2F1EC]">
          Connection Diagnostics
        </Link>
      </section>

      <section className="border-t border-[#D6D3CB] dark:border-[#2D2C27] pt-6">
        {!confirmWipe ? (
          <button type="button" onClick={() => setConfirmWipe(true)} className="inline-flex items-center gap-2 border border-[#DC2626] px-5 py-2.5 font-mono text-xs text-[#DC2626] min-h-[44px]">
            <TrashIcon className="w-4 h-4" /> Wipe all local Quick Link data
          </button>
        ) : (
          <div role="alertdialog" aria-label="Confirm wiping local data" className="flex flex-wrap items-center gap-3 border border-[#DC2626] p-4 bg-white dark:bg-[#171715]">
            <p className="text-xs font-mono text-[#DC2626] flex-1 min-w-[200px]">Clear all history, recent devices, and settings?</p>
            <button type="button" onClick={() => setConfirmWipe(false)} className="border border-[#D6D3CB] dark:border-[#2D2C27] px-4 py-2 font-mono text-xs min-h-[40px]">Cancel</button>
            <button type="button" onClick={() => { setConfirmWipe(false); void wipeAllLocalData(); }} className="bg-[#DC2626] px-4 py-2 font-mono text-xs text-white min-h-[40px]">Confirm wipe</button>
          </div>
        )}
      </section>
    </div>
  );
};
