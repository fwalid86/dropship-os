import { StateCreator } from 'zustand';
import {
  ExtensionScrapeStatus,
  Product,
  ProductResearchItem,
  SampleTestLog,
  Supplier,
  SupplierCandidate,
} from '../../types/domain';
import { apiFetch } from '../../utils/apiAuthFetch';
import {
  convertScrapeItemToResearchInput,
  convertScrapeItemToSupplierCandidate,
  mergeExtensionScrapeQueue,
  parseExtensionScrapeBatch,
} from '../../utils/extensionScraper';
import { formatIDR } from '../../utils/formatters';
import {
  DEFAULT_FIRST_HAND_CHECKLIST,
  evaluateProductResearchScore,
  getActiveResearchQuote,
  parseResearchCsvImport,
} from '../../utils/productResearch';
import { getRolePermissions } from '../../utils/rbac';
import { appendAuditEntry, applyDomainEvent, persistSlice } from './helpers';
import { AppStore } from './types';

export type ResearchSlice = Pick<
  AppStore,
  | 'addProductResearch'
  | 'updateProductResearch'
  | 'updateResearchSampleTest'
  | 'deleteProductResearch'
  | 'setProductResearchAiAnalysis'
  | 'addSupplierCandidate'
  | 'updateSupplierCandidate'
  | 'deleteSupplierCandidate'
  | 'promoteSupplierCandidateToActive'
  | 'promoteResearchToCatalog'
  | 'importResearchCsv'
  | 'importSupplierCandidates'
  | 'mergeIncomingExtensionScrapes'
  | 'importExtensionJson'
  | 'updateExtensionScrapeStatus'
  | 'deleteExtensionScrape'
  | 'clearExtensionScrapes'
  | 'promoteExtensionScrapeToResearch'
  | 'promoteExtensionScrapeToSupplier'
>;

