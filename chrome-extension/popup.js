(function () {
  'use strict';

  const MARKETPLACE_LINKS = [
    { label: 'Shopee Indonesia', url: 'https://shopee.co.id' },
    { label: 'Tokopedia', url: 'https://www.tokopedia.com' },
    { label: 'TikTok Shop', url: 'https://shop-id.tokopedia.com' },
    { label: 'Lazada Indonesia', url: 'https://www.lazada.co.id' },
    { label: 'Blibli', url: 'https://www.blibli.com' },
  ];

  const elSubtitle = document.getElementById('context-subtitle');
  const elSettingsPanel = document.getElementById('settings-panel');
  const elBtnToggleSettings = document.getElementById('btn-toggle-settings');
  const elBtnRescan = document.getElementById('btn-rescan');
  const elServerUrl = document.getElementById('input-server-url');
  const elPairingToken = document.getElementById('input-pairing-token');
  const elDeliveryMode = document.getElementById('select-delivery-mode');
  const elBtnSaveSettings = document.getElementById('btn-save-settings');
  const elBtnTestConn = document.getElementById('btn-test-connection');
  const elSettingsFeedback = document.getElementById('settings-feedback');
  const elConnBadge = document.getElementById('connection-badge');

  const elStateLoading = document.getElementById('state-loading');
  const elStateUnsupported = document.getElementById('state-unsupported');
  const elStateDetail = document.getElementById('state-detail');
  const elStateSearch = document.getElementById('state-search');

  const elMarketplaceLinks = document.getElementById('marketplace-links');
  const elDetailMeta = document.getElementById('detail-meta-line');
  const elDetailTitle = document.getElementById('detail-title');
  const elDetailPrice = document.getElementById('detail-price');
  const elDetailOrigPrice = document.getElementById('detail-original-price');
  const elDetailGrid = document.getElementById('detail-grid');
  const elDetailVariants = document.getElementById('detail-variants');
  const elBtnSendDetail = document.getElementById('btn-send-detail');

  const elSearchFilter = document.getElementById('search-filter');
  const elBtnSelectAll = document.getElementById('btn-select-all');
  const elSearchList = document.getElementById('search-list');
  const elBtnSendSelected = document.getElementById('btn-send-selected');

  const elStatusBanner = document.getElementById('status-banner');
  const elBtnCopyJson = document.getElementById('btn-copy-json');
  const elQueueCount = document.getElementById('local-queue-count');

  let scannedItems = [];
  let selectedIndices = new Set();
  let currentContext = null;

  function setStatus(text, kind = '') {
    elStatusBanner.textContent = text;
    elStatusBanner.className = `status-banner ${kind}`.trim();
  }

  function showOnlyView(viewEl) {
    [elStateLoading, elStateUnsupported, elStateDetail, elStateSearch].forEach((el) => {
      el.classList.toggle('hidden', el !== viewEl);
    });
  }

  function refreshLocalQueueCount() {
    chrome.runtime.sendMessage({ type: 'DSO_GET_LOCAL_QUEUE' }, (resp) => {
      const count = resp && Array.isArray(resp.items) ? resp.items.length : 0;
      elQueueCount.textContent = `${count} lokal`;
    });
  }

  function renderMarketplaceShortcuts() {
    elMarketplaceLinks.replaceChildren();
    MARKETPLACE_LINKS.forEach((mp) => {
      const a = document.createElement('a');
      a.className = 'mp-link-btn';
      a.href = mp.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = mp.label;
      elMarketplaceLinks.appendChild(a);
    });
  }

  function createDetailCell(label, value) {
    const cell = document.createElement('div');
    const l = document.createElement('div');
    l.className = 'detail-cell-label';
    l.textContent = label;
    const v = document.createElement('div');
    v.className = 'detail-cell-val tabular';
    v.textContent = value;
    cell.appendChild(l);
    cell.appendChild(v);
    return cell;
  }

  function renderDetailView(item) {
    showOnlyView(elStateDetail);
    elDetailMeta.textContent = [
      item.channel,
      'Halaman Detail',
      item.shopCity || 'Indonesia',
      item.shopBadge || '',
    ]
      .filter(Boolean)
      .join(' · ');

    elDetailTitle.textContent = item.title || 'Produk Marketplace';
    elDetailPrice.textContent = item.price || 'Rp 0';
    elDetailOrigPrice.textContent = item.originalPrice || '';

    elDetailGrid.replaceChildren(
      createDetailCell('Terjual', item.soldText || 'Belum terbaca'),
      createDetailCell(
        'Rating',
        item.rating ? `${item.rating}/5${item.reviewCount ? ` (${item.reviewCount})` : ''}` : '-'
      ),
      createDetailCell('Toko', item.shopName || '-'),
      createDetailCell('Berat / Stok', [item.weightText || '-', item.stock ? `Stok ${item.stock}` : ''].filter(Boolean).join(' · '))
    );

    const variantNames = Array.isArray(item.variants)
      ? item.variants.map((v) => v.name).filter(Boolean)
      : [];
    elDetailVariants.textContent =
      variantNames.length > 0
        ? `Varian (${variantNames.length}): ${variantNames.slice(0, 6).join(', ')}`
        : item.description
          ? `Deskripsi: ${item.description.slice(0, 140)}...`
          : 'Siap dikirim ke Inbox Riset Dropship OS.';
  }

  function renderSearchList() {
    showOnlyView(elStateSearch);
    const q = (elSearchFilter.value || '').trim().toLowerCase();
    elSearchList.replaceChildren();

    const filtered = scannedItems
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        if (!q) return true;
        return (
          (item.title || '').toLowerCase().includes(q) ||
          (item.shopCity || '').toLowerCase().includes(q) ||
          (item.shopName || '').toLowerCase().includes(q)
        );
      });

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-box';
      empty.textContent = 'Tidak ada kartu produk yang cocok dengan filter.';
      elSearchList.appendChild(empty);
    } else {
      filtered.forEach(({ item, idx }) => {
        const row = document.createElement('div');
        row.className = 'search-row';

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = selectedIndices.has(idx);
        cb.addEventListener('change', () => {
          if (cb.checked) selectedIndices.add(idx);
          else selectedIndices.delete(idx);
          updateSendSelectedLabel();
        });

        const body = document.createElement('div');
        body.className = 'search-row-body';

        const titleEl = document.createElement('div');
        titleEl.className = 'search-row-title';
        titleEl.textContent = item.title;

        const metaEl = document.createElement('div');
        metaEl.className = 'search-row-meta tabular';
        metaEl.textContent = [
          item.price,
          item.soldText || '',
          item.shopCity || '',
          item.shopBadge || '',
        ]
          .filter(Boolean)
          .join(' · ');

        body.appendChild(titleEl);
        body.appendChild(metaEl);

        const quickBtn = document.createElement('button');
        quickBtn.type = 'button';
        quickBtn.className = 'btn-secondary btn-sm';
        quickBtn.textContent = 'Kirim';
        quickBtn.addEventListener('click', () => {
          sendItems([item], quickBtn);
        });

        row.appendChild(cb);
        row.appendChild(body);
        row.appendChild(quickBtn);
        elSearchList.appendChild(row);
      });
    }

    updateSendSelectedLabel();
  }

  function updateSendSelectedLabel() {
    elBtnSendSelected.textContent = `Kirim Terpilih (${selectedIndices.size})`;
    elBtnSendSelected.disabled = selectedIndices.size === 0;
  }

  function sendItems(items, triggerBtn = null) {
    if (!items || items.length === 0) return;
    if (triggerBtn) triggerBtn.disabled = true;
    setStatus(`Mengirim ${items.length} produk ke Dropship OS...`);

    chrome.runtime.sendMessage({ type: 'DSO_SAVE_SCRAPES', items }, (resp) => {
      if (triggerBtn) triggerBtn.disabled = false;
      refreshLocalQueueCount();

      if (resp && resp.ok) {
        if (triggerBtn && triggerBtn !== elBtnSendDetail && triggerBtn !== elBtnSendSelected) {
          triggerBtn.textContent = '✓';
        }
        setStatus(resp.message || 'Berhasil dikirim ke Dropship OS.', 'ok');
      } else {
        setStatus((resp && resp.message) || 'Gagal mengirim ke server. Gunakan Salin JSON.', 'err');
      }
    });
  }

  async function scanActiveTab() {
    showOnlyView(elStateLoading);
    setStatus('Memindai tab aktif...');

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) {
      elSubtitle.textContent = 'Tab tidak terdeteksi';
      showOnlyView(elStateUnsupported);
      setStatus('Buka salah satu marketplace yang didukung.');
      return;
    }

    chrome.tabs.sendMessage(tab.id, { type: 'DSO_SCAN_PAGE' }, (resp) => {
      if (chrome.runtime.lastError || !resp || !resp.supported) {
        elSubtitle.textContent = 'Bukan halaman marketplace';
        showOnlyView(elStateUnsupported);
        setStatus('Siap di 5 marketplace Indonesia.');
        return;
      }

      currentContext = resp;
      scannedItems = Array.isArray(resp.items) ? resp.items : [];
      const modeLabel = resp.pageType === 'detail' ? 'Halaman Detail' : 'Halaman Pencarian';
      elSubtitle.textContent = `${resp.channel} · ${modeLabel}`;

      if (resp.pageType === 'detail') {
        if (scannedItems[0]) {
          renderDetailView(scannedItems[0]);
          setStatus(`Produk detail ${resp.channel} siap dikirim.`);
        } else {
          showOnlyView(elStateUnsupported);
          setStatus('Konten detail belum termuat penuh. Coba gulir halaman lalu klik Pindai.', 'err');
        }
        return;
      }

      selectedIndices = new Set(scannedItems.slice(0, 10).map((_, i) => i));
      renderSearchList();
      setStatus(`Terdeteksi ${scannedItems.length} kartu produk di ${resp.channel}.`);
    });
  }

  function loadSettings() {
    chrome.runtime.sendMessage({ type: 'DSO_GET_CONFIG' }, (resp) => {
      if (!resp || !resp.config) return;
      elServerUrl.value = resp.config.serverUrl || 'http://localhost:3000';
      elPairingToken.value = resp.config.pairingToken || '';
      elDeliveryMode.value = resp.config.deliveryMode || 'auto';
      elConnBadge.textContent = resp.config.pairingToken ? 'Token tersimpan' : 'Mode Tab Bridge';
    });
  }

  elBtnToggleSettings.addEventListener('click', () => {
    elSettingsPanel.classList.toggle('hidden');
  });

  elBtnSaveSettings.addEventListener('click', () => {
    chrome.runtime.sendMessage(
      {
        type: 'DSO_SAVE_CONFIG',
        patch: {
          serverUrl: elServerUrl.value,
          pairingToken: elPairingToken.value,
          deliveryMode: elDeliveryMode.value,
        },
      },
      (resp) => {
        if (resp && resp.ok) {
          elSettingsFeedback.textContent = 'Pengaturan koneksi disimpan.';
          elConnBadge.textContent = elPairingToken.value ? 'Token tersimpan' : 'Mode Tab Bridge';
        }
      }
    );
  });

  elBtnTestConn.addEventListener('click', () => {
    elSettingsFeedback.textContent = 'Menguji koneksi ke Dropship OS...';
    chrome.runtime.sendMessage(
      {
        type: 'DSO_TEST_CONNECTION',
        serverUrl: elServerUrl.value,
        pairingToken: elPairingToken.value,
      },
      (resp) => {
        if (resp && resp.ok) {
          elConnBadge.textContent = 'Terhubung';
          elSettingsFeedback.textContent = resp.message;
        } else {
          elConnBadge.textContent = 'Periksa Koneksi';
          elSettingsFeedback.textContent = (resp && resp.message) || 'Koneksi gagal.';
        }
      }
    );
  });

  elBtnRescan.addEventListener('click', () => {
    scanActiveTab();
  });

  elSearchFilter.addEventListener('input', () => {
    renderSearchList();
  });

  elBtnSelectAll.addEventListener('click', () => {
    if (selectedIndices.size === scannedItems.length) {
      selectedIndices.clear();
      elBtnSelectAll.textContent = 'Pilih Semua';
    } else {
      selectedIndices = new Set(scannedItems.map((_, i) => i));
      elBtnSelectAll.textContent = 'Batal Pilih';
    }
    renderSearchList();
  });

  elBtnSendDetail.addEventListener('click', () => {
    if (scannedItems[0]) {
      sendItems([scannedItems[0]], elBtnSendDetail);
    }
  });

  elBtnSendSelected.addEventListener('click', () => {
    const chosen = scannedItems.filter((_, idx) => selectedIndices.has(idx));
    sendItems(chosen, elBtnSendSelected);
  });

  elBtnCopyJson.addEventListener('click', () => {
    const payload =
      scannedItems.length > 0
        ? scannedItems
        : null;
    if (payload) {
      navigator.clipboard.writeText(JSON.stringify(payload, null, 2)).then(() => {
        setStatus(`${payload.length} item hasil pindai disalin ke clipboard (JSON).`, 'ok');
      });
      return;
    }
    chrome.runtime.sendMessage({ type: 'DSO_GET_LOCAL_QUEUE' }, (resp) => {
      const items = (resp && resp.items) || [];
      if (items.length === 0) {
        setStatus('Antrean lokal masih kosong.', 'err');
        return;
      }
      navigator.clipboard.writeText(JSON.stringify(items, null, 2)).then(() => {
        setStatus(`${items.length} item antrean lokal disalin ke clipboard (JSON).`, 'ok');
      });
    });
  });

  renderMarketplaceShortcuts();
  loadSettings();
  refreshLocalQueueCount();
  scanActiveTab();
})();
