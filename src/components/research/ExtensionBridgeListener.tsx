import { useEffect } from 'react';
import { useAppStore } from '../../stores/useAppStore';
import { apiFetch } from '../../utils/apiAuthFetch';
import { parseExtensionScrapeBatch } from '../../utils/extensionScraper';

export function ExtensionBridgeListener() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const mergeIncomingExtensionScrapes = useAppStore((s) => s.mergeIncomingExtensionScrapes);

  // 1. Initial hydrate from server persisted queue + live SSE stream
  useEffect(() => {
    let active = true;

    apiFetch(`/api/research/extension-queue?businessId=${encodeURIComponent(activeBusinessId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || !Array.isArray(data.items) || data.items.length === 0) return;
        mergeIncomingExtensionScrapes(data.items, { silent: true });
      })
      .catch(() => {
        // Offline/preview guard
      });

    let evtSource: EventSource | null = null;
    try {
      evtSource = new EventSource('/api/research/extension-stream');
      evtSource.addEventListener('extension_scrape', (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data || '{}') as { items?: unknown };
          if (Array.isArray(payload.items) && payload.items.length > 0) {
            const parsed = parseExtensionScrapeBatch(payload.items, {
              businessId: useAppStore.getState().activeBusinessId,
              transport: 'API',
            });
            if (parsed.items.length > 0) {
              mergeIncomingExtensionScrapes(parsed.items, { silent: false });
            }
          }
        } catch {
          // ignore malformed SSE event
        }
      });
    } catch {
      // EventSource not supported or blocked
    }

    return () => {
      active = false;
      evtSource?.close();
    };
  }, [activeBusinessId, mergeIncomingExtensionScrapes]);

  // 2. Listen to same-origin window.postMessage from Chrome Extension content-bridge.js
  useEffect(() => {
    const onWindowMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as
        | { source?: string; type?: string; items?: unknown }
        | undefined;
      if (!data || data.source !== 'DROPSHIP_OS_EXTENSION') return;

      if (data.type === 'SCRAPE_ITEMS' && Array.isArray(data.items)) {
        const parsed = parseExtensionScrapeBatch(data.items, {
          businessId: useAppStore.getState().activeBusinessId,
          transport: 'TAB_BRIDGE',
        });
        if (parsed.items.length > 0) {
          mergeIncomingExtensionScrapes(parsed.items, { silent: false });
        }
      }
    };

    window.addEventListener('message', onWindowMessage);
    return () => window.removeEventListener('message', onWindowMessage);
  }, [mergeIncomingExtensionScrapes]);

  return null;
}