export const createResearchSlice: StateCreator<AppStore, [], [], ResearchSlice> = (set, get) => ({
  addProductResearch: (input) => {
    const now = new Date().toISOString();
    const newItem: ProductResearchItem = {
      ...input,
      id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      businessId: get().activeBusinessId,
      createdAt: now,
      updatedAt: now,
    };
    set((s) => {
      const next = {
        ...s,
        productResearches: [newItem, ...(s.productResearches || [])],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Kandidat Riset Produk Disimpan',
      description: newItem.name,
      variant: 'success',
    });
    return newItem;
  },

  updateProductResearch: (id, patch) => {
    const now = new Date().toISOString();
    set((s) => {
      const next = {
        ...s,
        productResearches: (s.productResearches || []).map((r) =>
          r.id === id ? { ...r, ...patch, updatedAt: now } : r
        ),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Riset Produk Diperbarui', variant: 'success' });
  },

  updateResearchSampleTest: (researchId, sampleTest) => {
    const state = get();
    const research = (state.productResearches || []).find((r) => r.id === researchId);
    if (!research) return false;
    const now = new Date().toISOString();
    const normalizedSample: SampleTestLog = {
      ...sampleTest,
      testedAt: sampleTest.testedAt || now,
      testerName: sampleTest.testerName || state.activeRole,
    };

    set((s) => {
      const nextStage =
        research.stage === 'IDEA' || research.stage === 'MARGIN_CHECK'
          ? ('SAMPLE_TEST' as const)
          : research.stage;
      const next = {
        ...s,
        productResearches: (s.productResearches || []).map((r) =>
          r.id === researchId
            ? {
                ...r,
                sampleTestLog: normalizedSample,
                stage: nextStage,
                updatedAt: now,
              }
            : r
        ),
        auditLogs: appendAuditEntry(s, {
          actionType: 'RESEARCH_SAMPLE_TEST_UPDATED',
          entityType: 'RESEARCH',
          entityId: research.id,
          entityLabel: `${research.skuDraft} · ${research.name}`,
          summary: `Hasil uji sample fisik: ${normalizedSample.verdict} (Kemasan ${normalizedSample.packagingScore}/5, Kesesuaian Foto ${normalizedSample.photoMatchScore}/5, Kirim ${normalizedSample.shippingSpeedHours}j)`,
          beforeValue: research.sampleTestLog?.verdict || 'BELUM_DIUJI',
          afterValue: normalizedSample.verdict,
          timestamp: now,
        }),
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Uji Sample ${research.name} Disimpan`,
      description: `Verdict: ${normalizedSample.verdict} · Kemasan ${normalizedSample.packagingScore}/5`,
      variant: normalizedSample.verdict === 'DITOLAK' ? 'warning' : 'success',
    });
    return true;
  },

  deleteProductResearch: (id) => {
    set((s) => {
      const next = {
        ...s,
        productResearches: (s.productResearches || []).filter((r) => r.id !== id),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Kandidat Riset Dihapus', variant: 'info' });
  },

  setProductResearchAiAnalysis: (id, analysis) => {
    const now = new Date().toISOString();
    set((s) => {
      const next = {
        ...s,
        productResearches: (s.productResearches || []).map((r) =>
          r.id === id ? { ...r, aiAnalysis: analysis, updatedAt: now } : r
        ),
      };
      persistSlice(next);
      return next;
    });
  },

  addSupplierCandidate: (input) => {
    const now = new Date().toISOString();
    const newCandidate: SupplierCandidate = {
      ...input,
      checklist: input.checklist || { ...DEFAULT_FIRST_HAND_CHECKLIST },
      id: `supcand-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      businessId: get().activeBusinessId,
      createdAt: now,
      updatedAt: now,
    };
    set((s) => {
      const next = {
        ...s,
        supplierCandidates: [newCandidate, ...(s.supplierCandidates || [])],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Kandidat Supplier Ditambahkan',
      description: `${newCandidate.name} (${newCandidate.city})`,
      variant: 'success',
    });
    return newCandidate;
  },

  updateSupplierCandidate: (id, patch) => {
    const now = new Date().toISOString();
    set((s) => {
      const updatedCandidate = (s.supplierCandidates || []).find((c) => c.id === id);
      const isNowVerified =
        patch.stage === 'VERIFIED_FIRST_HAND' ||
        (patch.stage === undefined && updatedCandidate?.stage === 'VERIFIED_FIRST_HAND');

      const next = {
        ...s,
        supplierCandidates: (s.supplierCandidates || []).map((c) =>
          c.id === id ? { ...c, ...patch, updatedAt: now } : c
        ),
        productResearches: (s.productResearches || []).map((r) => ({
          ...r,
          supplierQuotes: r.supplierQuotes.map((q) =>
            q.supplierCandidateId === id
              ? {
                  ...q,
                  isFirstHandVerified: isNowVerified,
                  supplierName: patch.name ?? q.supplierName,
                  city: patch.city ?? q.city,
                }
              : q
          ),
        })),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Kandidat Supplier Diperbarui', variant: 'success' });
  },

  deleteSupplierCandidate: (id) => {
    set((s) => {
      const next = {
        ...s,
        supplierCandidates: (s.supplierCandidates || []).filter((c) => c.id !== id),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Kandidat Supplier Dihapus', variant: 'info' });
  },

  promoteSupplierCandidateToActive: (candidateId) => {
    const state = get();
    const candidate = (state.supplierCandidates || []).find((c) => c.id === candidateId);
    if (!candidate) return null;

    if (candidate.convertedSupplierId) {
      const existing = state.suppliers.find((s) => s.id === candidate.convertedSupplierId);
      if (existing) {
        get().pushToast({
          title: 'Sudah Menjadi Mitra Aktif',
          description: `${existing.name} sudah terdaftar di Mitra Supplier.`,
          variant: 'info',
        });
        return existing;
      }
    }

    const now = new Date().toISOString();
    const supplierId = `sup-${Date.now()}`;
    const bizSuppliersCount = state.suppliers.filter(
      (s) => s.businessId === state.activeBusinessId
    ).length;

    const newSupplier: Supplier = {
      id: supplierId,
      businessId: state.activeBusinessId,
      code: `SUP-FH-${String(bizSuppliersCount + 1).padStart(2, '0')}`,
      name: candidate.name,
      businessName: candidate.businessName || candidate.name,
      contactPerson: candidate.contactPerson || 'Admin Gudang',
      phone: candidate.whatsapp,
      whatsapp: candidate.whatsapp,
      email: '',
      address: `${candidate.city} (${candidate.sourcingSource})`,
      city: candidate.city,
      categories: [candidate.category || 'Umum'],
      notes: `${candidate.wholesalePriceNote ? candidate.wholesalePriceNote + ' · ' : ''}${candidate.notes}`.trim(),
      status: 'ACTIVE',
      rating: candidate.stage === 'VERIFIED_FIRST_HAND' ? 4.8 : 4.5,
      paymentTerms: 'Transfer / Tempo Sesuai Kesepakatan',
      shippingTerms: 'JNE / SiCepat / J&T (Resi Otomatis)',
      avgProcessingHours: candidate.avgLeadTimeHours || 18,
      lateShipmentsCount: 0,
      complaintsCount: 0,
      createdAt: now,
    };

    set((s) => {
      const eventPatch = applyDomainEvent(s, {
        type: 'SUPPLIER_CREATED',
        title: `Supplier Tangan Pertama Aktif: ${newSupplier.name}`,
        description: `Dipromosikan dari sourcing di ${newSupplier.city}`,
        entityId: supplierId,
        xp: 55,
        eventKey: `SUPPLIER_PROMOTED:${candidateId}`,
        buildingId: 'suppliers_hub',
      });
      const next = {
        ...s,
        ...eventPatch,
        suppliers: [newSupplier, ...s.suppliers],
        supplierCandidates: (s.supplierCandidates || []).map((c) =>
          c.id === candidateId
            ? {
                ...c,
                convertedSupplierId: supplierId,
                stage: 'VERIFIED_FIRST_HAND' as const,
                updatedAt: now,
              }
            : c
        ),
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: 'Dipromosikan ke Mitra Supplier Aktif',
      description: `${newSupplier.name} kini siap ditautkan ke produk & PO.`,
      variant: 'success',
    });
    return newSupplier;
  },

  promoteResearchToCatalog: (researchId, options) => {
    const state = get();
    const research = (state.productResearches || []).find((r) => r.id === researchId);
    if (!research) return null;

    if (research.promotedProductId) {
      const existingProd = state.products.find((p) => p.id === research.promotedProductId);
      if (existingProd) {
        get().pushToast({
          title: 'Produk Sudah Ada di Katalog',
          description: `${existingProd.name} sudah dipromosikan sebelumnya.`,
          variant: 'info',
        });
        return existingProd;
      }
    }

    const evalScore = evaluateProductResearchScore(research);
    const sampleVerdict = research.sampleTestLog?.verdict;
    const isHighRiskOrRejectedSample =
      evalScore.verdict === 'RISIKO_TINGGI' || sampleVerdict === 'DITOLAK';

    if (isHighRiskOrRejectedSample) {
      const perms = getRolePermissions(state.activeRole);
      const hasApprovedRequest = (state.approvalRequests || []).some(
        (req) =>
          req.businessId === state.activeBusinessId &&
          req.requestType === 'HIGH_RISK_RESEARCH_PROMOTE' &&
          req.entityId === research.id &&
          req.status === 'APPROVED'
      );
      const allowOverride =
        Boolean(options?.forceHighRiskOverride) && perms.canApproveHighRiskActions;

      if (!hasApprovedRequest && !allowOverride) {
        const riskReason =
          sampleVerdict === 'DITOLAK'
            ? `Uji sample fisik berstatus DITOLAK (${research.sampleTestLog?.notes || 'cacat/tidak layak'}).`
            : `Skor riset ${evalScore.winningScore}/100 (RISIKO_TINGGI, margin bersih ${evalScore.netMarginPercent}%).`;

        get().requestApproval({
          requestType: 'HIGH_RISK_RESEARCH_PROMOTE',
          entityId: research.id,
          entityLabel: `${research.skuDraft} · ${research.name}`,
          reason: `Promosi riset berisiko tinggi ke katalog: ${riskReason}`,
          payload: {
            researchId: research.id,
            winningScore: evalScore.winningScore,
            netMarginPercent: evalScore.netMarginPercent,
            sampleVerdict: sampleVerdict || 'BELUM_DIUJI',
          },
        });
        get().pushToast({
          title: 'Promosi Diblokir (Approval Gate)',
          description: `${riskReason} Memerlukan persetujuan Owner / Finance di tab Audit Log & Approval.`,
          variant: 'warning',
        });
        return null;
      }
    }

    const activeQuote = getActiveResearchQuote(research);
    const bizSuppliers = state.suppliers.filter((s) => s.businessId === state.activeBusinessId);
    let linkedSupplierId = bizSuppliers[0]?.id || '';

    if (activeQuote?.supplierCandidateId) {
      const cand = (state.supplierCandidates || []).find(
        (c) => c.id === activeQuote.supplierCandidateId
      );
      if (cand?.convertedSupplierId) {
        linkedSupplierId = cand.convertedSupplierId;
      } else if (cand) {
        const promotedSup = get().promoteSupplierCandidateToActive(cand.id);
        if (promotedSup) linkedSupplierId = promotedSup.id;
      }
    }

    const now = new Date().toISOString();
    const prodId = `prod-${Date.now()}`;
    const skuCode =
      research.skuDraft?.trim() || `SKU-${String(state.products.length + 1).padStart(3, '0')}`;
    const purchaseCost = activeQuote?.wholesalePrice || Math.round(research.targetSellingPrice * 0.5);

    const newProduct: Product = {
      id: prodId,
      businessId: state.activeBusinessId,
      sku: skuCode,
      name: research.name,
      description:
        research.aiAnalysis?.marketDemandSummary ||
        research.notes ||
        `Produk hasil riset kategori ${research.category}.`,
      category: research.category || 'Umum',
      imageCode: skuCode.slice(0, 2).toUpperCase(),
      variants:
        research.variantsDraft && research.variantsDraft.length > 0
          ? research.variantsDraft.map((v, idx) => {
              const varPrice = v.price && v.price > 0 ? v.price : research.targetSellingPrice;
              const varCost =
                research.targetSellingPrice > 0 && varPrice !== research.targetSellingPrice
                  ? Math.max(1000, Math.round(purchaseCost * (varPrice / research.targetSellingPrice)))
                  : purchaseCost;
              const varSku = v.sku?.trim() || `${skuCode}-V${String(idx + 1).padStart(2, '0')}`;
              return {
                id: `var-${Date.now()}-${idx + 1}`,
                sku: varSku,
                name: v.name,
                attributes: v.attributes || v.name,
                sellingPrice: varPrice,
                supplierCost: varCost,
                supplierStock:
                  v.stock !== undefined ? v.stock : Math.max(25, activeQuote?.moqUnits || 25),
                minStockAlert: 10,
              };
            })
          : [
              {
                id: `var-${Date.now()}-1`,
                sku: `${skuCode}-STD`,
                name: 'Standar',
                attributes: 'Varian Utama',
                sellingPrice: research.targetSellingPrice,
                supplierCost: purchaseCost,
                supplierStock: Math.max(25, activeQuote?.moqUnits || 25),
                minStockAlert: 10,
              },
            ],
      supplierLinks: linkedSupplierId
        ? [
            {
              supplierId: linkedSupplierId,
              supplierSku: `SUP-${skuCode}`,
              purchasePrice: purchaseCost,
              stockAvailable: Math.max(25, activeQuote?.moqUnits || 25),
              leadTimeHours: activeQuote?.leadTimeHours || 18,
              isPrimary: true,
              lastUpdated: now,
            },
          ]
        : [],
      sellingPrice: research.targetSellingPrice,
      weightGrams: research.weightGrams || 400,
      dimensionsCm: '20x15x10',
      estimatedMarketplaceFeePercent: research.marketplaceFeePercent ?? 6.5,
      estimatedShippingSubsidy: research.shippingSubsidy ?? 5000,
      estimatedAdCostPerUnit: research.estimatedAdCostPerUnit ?? 12000,
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };

    set((s) => {
      const eventPatch = applyDomainEvent(s, {
        type: 'PRODUCT_CREATED',
        title: `Produk Riset Dipromosikan: ${newProduct.name}`,
        description: `SKU ${newProduct.sku} · Target Jual ${formatIDR(newProduct.sellingPrice)}`,
        entityId: prodId,
        xp: 60,
        eventKey: `RESEARCH_PROMOTED:${researchId}`,
        buildingId: 'showroom',
      });
      const next = {
        ...s,
        ...eventPatch,
        products: [newProduct, ...s.products],
        productResearches: (s.productResearches || []).map((r) =>
          r.id === researchId
            ? {
                ...r,
                stage: 'WINNING' as const,
                promotedProductId: prodId,
                updatedAt: now,
              }
            : r
        ),
        auditLogs: appendAuditEntry(s, {
          actionType: 'RESEARCH_PROMOTED_TO_CATALOG',
          entityType: 'RESEARCH',
          entityId: prodId,
          entityLabel: `${newProduct.sku} · ${newProduct.name}`,
          summary: `Riset ${research.name} dipromosikan ke katalog aktif (${formatIDR(newProduct.sellingPrice)})`,
          afterValue: newProduct.sku,
          timestamp: now,
        }),
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: 'Produk Masuk Katalog Aktif',
      description: `${newProduct.name} siap dijual di Produk & Harga serta Pesanan.`,
      variant: 'success',
    });
    return newProduct;
  },

  importResearchCsv: (csvText) => {
    const state = get();
    const existingNames = (state.supplierCandidates || [])
      .filter((c) => c.businessId === state.activeBusinessId)
      .map((c) => c.name);
    const parsed = parseResearchCsvImport(csvText, existingNames);
    const now = new Date().toISOString();
    const bizId = state.activeBusinessId;

    const newCandidates: SupplierCandidate[] = parsed.candidatesToCreate.map((c, idx) => ({
      ...c,
      id: `supcand-csv-${Date.now()}-${idx}`,
      businessId: bizId,
      createdAt: now,
      updatedAt: now,
    }));

    const candidateByName = new Map(
      [...(state.supplierCandidates || []), ...newCandidates].map((c) => [
        c.name.trim().toLowerCase(),
        c.id,
      ])
    );

    const newItems: ProductResearchItem[] = parsed.items.map((item, idx) => ({
      ...item,
      id: `res-csv-${Date.now()}-${idx}`,
      businessId: bizId,
      supplierQuotes: item.supplierQuotes.map((q) => ({
        ...q,
        supplierCandidateId:
          candidateByName.get(q.supplierName.trim().toLowerCase()) || q.supplierCandidateId,
      })),
      createdAt: now,
      updatedAt: now,
    }));

    if (newItems.length > 0 || newCandidates.length > 0) {
      set((s) => {
        const next = {
          ...s,
          productResearches: [...newItems, ...(s.productResearches || [])],
          supplierCandidates: [...newCandidates, ...(s.supplierCandidates || [])],
        };
        persistSlice(next);
        return next;
      });
    }

    get().pushToast({
      title: `Impor CSV Riset: ${newItems.length} Produk`,
      description: `${newCandidates.length} kandidat supplier baru ditambahkan${parsed.skippedRows ? `, ${parsed.skippedRows} baris dilewati` : ''}.`,
      variant: newItems.length > 0 ? 'success' : 'warning',
    });

    return {
      importedCount: newItems.length,
      candidatesCreated: newCandidates.length,
      skippedRows: parsed.skippedRows,
    };
  },

  importSupplierCandidates: (candidates) => {
    const state = get();
    const bizId = state.activeBusinessId;
    const now = new Date().toISOString();
    const existingKeys = new Set(
      (state.supplierCandidates || [])
        .filter((c) => c.businessId === bizId)
        .map((c) => `${c.name.trim().toLowerCase()}::${c.city.trim().toLowerCase()}`)
    );

    const toAdd: SupplierCandidate[] = [];
    let skippedDuplicates = 0;

    candidates.forEach((cand, idx) => {
      const key = `${cand.name.trim().toLowerCase()}::${cand.city.trim().toLowerCase()}`;
      if (!cand.name.trim() || existingKeys.has(key)) {
        skippedDuplicates += 1;
        return;
      }
      existingKeys.add(key);
      toAdd.push({
        ...cand,
        id: `supcand-gmap-${Date.now()}-${idx}`,
        businessId: bizId,
        createdAt: now,
        updatedAt: now,
      });
    });

    if (toAdd.length > 0) {
      set((s) => {
        const next = {
          ...s,
          supplierCandidates: [...toAdd, ...(s.supplierCandidates || [])],
        };
        persistSlice(next);
        return next;
      });
    }

    get().pushToast({
      title: `Impor Google Maps Scraper: ${toAdd.length} Kandidat`,
      description:
        skippedDuplicates > 0
          ? `${skippedDuplicates} duplikat dilewati otomatis.`
          : 'Kandidat supplier siap dicek skor tangan pertama & dihubungi via WhatsApp.',
      variant: toAdd.length > 0 ? 'success' : 'warning',
    });

    return {
      createdCount: toAdd.length,
      skippedDuplicates,
    };
  },

  mergeIncomingExtensionScrapes: (items, options = {}) => {
    if (!Array.isArray(items) || items.length === 0) {
      return { createdCount: 0, updatedCount: 0 };
    }
    let result = { createdCount: 0, updatedCount: 0 };
    set((s) => {
      const merged = mergeExtensionScrapeQueue(s.extensionScrapes || [], items);
      result = { createdCount: merged.createdCount, updatedCount: merged.updatedCount };
      const next = {
        ...s,
        extensionScrapes: merged.items,
      };
      persistSlice(next);
      return next;
    });

    if (!options.silent && (result.createdCount > 0 || result.updatedCount > 0)) {
      get().pushToast({
        title: `Inbox Scrape Marketplace: ${result.createdCount + result.updatedCount} Produk`,
        description: `${result.createdCount} produk baru masuk${result.updatedCount > 0 ? `, ${result.updatedCount} diperbarui detailnya` : ''}.`,
        variant: 'success',
      });
    }
    return result;
  },

  importExtensionJson: (rawPayload, transport = 'JSON_IMPORT') => {
    const bizId = get().activeBusinessId;
    const parsed = parseExtensionScrapeBatch(rawPayload, {
      businessId: bizId,
      transport,
    });
    if (parsed.items.length === 0) {
      get().pushToast({
        title: 'Tidak Ada Produk Valid',
        description: 'Pastikan format JSON berasal dari Chrome Extension Dropship OS (Shopee/Tokopedia/TikTok/Lazada/Blibli).',
        variant: 'warning',
      });
      return { createdCount: 0, updatedCount: 0, skippedCount: parsed.skippedCount };
    }
    const merged = get().mergeIncomingExtensionScrapes(parsed.items, { silent: false });
    return {
      ...merged,
      skippedCount: parsed.skippedCount,
    };
  },

  updateExtensionScrapeStatus: (id, patch) => {
    const now = new Date().toISOString();
    set((s) => {
      const next = {
        ...s,
        extensionScrapes: (s.extensionScrapes || []).map((item) =>
          item.id === id ? { ...item, ...patch, updatedAt: now } : item
        ),
      };
      persistSlice(next);
      return next;
    });
    if (typeof fetch !== 'undefined') {
      void apiFetch(`/api/research/extension-queue/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }).catch(() => {});
    }
  },

  deleteExtensionScrape: (id) => {
    set((s) => {
      const next = {
        ...s,
        extensionScrapes: (s.extensionScrapes || []).filter((item) => item.id !== id),
      };
      persistSlice(next);
      return next;
    });
    if (typeof fetch !== 'undefined') {
      void apiFetch(`/api/research/extension-queue/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
  },

  clearExtensionScrapes: (businessId) => {
    const targetBiz = businessId || get().activeBusinessId;
    set((s) => {
      const next = {
        ...s,
        extensionScrapes: (s.extensionScrapes || []).filter(
          (item) => item.businessId !== targetBiz
        ),
      };
      persistSlice(next);
      return next;
    });
    if (typeof fetch !== 'undefined') {
      void apiFetch(
        `/api/research/extension-queue?businessId=${encodeURIComponent(targetBiz)}`,
        { method: 'DELETE' }
      ).catch(() => {});
    }
    get().pushToast({
      title: 'Inbox Scrape Dibersihkan',
      variant: 'info',
    });
  },

  promoteExtensionScrapeToResearch: (scrapeId, options = {}) => {
    const state = get();
    const scrapeItem = (state.extensionScrapes || []).find((x) => x.id === scrapeId);
    if (!scrapeItem) return null;

    if (scrapeItem.promotedResearchId) {
      const existing = (state.productResearches || []).find(
        (r) => r.id === scrapeItem.promotedResearchId
      );
      if (existing) {
        get().pushToast({
          title: 'Sudah Ada di Pipeline Riset',
          description: `${existing.name} sudah dimasukkan sebelumnya.`,
          variant: 'info',
        });
        return existing;
      }
    }

    const bizResearchCount = (state.productResearches || []).filter(
      (r) => r.businessId === state.activeBusinessId
    ).length;

    const draft = convertScrapeItemToResearchInput(scrapeItem, {
      skuIndex: bizResearchCount,
      estimatedWholesaleCost: options.estimatedWholesaleCost,
    });
    const created = get().addProductResearch(draft);
    get().updateExtensionScrapeStatus(scrapeId, {
      status: 'PROMOTED_RESEARCH' as ExtensionScrapeStatus,
      promotedResearchId: created.id,
    });
    return created;
  },

  promoteExtensionScrapeToSupplier: (scrapeId) => {
    const state = get();
    const scrapeItem = (state.extensionScrapes || []).find((x) => x.id === scrapeId);
    if (!scrapeItem) return null;

    const targetShopName =
      scrapeItem.shopName || (scrapeItem.shopHandle ? `@${scrapeItem.shopHandle}` : '');
    if (!targetShopName) {
      get().pushToast({
        title: 'Nama Toko Asli Belum Terbaca',
        description:
          'Buka halaman detail produk di marketplace lalu pindai ulang dengan ekstensi agar nama toko asli tercatat.',
        variant: 'warning',
      });
      return null;
    }

    const existing = (state.supplierCandidates || []).find(
      (c) =>
        c.businessId === state.activeBusinessId &&
        c.name.trim().toLowerCase() === targetShopName.trim().toLowerCase() &&
        c.city.trim().toLowerCase() === scrapeItem.shopCity.trim().toLowerCase()
    );
    if (existing) {
      get().updateExtensionScrapeStatus(scrapeId, {
        promotedSupplierCandidateId: existing.id,
      });
      get().pushToast({
        title: 'Toko Sudah Ada di Kandidat Supplier',
        description: `${existing.name} (${existing.city})`,
        variant: 'info',
      });
      return existing;
    }

    const candInput = convertScrapeItemToSupplierCandidate(scrapeItem);
    const created = get().addSupplierCandidate(candInput);
    get().updateExtensionScrapeStatus(scrapeId, {
      promotedSupplierCandidateId: created.id,
    });
    return created;
  },
});
