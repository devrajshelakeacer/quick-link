import React, { useState } from 'react';
import { Bell, Trash2 } from 'lucide-react';
import type { ThemeMode, TransferPreference } from '../../packages/shared/index.ts';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';

export const SettingsPage: React.FC = () => {
  const { settings, updateSettings, wipeAllLocalData, pushToast } = useQuickSync();
  const [nameDraft, setNameDraft] = useState(settings.deviceName);
  const [confirmWipe, setConfirmWipe] = useState(false);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.trim().slice(0, 40);
    if (!cleaned) return;
    await updateSettings({ deviceName: cleaned });
    pushToast({ tone: 'success', message: 'Device nickname saved.' });
  };

  const handleToggleNotifications = async () => {
    if (!settings.notificationsEnabled) {
      if (typeof Notification === 'undefined') {
        pushToast({ tone: 'warning', message: 'Browser notifications are unavailable on this device.' });
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        pushToast({ tone: 'warning', message: 'Notification permission was denied.' });
        return;
      }
      await updateSettings({ notificationsEnabled: true });
      pushToast({ tone: 'success', message: 'Notifications enabled.' });
    } else {
      await updateSettings({ notificationsEnabled: false });
    }
  };

  return (
    <div className="space-y-10 max-w-3xl">
      <div className="border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111110] dark:text-[#F2F1EC]">
          Settings
        </h1>
        <p className="mt-1.5 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
          LOCAL PREFERENCES · SAVED IN INDEXEDDB
        </p>
      </div>

      {/* Hairline-separated setting rows */}
      <div className="divide-y divide-[#D6D3CB] dark:divide-[#2D2C27]">
        {/* Theme */}
        <section className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#111110] dark:text-[#F2F1EC]">Theme</h2>
            <p className="text-sm text-[#5A5852] dark:text-[#9A988F]">Match system appearance or lock light/dark mode.</p>
          </div>
          <div className="inline-flex border border-[#111110] dark:border-[#F2F1EC]">
            {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  try {
                    localStorage.setItem('quicksync_theme', mode);
                  } catch {}
                  void updateSettings({ theme: mode });
                }}
                className={`px-4 py-2 font-mono text-xs uppercase transition-colors min-h-[40px] ${
                  settings.theme === mode
                    ? 'bg-[#111110] dark:bg-[#F2F1EC] text-[#F2F1EC] dark:text-[#111110]'
                    : 'text-[#5A5852] dark:text-[#9A988F] hover:text-[#111110] dark:hover:text-[#F2F1EC]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </section>

        {/* Device nickname */}
        <section className="py-6 space-y-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#111110] dark:text-[#F2F1EC]">Device nickname</h2>
            <p className="text-sm text-[#5A5852] dark:text-[#9A988F]">Visible to paired peers during approval and transfers.</p>
          </div>
          <form onSubmit={(e) => void handleSaveName(e)} className="flex flex-col sm:flex-row gap-3 pt-1">
            <input
              type="text"
              aria-label="Device nickname"
              maxLength={40}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="flex-1 border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-[#FFFFFF] dark:bg-[#171715] px-4 py-2.5 text-sm text-[#111110] dark:text-[#F2F1EC] focus:border-[#FF4F17] focus:outline-none min-h-[44px]"
            />
            <button
              type="submit"
              className="bg-[#111110] dark:bg-[#F2F1EC] px-6 py-2.5 font-mono text-xs font-medium text-[#F2F1EC] dark:text-[#111110] hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white transition-colors min-h-[44px]"
            >
              Save
            </button>
          </form>
        </section>

        {/* Transport preference */}
        <section className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#111110] dark:text-[#F2F1EC]">Preferred transport</h2>
            <p className="text-sm text-[#5A5852] dark:text-[#9A988F]">Auto prefers direct WebRTC P2P and falls back to encrypted relay.</p>
          </div>
          <select
            value={settings.transferPreference}
            onChange={(e) => void updateSettings({ transferPreference: e.target.value as TransferPreference })}
            className="border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-[#FFFFFF] dark:bg-[#171715] px-3.5 py-2 font-mono text-xs text-[#111110] dark:text-[#F2F1EC] min-h-[44px]"
          >
            <option value="auto">Auto (P2P then Relay)</option>
            <option value="p2p-only">Direct WebRTC P2P only</option>
            <option value="relay-only">Encrypted Cloud Relay only</option>
          </select>
        </section>

        {/* Relay auto-delete */}
        <section className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#111110] dark:text-[#F2F1EC]">Relay expiry</h2>
            <p className="text-sm text-[#5A5852] dark:text-[#9A988F]">Encrypted relay objects delete automatically after delivery or expiry.</p>
          </div>
          <select
            value={settings.autoDeleteMinutes}
            onChange={(e) => void updateSettings({ autoDeleteMinutes: Number(e.target.value) })}
            className="border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-[#FFFFFF] dark:bg-[#171715] px-3.5 py-2 font-mono text-xs text-[#111110] dark:text-[#F2F1EC] min-h-[44px]"
          >
            <option value={5}>5 minutes</option>
            <option value={15}>15 minutes</option>
            <option value={30}>30 minutes</option>
          </select>
        </section>

        {/* Notifications */}
        <section className="py-6 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#111110] dark:text-[#F2F1EC]">Notifications</h2>
            <p className="text-sm text-[#5A5852] dark:text-[#9A988F]">Alert when files arrive while the tab is in the background.</p>
          </div>
          <button
            type="button"
            onClick={() => void handleToggleNotifications()}
            className={`inline-flex items-center gap-2 px-4 py-2 font-mono text-xs font-medium transition-colors min-h-[42px] ${
              settings.notificationsEnabled
                ? 'bg-[#FF4F17] text-white'
                : 'border border-[#111110] dark:border-[#F2F1EC] text-[#111110] dark:text-[#F2F1EC]'
            }`}
          >
            <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            {settings.notificationsEnabled ? 'Enabled' : 'Enable'}
          </button>
        </section>

        {/* PWA & Wipe */}
        <section className="py-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#111110] dark:text-[#F2F1EC]">App &amp; local data</h2>
            <p className="text-sm text-[#5A5852] dark:text-[#9A988F]">Install standalone or wipe all local IndexedDB records.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <PWAInstallButton variant="card" />
            <button
              type="button"
              onClick={() => setConfirmWipe(true)}
              className="inline-flex items-center gap-2 border border-[#DC2626] px-4 py-2 font-mono text-xs font-medium text-[#DC2626] hover:bg-[#DC2626] hover:text-white transition-colors min-h-[44px]"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Wipe local data
            </button>
          </div>
        </section>
      </div>

      <p className="text-xs text-[#5A5852] dark:text-[#9A988F] leading-relaxed">
        Quick Sync — Your devices. One connection. Everything in sync. Browsers suspend WebRTC/WebSocket channels when tabs close, so keep both devices open during active transfers.
      </p>

      {confirmWipe && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0E0D]/75 p-4"
        >
          <div className="w-full max-w-sm border border-[#111110] dark:border-[#F2F1EC] bg-[#FFFFFF] dark:bg-[#171715] p-6 space-y-4">
            <h2 className="font-display text-xl font-bold text-[#111110] dark:text-[#F2F1EC]">Wipe all local data?</h2>
            <p className="text-sm text-[#5A5852] dark:text-[#9A988F]">
              Resets device nickname, theme, recent devices, and transfer log on this browser.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmWipe(false)}
                className="border border-[#D6D3CB] dark:border-[#2D2C27] px-4 py-2 font-mono text-xs font-medium min-h-[42px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void wipeAllLocalData();
                  setConfirmWipe(false);
                }}
                className="bg-[#DC2626] px-4 py-2 font-mono text-xs font-medium text-white hover:bg-red-700 min-h-[42px]"
              >
                Delete all
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
