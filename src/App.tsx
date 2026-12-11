import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { HubProvider, useHub } from './context/HubContext';
import { Sidebar } from './components/Sidebar';
import { DeckView } from './components/DeckView';
import { ReportsView } from './components/ReportsView';
import { CatalogView } from './components/CatalogView';
import { AlertsView } from './components/AlertsView';
import { CompanionView } from './components/CompanionView';
import { hideAllEmbeddedSlots } from './services/desktopBridge';

const HubShell: React.FC = () => {
  const { state, desktopStatus, toasts, dismissToast } = useHub();

  // Garante que nenhuma WebView nativa embutida sobreponha outras telas do Hub
  useEffect(() => {
    if (desktopStatus.isTauri && state.activeView !== 'deck') {
      void hideAllEmbeddedSlots(state.autoEcoBackground ?? true);
    }
  }, [desktopStatus.isTauri, state.activeView, state.autoEcoBackground]);

  return (
    <div className="app-shell">
      <Sidebar />
      <main className="main-area">
        {state.activeView === 'deck' && <DeckView />}
        {state.activeView === 'reports' && <ReportsView />}
        {state.activeView === 'catalog' && <CatalogView />}
        {state.activeView === 'alerts' && <AlertsView />}
        {state.activeView === 'companion' && <CompanionView />}
      </main>

      {toasts.length > 0 && (
        <div className="toast-stack" role="status" aria-live="polite">
          {toasts.map((toast) => (
            <div key={toast.id} className={`toast-item ${toast.tone}`}>
              <span>{toast.message}</span>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                style={{ width: 22, height: 22 }}
                onClick={() => dismissToast(toast.id)}
                aria-label="Fechar aviso"
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <HubProvider>
      <HubShell />
    </HubProvider>
  );
};

export default App;
