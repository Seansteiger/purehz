import { useState } from 'react';
import { SleepTimerModal } from './components/common/SleepTimerModal';
import { AudioLabView } from './components/lab/AudioLabView';
import { AppShell } from './components/layout/AppShell';
import { MixerView } from './components/mixer/MixerView';
import { OfflineView } from './components/offline/OfflineView';
import { SessionsView } from './components/sessions/SessionsView';
import { useAudioSync } from './hooks/useAudioSync';
import { usePureHzStore } from './store/usePureHzStore';

export function App() {
  useAudioSync();

  const activeTab = usePureHzStore((state) => state.activeTab);
  const [sleepTimerOpen, setSleepTimerOpen] = useState(false);

  return (
    <>
      <AppShell onOpenSleepTimer={() => setSleepTimerOpen(true)}>
        {activeTab === 'sessions' && <SessionsView />}
        {activeTab === 'mixer' && <MixerView />}
        {activeTab === 'lab' && <AudioLabView />}
        {activeTab === 'offline' && <OfflineView />}
      </AppShell>

      <SleepTimerModal
        open={sleepTimerOpen}
        onClose={() => setSleepTimerOpen(false)}
      />
    </>
  );
}

export default App;
