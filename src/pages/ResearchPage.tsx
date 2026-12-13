import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  Compass,
  Edit3,
  ExternalLink,
  Eye,
  Factory,
  GitBranch,
  Globe,
  Lightbulb,
  MapPin,
  MessageCircle,
  PackagePlus,
  Plus,
  Puzzle,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import { apiFetch } from '../utils/apiAuthFetch';
import { parseAiJsonResponse } from '../utils/aiApiClient';
import {
  ChannelType,
  ExtensionMarketplaceChannel,
  ExtensionScrapeItem,
  ExtensionScrapePageType,
  ExtensionScrapeStatus,
  FirstHandChecklist,
  ProductResearchItem,
  ProductResearchStage,
  ResearchSupplierQuote,
  SampleTestVerdict,
  SupplierCandidate,
  SupplierSourcingSource,
  SupplierSourcingStage,
} from '../types/domain';
import {
  buildSupplierOutreachMessage,
  calculateFirstHandScore,
  DEFAULT_FIRST_HAND_CHECKLIST,
  evaluateProductResearchScore,
  FIRST_HAND_CHECKLIST_META,
  SupplierOutreachTemplateType,
} from '../utils/productResearch';
import { formatDateID, formatIDR, formatPercent } from '../utils/formatters';
import { getRolePermissions } from '../utils/rbac';
import {
  WhatsAppQuickLaunchContext,
  WhatsAppQuickModal,
} from '../components/communication/WhatsAppQuickModal';
import {
  Accordion,
  Button,
  EmptyState,
  Modal,
  SectionHeader,
  Surface,
} from '../components/ui/Primitives';
import { ChromeExtensionScraperModal } from '../components/research/ChromeExtensionScraperModal';
import { GosomMapsScraperModal } from '../components/research/GosomMapsScraperModal';
import { FormattedAiText } from '../components/common/FormattedAiText';
import {
  convertGosomLeadToCandidate,
  sanitizeExternalHttpUrl,
} from '../utils/gosomMapsImporter';
import { EXTENSION_SUPPORTED_MARKETPLACES } from '../utils/extensionScraper';
import { PROVEN_RESEARCH_INSIGHTS } from '../utils/beginnerPlaybook';

const RESEARCH_STAGE_META: Record<
  ProductResearchStage,
  { label: string; colorClass: string }
> = {
  IDEA: { label: 'Ide / Pantau', colorClass: 'text-slate-600 dark:text-slate-300' },
  MARGIN_CHECK: { label: 'Validasi Margin', colorClass: 'text-blue-600 dark:text-blue-400' },
  SAMPLE_TEST: { label: 'Uji Sample / Iklan', colorClass: 'text-amber-600 dark:text-amber-400' },
  WINNING: { label: 'Winning (Siap Jual)', colorClass: 'text-emerald-600 dark:text-emerald-400' },
  DROPPED: { label: 'Gugur / Arsip', colorClass: 'text-rose-600 dark:text-rose-400' },
};

const SUPPLIER_STAGE_META: Record<
  SupplierSourcingStage,
  { label: string; colorClass: string }
> = {
  LEAD: { label: 'Kandidat Baru', colorClass: 'text-slate-600 dark:text-slate-300' },
  CONTACTED: { label: 'Sudah Dihubungi', colorClass: 'text-blue-600 dark:text-blue-400' },
  SAMPLE_ORDERED: { label: 'Order Sample', colorClass: 'text-amber-600 dark:text-amber-400' },
  VERIFIED_FIRST_HAND: {
    label: 'Tangan Pertama Terverifikasi',
    colorClass: 'text-emerald-600 dark:text-emerald-400',
  },
  REJECTED: { label: 'Ditolak / Makelar', colorClass: 'text-rose-600 dark:text-rose-400' },
};

const SOURCING_SOURCES: SupplierSourcingSource[] = [
  'Sentra Industri Lokal',
  'Pabrik / Konveksi',
  'Distributor Utama',
  'Importir Langsung / 1688',
  'Marketplace Grosir',
  'Google Maps Scraper',
  'Referensi Komunitas',
];

const INDONESIAN_HUB_HINTS = [
  { city: 'Bandung', focus: 'Konveksi fesyen, tas kanvas, kriya kayu & dekorasi' },
  { city: 'Jakarta Barat', focus: 'Importir aksesori gadget, elektronik kecil, Mangga Dua & Jakbar' },
  { city: 'Solo', focus: 'Batik, tekstil, daster, produk rumah tangga kain' },
  { city: 'Surabaya', focus: 'Perabot rumah tangga plastik, dapur & distribusi Indonesia Timur' },
  { city: 'Tangerang', focus: 'Gudang logistik importir 1688, perlengkapan olahraga & otomotif' },
];

const SAMPLE_RESEARCH_CSV = `Nama Produk,Kategori,Harga Jual,Harga Modal,Berat(g),Terjual/Bln,Persaingan,Nama Supplier,Kota,WhatsApp
Dispenser Sabun Otomatis Sensor,Perlengkapan Kamar Mandi,119000,49000,380,450,LOW,Importir Homeware Tangerang,Tangerang,6281299001122
Kotak Sepatu Transparan Lipat (Set 3),Organiser Rumah,95000,42000,850,780,MEDIUM,Sentra Plastik Sidoarjo,Surabaya,6281334455662`;

export function ResearchPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const businesses = useAppStore((s) => s.businesses);
  const activeRole = useAppStore((s) => s.activeRole);
  const serverAiAvailable = useAppStore((s) => s.serverAiAvailable);
  const productResearches = useAppStore((s) => s.productResearches) || [];
  const supplierCandidates = useAppStore((s) => s.supplierCandidates) || [];
  const extensionScrapes = useAppStore((s) => s.extensionScrapes) || [];
  const addProductResearch = useAppStore((s) => s.addProductResearch);
  const updateProductResearch = useAppStore((s) => s.updateProductResearch);
  const updateResearchSampleTest = useAppStore((s) => s.updateResearchSampleTest);
  const deleteProductResearch = useAppStore((s) => s.deleteProductResearch);
  const setProductResearchAiAnalysis = useAppStore((s) => s.setProductResearchAiAnalysis);
  const addSupplierCandidate = useAppStore((s) => s.addSupplierCandidate);
  const updateSupplierCandidate = useAppStore((s) => s.updateSupplierCandidate);
  const deleteSupplierCandidate = useAppStore((s) => s.deleteSupplierCandidate);
  const promoteSupplierCandidateToActive = useAppStore((s) => s.promoteSupplierCandidateToActive);
  const promoteResearchToCatalog = useAppStore((s) => s.promoteResearchToCatalog);
  const importResearchCsv = useAppStore((s) => s.importResearchCsv);
  const importSupplierCandidates = useAppStore((s) => s.importSupplierCandidates);
  const importExtensionJson = useAppStore((s) => s.importExtensionJson);
  const promoteExtensionScrapeToResearch = useAppStore((s) => s.promoteExtensionScrapeToResearch);
  const promoteExtensionScrapeToSupplier = useAppStore((s) => s.promoteExtensionScrapeToSupplier);
  const updateExtensionScrapeStatus = useAppStore((s) => s.updateExtensionScrapeStatus);
  const deleteExtensionScrape = useAppStore((s) => s.deleteExtensionScrape);
  const clearExtensionScrapes = useAppStore((s) => s.clearExtensionScrapes);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setFlowchartMode = useAppStore((s) => s.setFlowchartMode);
  const pushToast = useAppStore((s) => s.pushToast);
  const uxMode = useAppStore((s) => s.uxMode);

  const perms = getRolePermissions(activeRole);
  const activeBiz = businesses.find((b) => b.id === activeBusinessId) || businesses[0];
  const businessName = activeBiz?.name || 'Dropship OS';

  const [activeTab, setActiveTab] = useState<'pipeline' | 'suppliers' | 'discovery' | 'extension-inbox'>('pipeline');
  const [showExtraTools, setShowExtraTools] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [researchStageFilter, setResearchStageFilter] = useState<'ALL' | ProductResearchStage>('ALL');
  const [supplierStageFilter, setSupplierStageFilter] = useState<'ALL' | SupplierSourcingStage>('ALL');
  const [supplierCityFilter, setSupplierCityFilter] = useState('ALL');
  const [extChannelFilter, setExtChannelFilter] = useState<'ALL' | ExtensionMarketplaceChannel>('ALL');
  const [extPageTypeFilter, setExtPageTypeFilter] = useState<'ALL' | ExtensionScrapePageType>('ALL');
  const [extStatusFilter, setExtStatusFilter] = useState<'ACTIVE' | ExtensionScrapeStatus | 'ALL'>('ACTIVE');
  const [extModalEstimateMap, setExtModalEstimateMap] = useState<Record<string, string>>({});

  // Product Research Modal states
  const [researchModalOpen, setResearchModalOpen] = useState(false);
  const [editingResearch, setEditingResearch] = useState<ProductResearchItem | null>(null);
  const [detailResearchId, setDetailResearchId] = useState<string | null>(null);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [gmapsModalOpen, setGmapsModalOpen] = useState(false);
  const [extensionModalOpen, setExtensionModalOpen] = useState(false);
  const [detailScrapeItem, setDetailScrapeItem] = useState<ExtensionScrapeItem | null>(null);
  const [csvText, setCsvText] = useState(SAMPLE_RESEARCH_CSV);

  // Product form fields
  const [rName, setRName] = useState('');
  const [rSkuDraft, setRSkuDraft] = useState('');
  const [rCategory, setRCategory] = useState('Perlengkapan Rumah');
  const [rChannel, setRChannel] = useState<ChannelType>('Shopee');
  const [rStage, setRStage] = useState<ProductResearchStage>('IDEA');
  const [rRefUrl, setRRefUrl] = useState('');
  const [rCompMin, setRCompMin] = useState(95000);
  const [rCompMax, setRCompMax] = useState(149000);
  const [rTargetPrice, setRTargetPrice] = useState(129000);
  const [rMonthlySales, setRMonthlySales] = useState(320);
  const [rCompetition, setRCompetition] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');
  const [rRepeat, setRRepeat] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');
  const [rWeight, setRWeight] = useState(450);
  const [rMpFee, setRMpFee] = useState(6.5);
  const [rShipSub, setRShipSub] = useState(5000);
  const [rAdCost, setRAdCost] = useState(12000);
  const [rCodRts, setRCodRts] = useState(7);
  const [rReviewNotes, setRReviewNotes] = useState('');
  const [rNotes, setRNotes] = useState('');
  const [rInitialCandidateId, setRInitialCandidateId] = useState('');
  const [rInitialQuoteName, setRInitialQuoteName] = useState('');
  const [rInitialQuoteCity, setRInitialQuoteCity] = useState('Bandung');
  const [rInitialWholesale, setRInitialWholesale] = useState(58000);

  // Add quote inside detail modal
  const [quoteCandidateId, setQuoteCandidateId] = useState('');
  const [quoteName, setQuoteName] = useState('');
  const [quoteCity, setQuoteCity] = useState('Bandung');
  const [quotePrice, setQuotePrice] = useState(55000);
  const [quoteMoq, setQuoteMoq] = useState(12);
  const [quoteShipping, setQuoteShipping] = useState(11000);
  const [quoteLeadHours, setQuoteLeadHours] = useState(18);
  const [quoteNotes, setQuoteNotes] = useState('');

  // Sample Testing Gate form inside detail modal
  const [samplePackaging, setSamplePackaging] = useState(4);
  const [samplePhotoMatch, setSamplePhotoMatch] = useState(4);
  const [sampleSpeedHours, setSampleSpeedHours] = useState(24);
  const [sampleDefect, setSampleDefect] = useState(false);
  const [sampleVerdict, setSampleVerdict] = useState<SampleTestVerdict>('LOLOS_UJI');
  const [sampleNotes, setSampleNotes] = useState('');

  const openResearchDetailModal = (item: ProductResearchItem) => {
    setDetailResearchId(item.id);
    const log = item.sampleTestLog;
    setSamplePackaging(log?.packagingScore ?? 4);
    setSamplePhotoMatch(log?.photoMatchScore ?? 4);
    setSampleSpeedHours(log?.shippingSpeedHours ?? 24);
    setSampleDefect(log?.defectFound ?? false);
    setSampleVerdict(log?.verdict ?? 'LOLOS_UJI');
    setSampleNotes(log?.notes ?? '');
  };

  // Supplier Candidate Modal states
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingCandidate, setEditingCandidate] = useState<SupplierCandidate | null>(null);
  const [checklistCandidateId, setChecklistCandidateId] = useState<string | null>(null);

  const [sName, setSName] = useState('');
  const [sBizName, setSBizName] = useState('');
  const [sContact, setSContact] = useState('');
  const [sWhatsapp, setSWhatsapp] = useState('62812');
  const [sCity, setSCity] = useState('Bandung');
  const [sCategory, setSCategory] = useState('Perlengkapan Rumah');
  const [sSource, setSSource] = useState<SupplierSourcingSource>('Sentra Industri Lokal');
  const [sStage, setSStage] = useState<SupplierSourcingStage>('LEAD');
  const [sMoq, setSMoq] = useState(12);
  const [sPriceNote, setSPriceNote] = useState('');
  const [sLeadHours, setSLeadHours] = useState(18);
  const [sNotes, setSNotes] = useState('');

  // WhatsApp Quick Launch
  const [waModalCtx, setWaModalCtx] = useState<WhatsAppQuickLaunchContext | null>(null);
  const [outreachCandidate, setOutreachCandidate] = useState<SupplierCandidate | null>(null);
  const [outreachProductHint, setOutreachProductHint] = useState('');

  // AI States
  const [aiAnalyzingId, setAiAnalyzingId] = useState<string | null>(null);
  const [aiErrorText, setAiErrorText] = useState<string | null>(null);
  const [trendNiche, setTrendNiche] = useState('Perlengkapan Dapur & Organiser Rumah Minimalis');
  const [trendMarketplace, setTrendMarketplace] = useState('Shopee & TikTok Shop');
  const [trendMaxModal, setTrendMaxModal] = useState(75000);
  const [trendFocus, setTrendFocus] = useState<'PRODUCT_TRENDS' | 'SUPPLIER_HUBS'>('PRODUCT_TRENDS');
  const [trendLoading, setTrendLoading] = useState(false);
  const [trendResult, setTrendResult] = useState<{
    markdown: string;
    groundingSources: Array<{ title: string; uri: string }>;
    generatedAt: string;
  } | null>(null);
  const [trendError, setTrendError] = useState<string | null>(null);

  const bizResearches = useMemo(
    () => productResearches.filter((r) => r.businessId === activeBusinessId),
    [productResearches, activeBusinessId]
  );

  const bizCandidates = useMemo(
    () => supplierCandidates.filter((c) => c.businessId === activeBusinessId),
    [supplierCandidates, activeBusinessId]
  );

  const bizExtensionScrapes = useMemo(
    () => extensionScrapes.filter((x) => x.businessId === activeBusinessId),
    [extensionScrapes, activeBusinessId]
  );

  const newExtensionScrapesCount = useMemo(
    () => bizExtensionScrapes.filter((x) => x.status === 'NEW').length,
    [bizExtensionScrapes]
  );

  const filteredExtensionScrapes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bizExtensionScrapes.filter((item) => {
      if (extChannelFilter !== 'ALL' && item.channel !== extChannelFilter) return false;
      if (extPageTypeFilter !== 'ALL' && item.pageType !== extPageTypeFilter) return false;
      if (extStatusFilter === 'ACTIVE' && item.status === 'DISMISSED') return false;
      if (
        extStatusFilter !== 'ALL' &&
        extStatusFilter !== 'ACTIVE' &&
        item.status !== extStatusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.shopName.toLowerCase().includes(q) ||
        item.shopCity.toLowerCase().includes(q)
      );
    });
  }, [
    bizExtensionScrapes,
    extChannelFilter,
    extPageTypeFilter,
    extStatusFilter,
    searchQuery,
  ]);

  const detailResearch = useMemo(
    () => bizResearches.find((r) => r.id === detailResearchId) || null,
    [bizResearches, detailResearchId]
  );

  const checklistCandidate = useMemo(
    () => bizCandidates.find((c) => c.id === checklistCandidateId) || null,
    [bizCandidates, checklistCandidateId]
  );

  const candidateCities = useMemo(
    () => Array.from(new Set(bizCandidates.map((c) => c.city).filter(Boolean))).sort(),
    [bizCandidates]
  );

  const researchEvaluations = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateProductResearchScore>>();
    for (const item of bizResearches) {
      map.set(item.id, evaluateProductResearchScore(item));
    }
    return map;
  }, [bizResearches]);

  const kpis = useMemo(() => {
    let winningCount = 0;
    let promotedCount = 0;
    let marginSum = 0;
    let marginItems = 0;

    for (const item of bizResearches) {
      const ev = researchEvaluations.get(item.id);
      if (ev && ev.verdict === 'WINNING_POTENTIAL') winningCount += 1;
      if (item.promotedProductId) promotedCount += 1;
      if (ev && item.stage !== 'DROPPED') {
        marginSum += ev.netMarginPercent;
        marginItems += 1;
      }
    }

    const verifiedSuppliers = bizCandidates.filter((c) => {
      const score = calculateFirstHandScore(c.checklist);
      return c.stage === 'VERIFIED_FIRST_HAND' || score.verdict === 'TANGAN_PERTAMA_KUAT';
    }).length;

    return {
      totalResearches: bizResearches.length,
      winningCount,
      promotedCount,
      avgNetMargin: marginItems > 0 ? Number((marginSum / marginItems).toFixed(1)) : 0,
      verifiedSuppliers,
      totalCandidates: bizCandidates.length,
    };
  }, [bizResearches, bizCandidates, researchEvaluations]);

  const filteredResearches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bizResearches.filter((r) => {
      if (researchStageFilter !== 'ALL' && r.stage !== researchStageFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.skuDraft.toLowerCase().includes(q)
      );
    });
  }, [bizResearches, researchStageFilter, searchQuery]);

  const filteredCandidates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bizCandidates.filter((c) => {
      if (supplierStageFilter !== 'ALL' && c.stage !== supplierStageFilter) return false;
      if (supplierCityFilter !== 'ALL' && c.city !== supplierCityFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.contactPerson.toLowerCase().includes(q)
      );
    });
  }, [bizCandidates, supplierStageFilter, supplierCityFilter, searchQuery]);

  const openCreateResearch = (prefillName = '') => {
    setEditingResearch(null);
    setRName(prefillName);
    setRSkuDraft(`RES-${String(bizResearches.length + 1).padStart(3, '0')}`);
    setRCategory('Perlengkapan Rumah');
    setRChannel('Shopee');
    setRStage('IDEA');
    setRRefUrl('');
    setRCompMin(95000);
    setRCompMax(149000);
    setRTargetPrice(129000);
    setRMonthlySales(300);
    setRCompetition('MEDIUM');
    setRRepeat('MEDIUM');
    setRWeight(450);
    setRMpFee(6.5);
    setRShipSub(5000);
    setRAdCost(12000);
    setRCodRts(7);
    setRReviewNotes('');
    setRNotes('');
    setRInitialCandidateId(bizCandidates[0]?.id || '');
    setRInitialQuoteName(bizCandidates[0]?.name || '');
    setRInitialQuoteCity(bizCandidates[0]?.city || 'Bandung');
    setRInitialWholesale(58000);
    setResearchModalOpen(true);
  };

  const openEditResearch = (item: ProductResearchItem) => {
    setEditingResearch(item);
    setRName(item.name);
    setRSkuDraft(item.skuDraft);
    setRCategory(item.category);
    setRChannel(item.targetChannel);
    setRStage(item.stage);
    setRRefUrl(item.referenceUrl || '');
    setRCompMin(item.competitorMinPrice);
    setRCompMax(item.competitorMaxPrice);
    setRTargetPrice(item.targetSellingPrice);
    setRMonthlySales(item.estimatedMonthlySales);
    setRCompetition(item.competitionLevel);
    setRRepeat(item.repeatOrderPotential);
    setRWeight(item.weightGrams);
    setRMpFee(item.marketplaceFeePercent);
    setRShipSub(item.shippingSubsidy);
    setRAdCost(item.estimatedAdCostPerUnit);
    setRCodRts(item.estimatedCodRtsPercent);
    setRReviewNotes(item.competitorReviewNotes);
    setRNotes(item.notes);
    setResearchModalOpen(true);
  };

  const handleSaveResearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rName.trim()) return;

    if (editingResearch) {
      updateProductResearch(editingResearch.id, {
        name: rName.trim(),
        skuDraft: rSkuDraft.trim() || editingResearch.skuDraft,
        category: rCategory.trim() || 'Umum',
        targetChannel: rChannel,
        stage: rStage,
        referenceUrl: rRefUrl.trim() || undefined,
        competitorMinPrice: Number(rCompMin) || 0,
        competitorMaxPrice: Number(rCompMax) || 0,
        targetSellingPrice: Number(rTargetPrice) || 0,
        estimatedMonthlySales: Number(rMonthlySales) || 0,
        competitionLevel: rCompetition,
        repeatOrderPotential: rRepeat,
        weightGrams: Number(rWeight) || 400,
        marketplaceFeePercent: Number(rMpFee) || 0,
        shippingSubsidy: Number(rShipSub) || 0,
        estimatedAdCostPerUnit: Number(rAdCost) || 0,
        estimatedCodRtsPercent: Number(rCodRts) || 0,
        competitorReviewNotes: rReviewNotes.trim(),
        notes: rNotes.trim(),
      });
    } else {
      const selectedCand = bizCandidates.find((c) => c.id === rInitialCandidateId);
      const quoteNameFinal = selectedCand?.name || rInitialQuoteName.trim();
      const quoteId = `rq-${Date.now()}`;
      const initialQuotes: ResearchSupplierQuote[] =
        quoteNameFinal && Number(rInitialWholesale) > 0
          ? [
              {
                id: quoteId,
                supplierCandidateId: selectedCand?.id,
                supplierName: quoteNameFinal,
                city: selectedCand?.city || rInitialQuoteCity || 'Jakarta',
                originCityId: selectedCand?.originCityId,
                wholesalePrice: Number(rInitialWholesale) || 0,
                moqUnits: selectedCand?.moqUnits || 12,
                estimatedShippingToBuyer: 11000,
                leadTimeHours: selectedCand?.avgLeadTimeHours || 18,
                isFirstHandVerified:
                  selectedCand?.stage === 'VERIFIED_FIRST_HAND' ||
                  (selectedCand
                    ? calculateFirstHandScore(selectedCand.checklist).verdict ===
                      'TANGAN_PERTAMA_KUAT'
                    : false),
                notes: 'Penawaran awal riset',
              },
            ]
          : [];

      const created = addProductResearch({
        name: rName.trim(),
        skuDraft: rSkuDraft.trim() || `RES-${String(bizResearches.length + 1).padStart(3, '0')}`,
        category: rCategory.trim() || 'Umum',
        stage: rStage,
        targetChannel: rChannel,
        referenceUrl: rRefUrl.trim() || undefined,
        competitorMinPrice: Number(rCompMin) || 0,
        competitorMaxPrice: Number(rCompMax) || 0,
        targetSellingPrice: Number(rTargetPrice) || 0,
        estimatedMonthlySales: Number(rMonthlySales) || 0,
        competitionLevel: rCompetition,
        repeatOrderPotential: rRepeat,
        weightGrams: Number(rWeight) || 400,
        marketplaceFeePercent: Number(rMpFee) || 0,
        shippingSubsidy: Number(rShipSub) || 0,
        estimatedAdCostPerUnit: Number(rAdCost) || 0,
        estimatedCodRtsPercent: Number(rCodRts) || 0,
        supplierQuotes: initialQuotes,
        selectedQuoteId: initialQuotes[0]?.id,
        competitorReviewNotes: rReviewNotes.trim(),
        notes: rNotes.trim(),
      });
      setDetailResearchId(created.id);
    }
    setResearchModalOpen(false);
  };

  const handleAddQuoteToDetail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailResearch) return;
    const cand = bizCandidates.find((c) => c.id === quoteCandidateId);
    const finalName = cand?.name || quoteName.trim();
    if (!finalName || Number(quotePrice) <= 0) return;

    const newQuote: ResearchSupplierQuote = {
      id: `rq-${Date.now()}`,
      supplierCandidateId: cand?.id,
      supplierName: finalName,
      city: cand?.city || quoteCity.trim() || 'Jakarta',
      originCityId: cand?.originCityId,
      wholesalePrice: Number(quotePrice),
      moqUnits: Number(quoteMoq) || 1,
      estimatedShippingToBuyer: Number(quoteShipping) || 0,
      leadTimeHours: Number(quoteLeadHours) || 24,
      isFirstHandVerified: cand
        ? cand.stage === 'VERIFIED_FIRST_HAND' ||
          calculateFirstHandScore(cand.checklist).verdict === 'TANGAN_PERTAMA_KUAT'
        : false,
      notes: quoteNotes.trim() || undefined,
    };

    updateProductResearch(detailResearch.id, {
      supplierQuotes: [...detailResearch.supplierQuotes, newQuote],
      selectedQuoteId: detailResearch.selectedQuoteId || newQuote.id,
    });
    setQuoteName('');
    setQuoteNotes('');
  };

  const openCreateCandidate = (prefillCity = 'Bandung') => {
    setEditingCandidate(null);
    setSName('');
    setSBizName('');
    setSContact('');
    setSWhatsapp('62812');
    setSCity(prefillCity);
    setSCategory('Perlengkapan Rumah');
    setSSource('Sentra Industri Lokal');
    setSStage('LEAD');
    setSMoq(12);
    setSPriceNote('');
    setSLeadHours(18);
    setSNotes('');
    setSupplierModalOpen(true);
  };

  const openEditCandidate = (c: SupplierCandidate) => {
    setEditingCandidate(c);
    setSName(c.name);
    setSBizName(c.businessName);
    setSContact(c.contactPerson);
    setSWhatsapp(c.whatsapp);
    setSCity(c.city);
    setSCategory(c.category);
    setSSource(c.sourcingSource);
    setSStage(c.stage);
    setSMoq(c.moqUnits);
    setSPriceNote(c.wholesalePriceNote);
    setSLeadHours(c.avgLeadTimeHours);
    setSNotes(c.notes);
    setSupplierModalOpen(true);
  };

  const handleSaveCandidate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim()) return;

    if (editingCandidate) {
      updateSupplierCandidate(editingCandidate.id, {
        name: sName.trim(),
        businessName: sBizName.trim() || sName.trim(),
        contactPerson: sContact.trim() || 'Admin Gudang',
        whatsapp: sWhatsapp.trim(),
        city: sCity.trim() || 'Jakarta',
        category: sCategory.trim() || 'Umum',
        sourcingSource: sSource,
        stage: sStage,
        moqUnits: Number(sMoq) || 1,
        wholesalePriceNote: sPriceNote.trim(),
        avgLeadTimeHours: Number(sLeadHours) || 24,
        notes: sNotes.trim(),
      });
    } else {
      addSupplierCandidate({
        name: sName.trim(),
        businessName: sBizName.trim() || sName.trim(),
        contactPerson: sContact.trim() || 'Admin Gudang',
        whatsapp: sWhatsapp.trim(),
        city: sCity.trim() || 'Jakarta',
        category: sCategory.trim() || 'Umum',
        sourcingSource: sSource,
        stage: sStage,
        moqUnits: Number(sMoq) || 1,
        wholesalePriceNote: sPriceNote.trim(),
        avgLeadTimeHours: Number(sLeadHours) || 24,
        checklist: {
          ...DEFAULT_FIRST_HAND_CHECKLIST,
          locatedInProductionHub: INDONESIAN_HUB_HINTS.some((h) =>
            sCity.toLowerCase().includes(h.city.toLowerCase())
          ),
        },
        notes: sNotes.trim(),
      });
    }
    setSupplierModalOpen(false);
  };

  const handleToggleChecklistKey = (
    candidate: SupplierCandidate,
    key: keyof FirstHandChecklist
  ) => {
    const updatedChecklist: FirstHandChecklist = {
      ...candidate.checklist,
      [key]: !candidate.checklist[key],
    };
    const score = calculateFirstHandScore(updatedChecklist);
    const nextStage: SupplierSourcingStage =
      score.verdict === 'TANGAN_PERTAMA_KUAT' && candidate.stage !== 'REJECTED'
        ? 'VERIFIED_FIRST_HAND'
        : candidate.stage;
    updateSupplierCandidate(candidate.id, {
      checklist: updatedChecklist,
      stage: nextStage,
    });
  };

  const launchSupplierOutreach = (
    candidate: SupplierCandidate,
    template: SupplierOutreachTemplateType
  ) => {
    const message = buildSupplierOutreachMessage({
      template,
      businessName,
      candidate,
      productName: outreachProductHint.trim() || undefined,
    });
    updateSupplierCandidate(candidate.id, {
      stage: candidate.stage === 'LEAD' ? 'CONTACTED' : candidate.stage,
      lastContactedAt: new Date().toISOString(),
    });
    setOutreachCandidate(null);
    setWaModalCtx({
      partyType: 'SUPPLIER',
      partyId: candidate.id,
      partyName: `${candidate.name} (${candidate.city})`,
      phone: candidate.whatsapp,
      intent: template === 'ORDER_SAMPLE' ? 'KIRIM_PO' : 'TANYA_STOK',
      initialMessage: message,
    });
  };

  const handleRunProductAiAnalysis = async (item: ProductResearchItem) => {
    setAiAnalyzingId(item.id);
    setAiErrorText(null);
    const evalRes = researchEvaluations.get(item.id);
    try {
      const resp = await apiFetch('/api/ai/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName: item.name,
          category: item.category,
          targetChannel: item.targetChannel,
          competitorMinPrice: item.competitorMinPrice,
          competitorMaxPrice: item.competitorMaxPrice,
          targetSellingPrice: item.targetSellingPrice,
          wholesaleCost: evalRes?.wholesaleCost || 0,
          weightGrams: item.weightGrams,
          competitorReviewNotes: item.competitorReviewNotes,
        }),
      });
      const json = await parseAiJsonResponse<{
        analyzedAt?: string;
        marketDemandSummary?: string;
        targetAudience?: string;
        painPoints?: string[];
        winningAngles?: string[];
        riskWarnings?: string[];
        suggestedSellingPrice?: number;
        suggestedBundlingIdea?: string;
      }>(resp, 'Gagal menjalankan analisis AI riset.');
      setProductResearchAiAnalysis(item.id, {
        analyzedAt: json.analyzedAt || new Date().toISOString(),
        source: 'gemini',
        marketDemandSummary: json.marketDemandSummary || '',
        targetAudience: json.targetAudience || '',
        painPoints: Array.isArray(json.painPoints) ? json.painPoints : [],
        winningAngles: Array.isArray(json.winningAngles) ? json.winningAngles : [],
        riskWarnings: Array.isArray(json.riskWarnings) ? json.riskWarnings : [],
        suggestedSellingPrice: Number(json.suggestedSellingPrice) || item.targetSellingPrice,
        suggestedBundlingIdea: json.suggestedBundlingIdea || '',
      });
      pushToast({
        title: 'Analisis AI Riset Selesai',
        description: `Insight untuk ${item.name} berhasil disimpan.`,
        variant: 'success',
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menghubungi layanan Gemini AI.';
      setAiErrorText(msg);
      pushToast({
        title: 'Analisis AI Belum Tersedia',
        description: msg,
        variant: 'warning',
      });
    } finally {
      setAiAnalyzingId(null);
    }
  };

  const handleRunTrendDiscovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trendNiche.trim() || trendLoading) return;
    setTrendLoading(true);
    setTrendError(null);
    try {
      const resp = await apiFetch('/api/ai/research-trends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          niche: trendNiche.trim(),
          targetMarketplace: trendMarketplace,
          maxModalIdr: Number(trendMaxModal) || 75000,
          focusMode: trendFocus,
        }),
      });
      const json = await parseAiJsonResponse<{
        markdown?: string;
        groundingSources?: Array<{ uri: string; title: string }>;
        generatedAt?: string;
      }>(resp, 'Gagal mengambil riset tren AI.');
      setTrendResult({
        markdown: json.markdown || '',
        groundingSources: Array.isArray(json.groundingSources) ? json.groundingSources : [],
        generatedAt: json.generatedAt || new Date().toISOString(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan AI Radar Tren.';
      setTrendError(msg);
      pushToast({
        title: 'AI Radar Tren Belum Tersedia',
        description: msg,
        variant: 'warning',
      });
    } finally {
      setTrendLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Riset Produk & Supplier"
        subtitle="Bandingkan harga modal supplier, cek margin bersih, dan masukkan produk terbaik ke katalog."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {(uxMode === 'advanced' || showExtraTools) && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setFlowchartMode('growth');
                    setActivePage('process-flowchart');
                  }}
                >
                  <GitBranch className="w-3.5 h-3.5 text-blue-500" />
                  Diagram Alir
                </Button>
                {perms.canEditProductsAndPricing && (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => setExtensionModalOpen(true)}>
                      <Puzzle className="w-3.5 h-3.5 text-blue-500" />
                      Chrome Extension
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setGmapsModalOpen(true)}>
                      <MapPin className="w-3.5 h-3.5 text-emerald-500" />
                      Cari via Maps Scraper
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setCsvImportOpen(true)}>
                      <Upload className="w-3.5 h-3.5" />
                      Impor CSV Riset
                    </Button>
                  </>
                )}
              </>
            )}
            {uxMode === 'simple' && (
              <Button
                variant="secondary"
                size="sm"
                aria-expanded={showExtraTools}
                onClick={() => setShowExtraTools((v) => !v)}
              >
                <span>{showExtraTools ? 'Tutup Alat' : 'Alat Impor & Riset'}</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showExtraTools ? 'rotate-180' : ''}`} />
              </Button>
            )}
            {perms.canEditProductsAndPricing && (
              <>
                <Button variant="secondary" size="sm" onClick={() => openCreateCandidate()}>
                  <Factory className="w-3.5 h-3.5" />
                  + Kandidat Supplier
                </Button>
                <Button size="sm" onClick={() => openCreateResearch()}>
                  <Plus className="w-3.5 h-3.5" />
                  + Kandidat Produk
                </Button>
              </>
            )}
          </div>
        }
      />

      {/* Ringkasan KPI Riset */}
      <Accordion
        key={`research-kpi-${uxMode}`}
        defaultOpen={uxMode === 'advanced'}
        title="Ringkasan Pipeline Riset & Supplier"
        meta={`${kpis.totalResearches} kandidat · ${kpis.winningCount} winning · ${kpis.verifiedSuppliers}/${kpis.totalCandidates} supplier terverifikasi`}
      >
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Surface className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Kandidat Riset Produk</p>
          <p className="text-2xl font-display font-bold mt-1 tabular-nums text-slate-900 dark:text-white">
            {kpis.totalResearches}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {kpis.promotedCount} sudah masuk katalog aktif
          </p>
        </Surface>

        <Surface className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Potensi Winning (Skor ≥ 72)</p>
          <p className="text-2xl font-display font-bold mt-1 tabular-nums text-emerald-600 dark:text-emerald-400">
            {kpis.winningCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Margin sehat & siap uji scale iklan
          </p>
        </Surface>

        <Surface className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Rata-rata Margin Bersih</p>
          <p className="text-2xl font-display font-bold mt-1 tabular-nums text-blue-600 dark:text-blue-400">
            {formatPercent(kpis.avgNetMargin)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Setelah fee MP, iklan & cadangan retur COD
          </p>
        </Surface>

        <Surface className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Supplier Tangan Pertama</p>
          <p className="text-2xl font-display font-bold mt-1 tabular-nums text-slate-900 dark:text-white">
            {kpis.verifiedSuppliers}{' '}
            <span className="text-sm font-normal text-slate-400">/ {kpis.totalCandidates}</span>
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Lolos verifikasi ceklis pabrik/gudang utama
          </p>
        </Surface>
      </div>
      </Accordion>

      {/* Sub-Navigation Tabs + Search */}
      <Surface className="p-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('pipeline')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'pipeline'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            1. Pipeline Riset Produk ({bizResearches.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('suppliers')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'suppliers'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            2. Supplier Tangan Pertama ({bizCandidates.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('discovery')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'discovery'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            3. AI Radar Tren & Sentra
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('extension-inbox')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'extension-inbox'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Puzzle className="w-3.5 h-3.5" />
            4. Inbox Scrape Extension ({newExtensionScrapesCount > 0 ? `${newExtensionScrapesCount} baru` : bizExtensionScrapes.length})
          </button>
        </div>

        {activeTab !== 'discovery' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeTab === 'pipeline'
                    ? 'Cari nama produk, SKU, kategori...'
                    : activeTab === 'extension-inbox'
                      ? 'Cari judul produk, toko, kota...'
                      : 'Cari nama supplier, kota, kategori...'
                }
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-60 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {activeTab === 'pipeline' ? (
              <select
                value={researchStageFilter}
                onChange={(e) =>
                  setResearchStageFilter(e.target.value as 'ALL' | ProductResearchStage)
                }
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
              >
                <option value="ALL">Semua Tahap Riset</option>
                {Object.entries(RESEARCH_STAGE_META).map(([k, meta]) => (
                  <option key={k} value={k}>
                    {meta.label}
                  </option>
                ))}
              </select>
            ) : activeTab === 'extension-inbox' ? (
              <>
                <select
                  value={extChannelFilter}
                  onChange={(e) =>
                    setExtChannelFilter(e.target.value as 'ALL' | ExtensionMarketplaceChannel)
                  }
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                >
                  <option value="ALL">Semua Marketplace</option>
                  {EXTENSION_SUPPORTED_MARKETPLACES.map((mp) => (
                    <option key={mp} value={mp}>
                      {mp}
                    </option>
                  ))}
                </select>
                <select
                  value={extPageTypeFilter}
                  onChange={(e) =>
                    setExtPageTypeFilter(e.target.value as 'ALL' | ExtensionScrapePageType)
                  }
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                >
                  <option value="ALL">Semua Sumber Halaman</option>
                  <option value="search">Halaman Pencarian</option>
                  <option value="detail">Halaman Detail Produk</option>
                </select>
                <select
                  value={extStatusFilter}
                  onChange={(e) =>
                    setExtStatusFilter(
                      e.target.value as 'ACTIVE' | ExtensionScrapeStatus | 'ALL'
                    )
                  }
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                >
                  <option value="ACTIVE">Antrean Aktif</option>
                  <option value="NEW">Belum Diproses</option>
                  <option value="PROMOTED_RESEARCH">Sudah di Pipeline</option>
                  <option value="DISMISSED">Diabaikan</option>
                  <option value="ALL">Semua Status</option>
                </select>
              </>
            ) : (
              <>
                <select
                  value={supplierStageFilter}
                  onChange={(e) =>
                    setSupplierStageFilter(e.target.value as 'ALL' | SupplierSourcingStage)
                  }
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                >
                  <option value="ALL">Semua Status Sourcing</option>
                  {Object.entries(SUPPLIER_STAGE_META).map(([k, meta]) => (
                    <option key={k} value={k}>
                      {meta.label}
                    </option>
                  ))}
                </select>
                <select
                  value={supplierCityFilter}
                  onChange={(e) => setSupplierCityFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                >
                  <option value="ALL">Semua Kota Hub</option>
                  {candidateCities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        )}
      </Surface>

      {/* TAB 1: PRODUCT RESEARCH PIPELINE */}
      {activeTab === 'pipeline' && (
        <div className="space-y-4">
          <Accordion
            defaultOpen={bizResearches.length === 0}
            title="Cara Ambil Data Produk (Otomatis Chrome Extension, Impor CSV/JSON, &amp; Manual)"
            meta="3 jalur sumber data eksternal"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col justify-between gap-2.5">
                <div className="space-y-1">
                  <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                    1. Otomatis · Chrome Extension
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Pasang ekstensi dari folder <code>chrome-extension</code>, buka Shopee, Tokopedia, TikTok Shop, Lazada, atau Blibli, lalu klik <strong>+ Dropship OS</strong> untuk menarik harga, terjual, varian, dan toko asli ke Inbox Scrape.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setExtensionModalOpen(true)}
                  >
                    <Puzzle className="w-3.5 h-3.5 text-blue-500" />
                    Pasang &amp; Pairing
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setActiveTab('extension-inbox')}
                  >
                    Buka Inbox Scrape
                  </Button>
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col justify-between gap-2.5">
                <div className="space-y-1">
                  <div className="font-semibold text-blue-600 dark:text-blue-400">
                    2. Semi-Otomatis · Impor CSV / JSON
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Tempel CSV hasil ekspor Excel/Google Sheets/tools riset eksternal untuk langsung dihitung Skor Winning &amp; Laba Bersihnya, atau impor JSON salinan dari popup ekstensi.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {perms.canEditProductsAndPricing && (
                    <Button size="sm" variant="secondary" onClick={() => setCsvImportOpen(true)}>
                      <Upload className="w-3.5 h-3.5" />
                      Impor CSV Riset
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setExtensionModalOpen(true)}
                  >
                    Impor JSON Ekstensi
                  </Button>
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col justify-between gap-2.5">
                <div className="space-y-1">
                  <div className="font-semibold text-amber-600 dark:text-amber-400">
                    3. AI Radar Tren &amp; Input Manual
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Cari peluang produk berbasis Google Search lewat AI Radar Tren, atau catat manual harga kompetitor &amp; ulasan negatif dari marketplace.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setActiveTab('discovery')}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                    AI Radar Tren
                  </Button>
                  {perms.canEditProductsAndPricing && (
                    <Button size="sm" variant="ghost" onClick={() => openCreateResearch()}>
                      <Plus className="w-3.5 h-3.5" />
                      Input Manual
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </Accordion>

          <Accordion
            defaultOpen={false}
            title="Insight Teruji: 4 Metode Mencari &amp; Mengumpulkan Data Produk Winning di Pasar"
            meta="Review Mining · Demand Velocity · Search Intent · Market Audit"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {PROVEN_RESEARCH_INSIGHTS[0].methods.map((method) => (
                <div
                  key={method.id}
                  className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-slate-900 dark:text-white leading-snug">
                      {method.title}
                    </div>
                    <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[10px] font-semibold shrink-0">
                      {method.badge}
                    </span>
                  </div>
                  <ol className="space-y-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                    {method.howToFind.map((stepText, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="font-mono text-[10px] font-semibold text-blue-600 dark:text-blue-400 mt-0.5 shrink-0">
                          0{idx + 1}.
                        </span>
                        <span>{stepText}</span>
                      </li>
                    ))}
                  </ol>
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                    <span>{method.decisionRule}</span>
                  </div>
                </div>
              ))}
            </div>
          </Accordion>

          {filteredResearches.length === 0 ? (
            <Surface className="p-8">
              <EmptyState
                icon={<TrendingUp className="w-6 h-6 text-blue-500" />}
                title="Belum ada kandidat produk riset di filter ini"
                description="Ambil produk otomatis via Chrome Extension dari 5 marketplace, impor CSV/JSON hasil riset luar, telusuri AI Radar Tren, atau catat manual."
                action={
                  perms.canEditProductsAndPricing ? (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setExtensionModalOpen(true)}
                      >
                        <Puzzle className="w-3.5 h-3.5 text-blue-500" />
                        Chrome Extension
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => setCsvImportOpen(true)}>
                        <Upload className="w-3.5 h-3.5" />
                        Impor CSV
                      </Button>
                      <Button size="sm" onClick={() => openCreateResearch()}>
                        <Plus className="w-3.5 h-3.5" />
                        Tambah Kandidat Produk
                      </Button>
                    </div>
                  ) : undefined
                }
              />
            </Surface>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {filteredResearches.map((item) => {
                const evalRes = researchEvaluations.get(item.id)!;
                const stageMeta = RESEARCH_STAGE_META[item.stage];
                const scoreColor =
                  evalRes.verdict === 'WINNING_POTENTIAL'
                    ? 'text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
                    : evalRes.verdict === 'LAYAK_TES'
                      ? 'text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/10'
                      : 'text-rose-600 dark:text-rose-400 border-rose-500/30 bg-rose-500/10';

                return (
                  <Surface key={item.id} className="p-4 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      {/* Header */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {item.name}
                            </h3>
                            <span className="text-[11px] font-mono text-slate-400">
                              {item.skuDraft}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {item.category} · Target {item.targetChannel} · ~{item.estimatedMonthlySales}{' '}
                            terjual/bln · {item.weightGrams}g
                          </p>
                        </div>

                        <div className={`px-2.5 py-1 rounded-lg border text-right shrink-0 ${scoreColor}`}>
                          <div className="text-xs font-bold tabular-nums">
                            Skor {evalRes.winningScore}/100
                          </div>
                          <div className="text-[10px]">{evalRes.verdictLabel}</div>
                        </div>
                      </div>

                      {/* Economics Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
                        <div>
                          <div className="text-[11px] text-slate-500">Target Jual</div>
                          <div className="text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatIDR(item.targetSellingPrice)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Modal Supplier</div>
                          <div className="text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {evalRes.wholesaleCost > 0 ? formatIDR(evalRes.wholesaleCost) : 'Belum ada'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Laba Bersih Est.</div>
                          <div
                            className={`text-xs font-bold tabular-nums ${
                              evalRes.netProfitPerUnit > 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {formatIDR(evalRes.netProfitPerUnit)} ({formatPercent(evalRes.netMarginPercent)})
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Break-even CPA</div>
                          <div className="text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatIDR(evalRes.breakEvenCpa)}
                          </div>
                        </div>
                      </div>

                      {/* Active Supplier Quote + Warnings */}
                      <div className="text-xs space-y-1.5">
                        {evalRes.activeQuote ? (
                          <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                            <span className="truncate">
                              Sumber terpilih: <strong>{evalRes.activeQuote.supplierName}</strong> ({evalRes.activeQuote.city})
                            </span>
                            <span
                              className={`text-[11px] font-medium shrink-0 ${
                                evalRes.activeQuote.isFirstHandVerified
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {evalRes.activeQuote.isFirstHandVerified
                                ? '✓ Tangan Pertama'
                                : 'Perlu Verifikasi'}
                              {item.supplierQuotes.length > 1
                                ? ` · ${item.supplierQuotes.length} quote`
                                : ''}
                            </span>
                          </div>
                        ) : (
                          <p className="text-amber-600 dark:text-amber-400 flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            Belum ada penawaran harga kandidat supplier.
                          </p>
                        )}

                        {evalRes.warnings[0] && (
                          <p className="text-[11px] text-amber-600 dark:text-amber-400">
                            • {evalRes.warnings[0]}
                          </p>
                        )}

                        {item.sampleTestLog && (
                          <div
                            className={`text-[11px] font-medium ${
                              item.sampleTestLog.verdict === 'LOLOS_UJI'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : item.sampleTestLog.verdict === 'DITOLAK'
                                  ? 'text-rose-500'
                                  : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            Uji Sample: {item.sampleTestLog.verdict} · Kemasan{' '}
                            {item.sampleTestLog.packagingScore}/5 · Foto{' '}
                            {item.sampleTestLog.photoMatchScore}/5
                          </div>
                        )}

                        {item.aiAnalysis && (
                          <div className="p-2.5 rounded-lg bg-blue-500/5 border border-blue-500/20 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                            <div className="font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1">
                              <Sparkles className="w-3 h-3" />
                              Insight AI ({formatDateID(item.aiAnalysis.analyzedAt)}):
                            </div>
                            <p className="line-clamp-2">{item.aiAnalysis.marketDemandSummary}</p>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Footer Controls */}
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`Ubah tahap riset ${item.name}`}
                          value={item.stage}
                          disabled={!perms.canEditProductsAndPricing}
                          onChange={(e) =>
                            updateProductResearch(item.id, {
                              stage: e.target.value as ProductResearchStage,
                            })
                          }
                          className={`px-2 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 ${stageMeta.colorClass}`}
                        >
                          {Object.entries(RESEARCH_STAGE_META).map(([k, meta]) => (
                            <option key={k} value={k}>
                              {meta.label}
                            </option>
                          ))}
                        </select>

                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openResearchDetailModal(item)}
                        >
                          Detail & Uji Sample ({item.supplierQuotes.length})
                        </Button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={aiAnalyzingId === item.id}
                          onClick={() => void handleRunProductAiAnalysis(item)}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {aiAnalyzingId === item.id ? 'Menganalisis...' : 'Analisis AI'}
                        </Button>

                        {perms.canEditProductsAndPricing &&
                          (item.promotedProductId ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setActivePage('products')}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                              Lihat di Katalog
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              onClick={() => {
                                const needsRiskGate =
                                  evalRes.verdict === 'RISIKO_TINGGI' ||
                                  item.sampleTestLog?.verdict === 'DITOLAK';
                                requestConfirm({
                                  title: needsRiskGate
                                    ? 'Peringatan Gate Risiko / Sample!'
                                    : 'Promosikan ke Katalog Produk Aktif?',
                                  message: needsRiskGate
                                    ? `Produk "${item.name}" berstatus ${evalRes.verdictLabel}${item.sampleTestLog?.verdict === 'DITOLAK' ? ' & Uji Sample DITOLAK' : ''}. ${perms.canApproveHighRiskActions ? 'Sebagai Owner/Finance Anda dapat memaksa override ke katalog atau menolaknya.' : 'Pengajuan ini akan masuk ke antrean Approval Gate Owner/Finance.'}`
                                    : `Produk "${item.name}" dengan target harga jual ${formatIDR(item.targetSellingPrice)} akan dibuat di Produk & Harga beserta link supplier terpilih.`,
                                  confirmLabel: needsRiskGate
                                    ? perms.canApproveHighRiskActions
                                      ? 'Override & Promosikan'
                                      : 'Ajukan Persetujuan'
                                    : 'Promosikan Sekarang',
                                  danger: needsRiskGate,
                                  onConfirm: () => {
                                    promoteResearchToCatalog(item.id, {
                                      forceHighRiskOverride:
                                        needsRiskGate && perms.canApproveHighRiskActions,
                                    });
                                  },
                                });
                              }}
                            >
                              <PackagePlus className="w-3.5 h-3.5" />
                              Promosikan
                            </Button>
                          ))}

                        {perms.canEditProductsAndPricing && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditResearch(item)}
                              title="Edit kandidat produk"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                requestConfirm({
                                  title: 'Hapus Kandidat Riset?',
                                  message: `Hapus "${item.name}" dari pipeline riset produk?`,
                                  confirmLabel: 'Hapus',
                                  danger: true,
                                  onConfirm: () => deleteProductResearch(item.id),
                                })
                              }
                              title="Hapus kandidat produk"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </Surface>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FIRST-HAND SUPPLIER SOURCING */}
      {activeTab === 'suppliers' && (
        <div className="space-y-4">
          {/* Indonesian Sourcing Hubs Helper Strip */}
          <Surface className="p-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2.5">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-blue-500" />
                Sentra Produksi & Gudang Tangan Pertama Populer di Indonesia
              </div>
              <span className="text-[11px] text-slate-500">
                Klik kota untuk filter atau tambah kandidat baru di kota sentra
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              {INDONESIAN_HUB_HINTS.map((hub) => (
                <button
                  key={hub.city}
                  type="button"
                  onClick={() =>
                    setSupplierCityFilter((cur) => (cur === hub.city ? 'ALL' : hub.city))
                  }
                  className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    supplierCityFilter === hub.city
                      ? 'border-blue-500 bg-blue-500/10'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {hub.city}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                    {hub.focus}
                  </div>
                </button>
              ))}
            </div>
          </Surface>

          <Accordion
            defaultOpen={bizCandidates.length === 0}
            title="Cara Ambil Data Supplier (Otomatis Maps Scraper, Ekstensi Toko, &amp; Manual)"
            meta="3 jalur pencarian pabrik &amp; distributor"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col justify-between gap-2.5">
                <div className="space-y-1">
                  <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                    1. Otomatis / Docker · Google Maps Scraper
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Gunakan <code>gosom/google-maps-scraper</code> (via Live API Bridge atau jalankan Docker CLI lokal memakai <code>queries.txt</code> lalu unggah file <code>.csv/.json/.jsonl</code>) untuk menarik kontak pabrik &amp; distributor beserta skor Sinyal Pabrik.
                  </p>
                </div>
                <div>
                  <Button size="sm" variant="secondary" onClick={() => setGmapsModalOpen(true)}>
                    <MapPin className="w-3.5 h-3.5 text-emerald-500" />
                    Buka Google Maps Scraper
                  </Button>
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col justify-between gap-2.5">
                <div className="space-y-1">
                  <div className="font-semibold text-blue-600 dark:text-blue-400">
                    2. Otomatis Marketplace · + Ref. Toko
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Scrape halaman detail produk grosir/resmi di Shopee, Tokopedia, TikTok Shop, Lazada, atau Blibli dengan Chrome Extension, lalu klik <strong>+ Ref. Toko</strong> di Inbox Scrape untuk mengangkat data toko asli.
                  </p>
                </div>
                <div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setActiveTab('extension-inbox')}
                  >
                    <Puzzle className="w-3.5 h-3.5 text-blue-500" />
                    Buka Inbox Scrape
                  </Button>
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col justify-between gap-2.5">
                <div className="space-y-1">
                  <div className="font-semibold text-amber-600 dark:text-amber-400">
                    3. Impor CSV &amp; Input Manual Sentra
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Cari manual di Google Maps / direktori sentra / 1688 atau impor daftar supplier lewat CSV (kolom Nama Supplier, Kota, WhatsApp), lalu lakukan outreach WA &amp; audit 6 Poin.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {perms.canEditProductsAndPricing && (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => setCsvImportOpen(true)}>
                        <Upload className="w-3.5 h-3.5" />
                        Impor CSV
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => openCreateCandidate()}>
                        <Plus className="w-3.5 h-3.5" />
                        Input Manual
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </Accordion>

          <Accordion
            defaultOpen={false}
            title="Insight Teruji: 4 Metode Mencari &amp; Menyaring Supplier Tangan Pertama"
            meta="Sentra Geografis · Reverse Image · Anti-Makelar · Verifikasi"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {PROVEN_RESEARCH_INSIGHTS[1].methods.map((method) => (
                <div
                  key={method.id}
                  className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-slate-900 dark:text-white leading-snug">
                      {method.title}
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold shrink-0">
                      {method.badge}
                    </span>
                  </div>
                  <ol className="space-y-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                    {method.howToFind.map((stepText, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0">
                          0{idx + 1}.
                        </span>
                        <span>{stepText}</span>
                      </li>
                    ))}
                  </ol>
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                    <span>{method.decisionRule}</span>
                  </div>
                </div>
              ))}
            </div>
          </Accordion>

          {filteredCandidates.length === 0 ? (
            <Surface className="p-8">
              <EmptyState
                icon={<Factory className="w-6 h-6 text-blue-500" />}
                title="Belum ada kandidat supplier di filter ini"
                description="Tarik otomatis daftar pabrik/distributor via Google Maps Scraper, ambil toko asli dari Inbox Chrome Extension, impor CSV, atau catat manual untuk diaudit 6 ceklis anti-makelar."
                action={
                  perms.canEditProductsAndPricing ? (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Button size="sm" variant="secondary" onClick={() => setGmapsModalOpen(true)}>
                        <MapPin className="w-3.5 h-3.5 text-emerald-500" />
                        Cari via Maps Scraper
                      </Button>
                      <Button size="sm" onClick={() => openCreateCandidate()}>
                        <Plus className="w-3.5 h-3.5" />
                        Tambah Kandidat Supplier
                      </Button>
                    </div>
                  ) : undefined
                }
              />
            </Surface>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredCandidates.map((cand) => {
                const fh = calculateFirstHandScore(cand.checklist);
                const stageMeta = SUPPLIER_STAGE_META[cand.stage];
                const badgeClass =
                  fh.verdict === 'TANGAN_PERTAMA_KUAT'
                    ? 'text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
                    : fh.verdict === 'PERLU_VERIFIKASI'
                      ? 'text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/10'
                      : 'text-rose-600 dark:text-rose-400 border-rose-500/30 bg-rose-500/10';

                return (
                  <Surface key={cand.id} className="p-4 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {cand.name}
                            </h3>
                            <span className="text-[11px] text-slate-500">· {cand.city}</span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {cand.sourcingSource} · PIC: {cand.contactPerson} · {cand.category}
                          </p>
                        </div>

                        <div className={`px-2.5 py-1 rounded-lg border text-right shrink-0 ${badgeClass}`}>
                          <div className="text-xs font-bold tabular-nums">
                            Skor Asli {fh.score}/100
                          </div>
                          <div className="text-[10px]">
                            {fh.completedCount}/{fh.totalCount} Ceklis Lolos
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 text-xs">
                        <div>
                          <div className="text-[11px] text-slate-500">MOQ Grosir</div>
                          <div className="font-semibold tabular-nums">{cand.moqUnits} pcs</div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Est. Kirim</div>
                          <div className="font-semibold tabular-nums">{cand.avgLeadTimeHours} jam</div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Status Sourcing</div>
                          <div className={`font-semibold truncate ${stageMeta.colorClass}`}>
                            {stageMeta.label}
                          </div>
                        </div>
                      </div>

                      {cand.wholesalePriceNote && (
                        <p className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/50 px-2.5 py-1.5 rounded-lg border border-slate-200/60 dark:border-slate-800">
                          <strong>Skema Harga:</strong> {cand.wholesalePriceNote}
                        </p>
                      )}

                      {(cand.address || cand.googleRating || cand.website || cand.googleMapsUrl) && (
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                          {cand.googleRating && cand.googleRating > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Star className="w-3 h-3 text-amber-500" />
                              {cand.googleRating.toFixed(1)} ({cand.googleReviewCount || 0} ulasan)
                            </span>
                          )}
                          {sanitizeExternalHttpUrl(cand.website) && (
                            <a
                              href={sanitizeExternalHttpUrl(cand.website)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              <Globe className="w-3 h-3" />
                              Website
                            </a>
                          )}
                          {sanitizeExternalHttpUrl(cand.googleMapsUrl) && (
                            <a
                              href={sanitizeExternalHttpUrl(cand.googleMapsUrl)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Lihat di Google Maps
                            </a>
                          )}
                        </div>
                      )}

                      {cand.notes && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">{cand.notes}</p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setChecklistCandidateId(cand.id)}
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-blue-500" />
                          Ceklis ({fh.completedCount}/{fh.totalCount})
                        </Button>

                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setOutreachProductHint('');
                            setOutreachCandidate(cand);
                          }}
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                          Outreach WA
                        </Button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {perms.canEditProductsAndPricing &&
                          (cand.convertedSupplierId ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setActivePage('suppliers')}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                              Mitra Aktif
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              onClick={() => {
                                requestConfirm({
                                  title: 'Jadikan Mitra Supplier Aktif?',
                                  message: `"${cand.name}" (${cand.city}) akan ditambahkan ke Mitra Supplier resmi dan siap ditautkan ke produk & Purchase Order.`,
                                  confirmLabel: 'Aktifkan Mitra',
                                  onConfirm: () => {
                                    promoteSupplierCandidateToActive(cand.id);
                                  },
                                });
                              }}
                            >
                              <Building2 className="w-3.5 h-3.5" />
                              Jadikan Mitra
                            </Button>
                          ))}

                        {perms.canEditProductsAndPricing && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditCandidate(cand)}
                              title="Edit kandidat supplier"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                requestConfirm({
                                  title: 'Hapus Kandidat Supplier?',
                                  message: `Hapus "${cand.name}" dari daftar kandidat sourcing?`,
                                  confirmLabel: 'Hapus',
                                  danger: true,
                                  onConfirm: () => deleteSupplierCandidate(cand.id),
                                })
                              }
                              title="Hapus kandidat supplier"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </Surface>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AI DISCOVERY & TREND RADAR */}
      {activeTab === 'discovery' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Surface className="p-4 lg:col-span-1 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Compass className="w-4 h-4 text-blue-500" />
                AI Radar Tren & Sentra Indonesia
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Memanfaatkan Gemini AI + Google Search Grounding untuk mencari ide winning product dan kata kunci sentra supplier tangan pertama di Indonesia.
              </p>
            </div>

            <form onSubmit={handleRunTrendDiscovery} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Mode Pencarian
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTrendFocus('PRODUCT_TRENDS')}
                    className={`px-2.5 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                      trendFocus === 'PRODUCT_TRENDS'
                        ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Ide Winning Product
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrendFocus('SUPPLIER_HUBS')}
                    className={`px-2.5 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                      trendFocus === 'SUPPLIER_HUBS'
                        ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Cari Sentra Supplier
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Niche / Kategori / Kata Kunci
                </label>
                <input
                  type="text"
                  required
                  value={trendNiche}
                  onChange={(e) => setTrendNiche(e.target.value)}
                  placeholder="Misal: Organizer dapur, aksesori desk setup, tas kanvas..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Target Kanal Penjualan
                </label>
                <input
                  type="text"
                  value={trendMarketplace}
                  onChange={(e) => setTrendMarketplace(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Batas Maksimal Modal / Unit (Rp)
                </label>
                <input
                  type="number"
                  min={5000}
                  step={5000}
                  value={trendMaxModal}
                  onChange={(e) => setTrendMaxModal(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
                />
              </div>

              <Button type="submit" className="w-full" disabled={trendLoading}>
                <Sparkles className="w-4 h-4" />
                {trendLoading ? 'Menelusuri Pasar...' : 'Cari Peluang dengan Gemini AI'}
              </Button>

              {!serverAiAvailable && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400">
                  Catatan: Server belum mendeteksi <code>GEMINI_API_KEY</code>. Aktifkan key di environment server agar AI Radar dapat melakukan penelusuran live.
                </p>
              )}
            </form>
          </Surface>

          <Surface className="p-4 lg:col-span-2 min-w-0 overflow-hidden space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Hasil Penelusuran & Rekomendasi Aksi
              </h3>
              <div className="flex items-center gap-2">
                {perms.canEditProductsAndPricing && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openCreateResearch(trendNiche.split(',')[0]?.trim() || '')}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Catat ke Pipeline Produk
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openCreateCandidate()}
                    >
                      <Factory className="w-3.5 h-3.5" />
                      Catat Kandidat Supplier
                    </Button>
                  </>
                )}
              </div>
            </div>

            {trendError && (
              <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200 flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <span>{trendError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setTrendError(null)}
                  className="text-[11px] font-medium underline shrink-0 cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            )}

            {trendResult ? (
              <div className="space-y-4">
                <div className="min-w-0 overflow-x-hidden text-xs leading-relaxed text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-900/70 p-4 rounded-xl border border-slate-200 dark:border-slate-800 max-h-[460px] overflow-y-auto">
                  <FormattedAiText text={trendResult.markdown} mode="markdown" />
                </div>

                {trendResult.groundingSources.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                      Sumber Referensi Web (Google Search Grounding):
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {trendResult.groundingSources.map((src, idx) => (
                        <a
                          key={`${src.uri}-${idx}`}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs text-blue-600 dark:text-blue-400"
                        >
                          <span className="truncate">{src.title}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <EmptyState
                icon={<Sparkles className="w-6 h-6 text-blue-500" />}
                title="Siap Melakukan Riset Pasar & Sentra"
                description="Isi niche produk atau kategori di panel kiri lalu klik Cari Peluang untuk mendapatkan ide produk winning, estimasi harga modal vs jual, serta kata kunci pencarian pabrik/distributor tangan pertama."
              />
            )}
          </Surface>
        </div>
      )}

      {/* TAB 4: CHROME EXTENSION SCRAPE INBOX */}
      {activeTab === 'extension-inbox' && (
        <div className="space-y-4">
          <Surface className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Inbox Hasil Scrape Marketplace Indonesia
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Menampung produk dari Shopee, Tokopedia, TikTok Shop, Lazada, dan Blibli (halaman pencarian maupun detail produk) sebelum dipromosikan ke riset aktif.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button size="sm" variant="secondary" onClick={() => setExtensionModalOpen(true)}>
                <Puzzle className="w-3.5 h-3.5 text-blue-500" />
                Pengaturan & Impor JSON
              </Button>
              {bizExtensionScrapes.length > 0 && perms.canEditProductsAndPricing && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-rose-600 dark:text-rose-400"
                  onClick={() => {
                    requestConfirm({
                      title: 'Bersihkan Inbox Scrape',
                      message: `Hapus seluruh ${bizExtensionScrapes.length} hasil scrape yang masih ada di Inbox? Produk yang sudah masuk Pipeline Riset tidak akan terhapus.`,
                      confirmLabel: 'Ya, Bersihkan',
                      danger: true,
                      onConfirm: () => clearExtensionScrapes(activeBusinessId),
                    });
                  }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Bersihkan Antrean
                </Button>
              )}
            </div>
          </Surface>

          {filteredExtensionScrapes.length === 0 ? (
            <Surface className="p-8">
              <EmptyState
                icon={<Puzzle className="w-6 h-6 text-blue-500" />}
                title="Belum ada produk masuk di Inbox Scrape"
                description="Pasang ekstensi Chrome dari folder chrome-extension, buka halaman pencarian atau detail produk di Shopee/Tokopedia/TikTok Shop/Lazada/Blibli, lalu klik + Dropship OS atau Kirim dari popup ekstensi."
                action={
                  <Button size="sm" onClick={() => setExtensionModalOpen(true)}>
                    <Puzzle className="w-3.5 h-3.5" />
                    Buka Panduan & Pairing Ekstensi
                  </Button>
                }
              />
            </Surface>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {filteredExtensionScrapes.map((item) => {
                const safeProductHref = sanitizeExternalHttpUrl(item.productUrl);
                const safeShopHref = sanitizeExternalHttpUrl(item.shopUrl);
                const safeImgSrc = sanitizeExternalHttpUrl(item.imageUrl);
                const estModalRaw = extModalEstimateMap[item.id] ?? '';
                const estModalNum = Number(estModalRaw) || 0;
                const isPromotedResearch = Boolean(item.promotedResearchId);
                const isPromotedSupplier = Boolean(item.promotedSupplierCandidateId);
                const hasRealShop = Boolean(item.shopName || item.shopHandle);
                const shopDisplayLabel =
                  item.shopName || (item.shopHandle ? `@${item.shopHandle}` : '');

                return (
                  <Surface key={item.id} className="p-4 flex flex-col justify-between gap-3.5">
                    <div className="space-y-3">
                      <div className="flex items-start gap-3">
                        {safeImgSrc ? (
                          <img
                            src={safeImgSrc}
                            alt={item.title}
                            className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-800 shrink-0 bg-slate-100 dark:bg-slate-900"
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 flex items-center justify-center shrink-0 text-xs font-bold text-slate-500">
                            {item.channel.slice(0, 2).toUpperCase()}
                          </div>
                        )}

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                              {item.title}
                            </h4>
                            {safeProductHref && (
                              <a
                                href={safeProductHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Buka ${item.title} di ${item.channel}`}
                                className="p-1 rounded text-slate-400 hover:text-blue-500 shrink-0"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            {[
                              item.channel,
                              item.pageType === 'detail' ? 'Halaman Detail' : 'Halaman Pencarian',
                              item.brand ? `Brand: ${item.brand}` : '',
                              item.shopCity,
                              item.shopBadge,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
                        <div>
                          <div className="text-[11px] text-slate-500">Harga Pasar</div>
                          <div className="text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                            {formatIDR(item.price)}
                          </div>
                          {item.priceMax && item.priceMax > item.price && (
                            <div className="text-[10px] text-slate-400 tabular-nums">
                              s/d {formatIDR(item.priceMax)}
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Terjual</div>
                          <div className="text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {item.soldCount > 0 ? item.soldCount.toLocaleString('id-ID') : item.soldText || '-'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Rating / Ulasan</div>
                          <div className="text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {item.rating ? `${item.rating}/5` : '-'}
                            {item.reviewCount ? ` (${item.reviewCount})` : ''}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Berat / Stok</div>
                          <div className="text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {item.weightGrams ? `${item.weightGrams}g` : '-'}
                            {item.stock !== undefined ? ` · ${item.stock === 0 ? 'Habis' : item.stock}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="text-slate-500">Toko:</span>
                            {hasRealShop ? (
                              <>
                                {safeShopHref ? (
                                  <a
                                    href={safeShopHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                                  >
                                    {shopDisplayLabel}
                                  </a>
                                ) : (
                                  <strong>{shopDisplayLabel}</strong>
                                )}
                                {item.shopHandle && item.shopName && !item.shopName.includes(item.shopHandle) && (
                                  <span className="text-slate-400">(@{item.shopHandle})</span>
                                )}
                                {item.shopRating ? (
                                  <span className="text-amber-600 dark:text-amber-400 tabular-nums">
                                    ★ {item.shopRating}
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              <span className="text-amber-600 dark:text-amber-400">
                                Nama toko belum terbaca (buka detail produk)
                              </span>
                            )}
                          </span>
                          <span className="text-slate-400">
                            {item.sourceTransport === 'API'
                              ? 'Via Server API'
                              : item.sourceTransport === 'TAB_BRIDGE'
                                ? 'Via Tab Bridge'
                                : 'Via Impor JSON'}{' '}
                            · {formatDateID(item.updatedAt)}
                          </span>
                        </div>
                        {(item.variants.length > 0 || (item.specifications && item.specifications.length > 0)) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500 dark:text-slate-400">
                            <p className="truncate flex-1">
                              {item.variants.length > 0 ? (
                                <>
                                  Varian ({item.variants.length}):{' '}
                                  {item.variants
                                    .slice(0, 4)
                                    .map((v) =>
                                      v.price && v.price > 0
                                        ? `${v.name} (${formatIDR(v.price)})`
                                        : v.name
                                    )
                                    .join(', ')}
                                </>
                              ) : (
                                `${item.specifications?.length || 0} spesifikasi tercatat`
                              )}
                            </p>
                            {item.specifications && item.specifications.length > 0 && item.variants.length > 0 && (
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {item.specifications.length} spek
                              </span>
                            )}
                          </div>
                        )}
                        {item.description && (
                          <p className="text-slate-500 dark:text-slate-400 line-clamp-2">
                            {item.description}
                          </p>
                        )}
                        {item.reviewHighlights && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-300/90 line-clamp-1">
                            Sorotan ulasan: {item.reviewHighlights}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          placeholder="Est. Modal Rp (opsional)"
                          value={estModalRaw}
                          onChange={(e) =>
                            setExtModalEstimateMap((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          className="w-36 px-2 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
                        />
                        {perms.canEditProductsAndPricing && (
                          <Button
                            size="sm"
                            variant={isPromotedResearch ? 'secondary' : 'primary'}
                            onClick={() => {
                              const res = promoteExtensionScrapeToResearch(item.id, {
                                estimatedWholesaleCost: estModalNum > 0 ? estModalNum : undefined,
                              });
                              if (res) {
                                setDetailResearchId(res.id);
                                setActiveTab('pipeline');
                              }
                            }}
                          >
                            <PackagePlus className="w-3.5 h-3.5" />
                            {isPromotedResearch ? 'Buka di Pipeline' : '+ Masuk Riset'}
                          </Button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDetailScrapeItem(item)}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Detail{item.variants.length > 0 ? ` (${item.variants.length})` : ''}
                        </Button>
                        {perms.canEditProductsAndPricing && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={!isPromotedSupplier && !hasRealShop}
                            title={
                              !isPromotedSupplier && !hasRealShop
                                ? 'Nama toko real belum terbaca — buka halaman detail produk di marketplace lalu kirim ulang.'
                                : undefined
                            }
                            onClick={() => {
                              const cand = promoteExtensionScrapeToSupplier(item.id);
                              if (cand && isPromotedSupplier) {
                                setActiveTab('suppliers');
                              }
                            }}
                          >
                            <Factory className="w-3.5 h-3.5" />
                            {isPromotedSupplier ? 'Lihat Toko' : '+ Ref. Toko'}
                          </Button>
                        )}
                        {item.status !== 'DISMISSED' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              updateExtensionScrapeStatus(item.id, { status: 'DISMISSED' })
                            }
                          >
                            Abaikan
                          </Button>
                        )}
                        <button
                          type="button"
                          aria-label={`Hapus hasil scrape ${item.title}`}
                          onClick={() => deleteExtensionScrape(item.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </Surface>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* DETAIL MODAL: QUOTE COMPARISON + AI PRODUCT ANALYSIS */}
      <Modal
        open={Boolean(detailResearch)}
        onClose={() => {
          setDetailResearchId(null);
          setAiErrorText(null);
        }}
        title={detailResearch ? `Detail Riset: ${detailResearch.name}` : 'Detail Riset'}
        subtitle="Bandingkan penawaran supplier (Landed Cost), ulasan kompetitor, dan insight Gemini AI."
        maxWidth="max-w-4xl"
      >
        {detailResearch && (
          <div className="space-y-5">
            {(() => {
              const evalRes = researchEvaluations.get(detailResearch.id)!;
              return (
                <>
                  {/* Score + Margin Summary */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">Skor Winning</div>
                      <div className="text-lg font-bold tabular-nums">{evalRes.winningScore}/100</div>
                      <div className="text-[11px] text-slate-500">{evalRes.verdictLabel}</div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">Laba Bersih / Unit</div>
                      <div
                        className={`text-lg font-bold tabular-nums ${
                          evalRes.netProfitPerUnit > 0 ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {formatIDR(evalRes.netProfitPerUnit)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Margin {formatPercent(evalRes.netMarginPercent)} (termasuk cadangan RTS{' '}
                        {formatIDR(evalRes.codRtsReservePerUnit)})
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">Break-Even CPA Iklan</div>
                      <div className="text-lg font-bold tabular-nums">
                        {formatIDR(evalRes.breakEvenCpa)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Budget iklan saat ini: {formatIDR(detailResearch.estimatedAdCostPerUnit)}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">Rentang Pasar</div>
                      <div className="text-sm font-bold tabular-nums">
                        {formatIDR(detailResearch.competitorMinPrice)} –{' '}
                        {formatIDR(detailResearch.competitorMaxPrice)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Target Jual: {formatIDR(detailResearch.targetSellingPrice)}
                      </div>
                    </div>
                  </div>

                  {/* Supplier Quotes Comparison */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Perbandingan Penawaran Supplier (Landed Cost = Modal + Est. Ongkir)
                      </h4>
                    </div>

                    {detailResearch.supplierQuotes.length === 0 ? (
                      <p className="text-xs text-slate-500">Belum ada penawaran supplier tercatat.</p>
                    ) : (
                      <div className="space-y-2">
                        {detailResearch.supplierQuotes.map((q) => {
                          const landed = q.wholesalePrice + q.estimatedShippingToBuyer;
                          const isSelected = detailResearch.selectedQuoteId === q.id;
                          return (
                            <div
                              key={q.id}
                              className={`p-3 rounded-lg border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
                                isSelected
                                  ? 'border-blue-500 bg-blue-500/5'
                                  : 'border-slate-200 dark:border-slate-800'
                              }`}
                            >
                              <div className="space-y-0.5 text-xs">
                                <div className="font-semibold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
                                  <span>{q.supplierName}</span>
                                  <span className="text-slate-400 font-normal">({q.city})</span>
                                  {q.isFirstHandVerified && (
                                    <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                                      ✓ Tangan Pertama Terverifikasi
                                    </span>
                                  )}
                                </div>
                                <div className="text-slate-500 tabular-nums">
                                  Modal: <strong>{formatIDR(q.wholesalePrice)}</strong> · Est. Ongkir:{' '}
                                  {formatIDR(q.estimatedShippingToBuyer)} · Landed Cost:{' '}
                                  <strong>{formatIDR(landed)}</strong> · MOQ {q.moqUnits} pcs · Kirim{' '}
                                  {q.leadTimeHours} jam
                                </div>
                                {q.notes && <div className="text-[11px] text-slate-400">{q.notes}</div>}
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {isSelected ? (
                                  <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 px-2">
                                    Dipilih
                                  </span>
                                ) : (
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() =>
                                      updateProductResearch(detailResearch.id, {
                                        selectedQuoteId: q.id,
                                      })
                                    }
                                  >
                                    Pilih Quote
                                  </Button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateProductResearch(detailResearch.id, {
                                      supplierQuotes: detailResearch.supplierQuotes.filter(
                                        (x) => x.id !== q.id
                                      ),
                                      selectedQuoteId:
                                        detailResearch.selectedQuoteId === q.id
                                          ? undefined
                                          : detailResearch.selectedQuoteId,
                                    })
                                  }
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                                  title="Hapus penawaran"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Quick Add Quote Form */}
                    {perms.canEditProductsAndPricing && (
                      <form
                        onSubmit={handleAddQuoteToDetail}
                        className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-6 gap-2 items-end"
                      >
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] text-slate-500 mb-1">
                            Ambil dari Kandidat / Ketik Nama
                          </label>
                          <select
                            value={quoteCandidateId}
                            onChange={(e) => {
                              const cid = e.target.value;
                              setQuoteCandidateId(cid);
                              const found = bizCandidates.find((c) => c.id === cid);
                              if (found) {
                                setQuoteName(found.name);
                                setQuoteCity(found.city);
                                setQuoteMoq(found.moqUnits);
                                setQuoteLeadHours(found.avgLeadTimeHours);
                              }
                            }}
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                          >
                            <option value="">-- Supplier Manual --</option>
                            {bizCandidates.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} ({c.city})
                              </option>
                            ))}
                          </select>
                        </div>

                        {!quoteCandidateId && (
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Nama Supplier
                            </label>
                            <input
                              type="text"
                              value={quoteName}
                              onChange={(e) => setQuoteName(e.target.value)}
                              placeholder="Nama pabrik/toko"
                              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                        )}

                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">Kota</label>
                          <input
                            type="text"
                            value={quoteCity}
                            onChange={(e) => setQuoteCity(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">Modal (Rp)</label>
                          <input
                            type="number"
                            min={1000}
                            value={quotePrice}
                            onChange={(e) => setQuotePrice(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 tabular-nums"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">Est. Ongkir</label>
                          <input
                            type="number"
                            min={0}
                            value={quoteShipping}
                            onChange={(e) => setQuoteShipping(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 tabular-nums"
                          />
                        </div>

                        <Button type="submit" size="sm">
                          <Plus className="w-3.5 h-3.5" />
                          Tambah Quote
                        </Button>
                      </form>
                    )}
                  </div>

                  {/* AI Analysis Section */}
                  <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Analisis AI Ulasan Kompetitor & Angle Pemasaran
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Catatan ulasan kompetitor:{' '}
                          {detailResearch.competitorReviewNotes || 'Belum diisi.'}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={aiAnalyzingId === detailResearch.id}
                        onClick={() => void handleRunProductAiAnalysis(detailResearch)}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {aiAnalyzingId === detailResearch.id
                          ? 'Menganalisis...'
                          : detailResearch.aiAnalysis
                            ? 'Perbarui Analisis AI'
                            : 'Jalankan Analisis AI'}
                      </Button>
                    </div>

                    {aiErrorText && (
                      <div className="p-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200 flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                          <span>{aiErrorText}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAiErrorText(null)}
                          className="text-[11px] font-medium underline shrink-0 cursor-pointer"
                        >
                          Tutup
                        </button>
                      </div>
                    )}

                    {detailResearch.aiAnalysis && (
                      <div className="p-3.5 rounded-xl bg-blue-500/5 border border-blue-500/20 space-y-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <strong className="text-blue-600 dark:text-blue-400">
                              Ringkasan Permintaan:
                            </strong>{' '}
                            {detailResearch.aiAnalysis.marketDemandSummary}
                          </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                              Pain Point Pembeli / Celah Kompetitor:
                            </div>
                            <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
                              {detailResearch.aiAnalysis.painPoints.map((p, i) => (
                                <li key={i}>{p}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                              Angle Hook Iklan & Konten:
                            </div>
                            <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
                              {detailResearch.aiAnalysis.winningAngles.map((a, i) => (
                                <li key={i}>{a}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-blue-500/15">
                          <div>
                            <span className="text-slate-500">Ide Bundling:</span>{' '}
                            <strong>{detailResearch.aiAnalysis.suggestedBundlingIdea}</strong>
                          </div>
                          {detailResearch.aiAnalysis.suggestedSellingPrice > 0 && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                updateProductResearch(detailResearch.id, {
                                  targetSellingPrice:
                                    detailResearch.aiAnalysis!.suggestedSellingPrice,
                                })
                              }
                            >
                              Terapkan Harga AI (
                              {formatIDR(detailResearch.aiAnalysis.suggestedSellingPrice)})
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Sample Testing Gate Panel */}
                  <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Uji Sample Fisik (Sample Testing Gate)
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Catat skor kemasan, kesesuaian foto, kecepatan kirim, &amp; cacat fisik sebelum scale ke katalog aktif.
                        </p>
                      </div>
                      {detailResearch.sampleTestLog && (
                        <span
                          className={`px-2 py-0.5 rounded font-semibold ${
                            detailResearch.sampleTestLog.verdict === 'LOLOS_UJI'
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : detailResearch.sampleTestLog.verdict === 'DITOLAK'
                                ? 'bg-rose-500/10 text-rose-500'
                                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          Status: {detailResearch.sampleTestLog.verdict}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Skor Kemasan (1–5)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={5}
                          value={samplePackaging}
                          onChange={(e) => setSamplePackaging(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Kesesuaian Foto (1–5)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={5}
                          value={samplePhotoMatch}
                          onChange={(e) => setSamplePhotoMatch(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Waktu Kirim Sample (jam)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={sampleSpeedHours}
                          onChange={(e) => setSampleSpeedHours(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Keputusan Uji</label>
                        <select
                          value={sampleVerdict}
                          onChange={(e) => setSampleVerdict(e.target.value as SampleTestVerdict)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                        >
                          <option value="BELUM_DIUJI">Belum Diuji</option>
                          <option value="LOLOS_UJI">Lolos Uji</option>
                          <option value="REVISI">Perlu Revisi Supplier</option>
                          <option value="DITOLAK">Ditolak (Tidak Layak)</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                      <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={sampleDefect}
                          onChange={(e) => setSampleDefect(e.target.checked)}
                          className="rounded border-slate-300"
                        />
                        <span>Ditemukan Cacat Fisik</span>
                      </label>
                      <input
                        type="text"
                        value={sampleNotes}
                        onChange={(e) => setSampleNotes(e.target.value)}
                        placeholder="Catatan uji sample (misal: bubble wrap aman, warna akurat...)"
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                      />
                      <Button
                        size="sm"
                        disabled={!perms.canEditProductsAndPricing}
                        onClick={() =>
                          updateResearchSampleTest(detailResearch.id, {
                            packagingScore: samplePackaging,
                            photoMatchScore: samplePhotoMatch,
                            shippingSpeedHours: sampleSpeedHours,
                            defectFound: sampleDefect,
                            verdict: sampleVerdict,
                            notes: sampleNotes.trim(),
                          })
                        }
                      >
                        Simpan Uji Sample
                      </Button>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </Modal>

      {/* MODAL: CREATE / EDIT PRODUCT RESEARCH */}
      <Modal
        open={researchModalOpen}
        onClose={() => setResearchModalOpen(false)}
        title={editingResearch ? 'Edit Kandidat Produk Riset' : 'Tambah Kandidat Produk Riset'}
        subtitle="Isi estimasi harga jual, biaya marketplace/iklan, dan keluhan ulasan kompetitor."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveResearch} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-medium mb-1">Nama Produk Kandidat *</label>
              <input
                type="text"
                required
                value={rName}
                onChange={(e) => setRName(e.target.value)}
                placeholder="Contoh: Dispenser Sabun Otomatis USB"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Kode SKU Draft</label>
              <input
                type="text"
                value={rSkuDraft}
                onChange={(e) => setRSkuDraft(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Kategori</label>
              <input
                type="text"
                value={rCategory}
                onChange={(e) => setRCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Kanal Target</label>
              <select
                value={rChannel}
                onChange={(e) => setRChannel(e.target.value as ChannelType)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              >
                <option value="Shopee">Shopee</option>
                <option value="TikTok Shop">TikTok Shop</option>
                <option value="Tokopedia">Tokopedia</option>
                <option value="Lazada">Lazada</option>
                <option value="Blibli">Blibli</option>
                <option value="WhatsApp">WhatsApp</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Tahap Riset</label>
              <select
                value={rStage}
                onChange={(e) => setRStage(e.target.value as ProductResearchStage)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              >
                {Object.entries(RESEARCH_STAGE_META).map(([k, meta]) => (
                  <option key={k} value={k}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium mb-1">Harga Jual Target (Rp)</label>
              <input
                type="number"
                min={1000}
                value={rTargetPrice}
                onChange={(e) => setRTargetPrice(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Harga Termurah Pasar</label>
              <input
                type="number"
                min={0}
                value={rCompMin}
                onChange={(e) => setRCompMin(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Harga Tertinggi Pasar</label>
              <input
                type="number"
                min={0}
                value={rCompMax}
                onChange={(e) => setRCompMax(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Terjual / Bulan (Est.)</label>
              <input
                type="number"
                min={0}
                value={rMonthlySales}
                onChange={(e) => setRMonthlySales(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div>
              <label className="block font-medium mb-1">Berat (gram)</label>
              <input
                type="number"
                min={50}
                value={rWeight}
                onChange={(e) => setRWeight(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Fee MP (%)</label>
              <input
                type="number"
                step="0.5"
                value={rMpFee}
                onChange={(e) => setRMpFee(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Subsidi Ongkir</label>
              <input
                type="number"
                min={0}
                value={rShipSub}
                onChange={(e) => setRShipSub(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Biaya Iklan / Unit</label>
              <input
                type="number"
                min={0}
                value={rAdCost}
                onChange={(e) => setRAdCost(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Est. Retur COD (%)</label>
              <input
                type="number"
                min={0}
                max={60}
                value={rCodRts}
                onChange={(e) => setRCodRts(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Tingkat Persaingan</label>
              <select
                value={rCompetition}
                onChange={(e) => setRCompetition(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH')}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              >
                <option value="LOW">Rendah (Masih Sepi)</option>
                <option value="MEDIUM">Sedang</option>
                <option value="HIGH">Tinggi (Ketat)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Potensi Repeat Order</label>
              <select
                value={rRepeat}
                onChange={(e) => setRRepeat(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH')}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              >
                <option value="HIGH">Tinggi (Consumable/Sering Beli)</option>
                <option value="MEDIUM">Sedang</option>
                <option value="LOW">Rendah (Sekali Beli)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Link Referensi Kompetitor</label>
              <input
                type="url"
                value={rRefUrl}
                onChange={(e) => setRRefUrl(e.target.value)}
                placeholder="https://shopee.co.id/..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />
            </div>
          </div>

          {!editingResearch && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium mb-1">Kandidat Supplier Awal</label>
                <select
                  value={rInitialCandidateId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    setRInitialCandidateId(cid);
                    const found = bizCandidates.find((c) => c.id === cid);
                    if (found) {
                      setRInitialQuoteName(found.name);
                      setRInitialQuoteCity(found.city);
                    }
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="">-- Input Manual --</option>
                  {bizCandidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.city})
                    </option>
                  ))}
                </select>
              </div>
              {!rInitialCandidateId && (
                <div>
                  <label className="block font-medium mb-1">Nama Kandidat Supplier</label>
                  <input
                    type="text"
                    value={rInitialQuoteName}
                    onChange={(e) => setRInitialQuoteName(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              )}
              <div>
                <label className="block font-medium mb-1">Estimasi Harga Modal (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={rInitialWholesale}
                  onChange={(e) => setRInitialWholesale(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 tabular-nums"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block font-medium mb-1">
              Catatan Keluhan Ulasan Kompetitor (Untuk Bahan Analisis AI)
            </label>
            <textarea
              rows={2}
              value={rReviewNotes}
              onChange={(e) => setRReviewNotes(e.target.value)}
              placeholder="Contoh: Pembeli sering mengeluh plastik tipis atau packing kurang aman..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
            />
          </div>

          <div>
            <label className="block font-medium mb-1">Catatan Internal</label>
            <textarea
              rows={2}
              value={rNotes}
              onChange={(e) => setRNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setResearchModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit">
              {editingResearch ? 'Simpan Perubahan' : 'Simpan Kandidat Riset'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: CREATE / EDIT SUPPLIER CANDIDATE */}
      <Modal
        open={supplierModalOpen}
        onClose={() => setSupplierModalOpen(false)}
        title={
          editingCandidate
            ? 'Edit Kandidat Supplier Tangan Pertama'
            : 'Tambah Kandidat Supplier Baru'
        }
        subtitle="Catat calon pabrik, konveksi, atau importir sebelum diverifikasi menjadi mitra aktif."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveCandidate} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Nama Supplier / Pabrik *</label>
              <input
                type="text"
                required
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                placeholder="Contoh: Konveksi Karya Mandiri"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Nama PT / CV / Toko</label>
              <input
                type="text"
                value={sBizName}
                onChange={(e) => setSBizName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Nama PIC / Admin</label>
              <input
                type="text"
                value={sContact}
                onChange={(e) => setSContact(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">No. WhatsApp (628...)</label>
              <input
                type="text"
                value={sWhatsapp}
                onChange={(e) => setSWhatsapp(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Kota Gudang / Sentra</label>
              <input
                type="text"
                value={sCity}
                onChange={(e) => setSCity(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Sumber Sourcing</label>
              <select
                value={sSource}
                onChange={(e) => setSSource(e.target.value as SupplierSourcingSource)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              >
                {SOURCING_SOURCES.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Kategori Produk</label>
              <input
                type="text"
                value={sCategory}
                onChange={(e) => setSCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Status Sourcing</label>
              <select
                value={sStage}
                onChange={(e) => setSStage(e.target.value as SupplierSourcingStage)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              >
                {Object.entries(SUPPLIER_STAGE_META).map(([k, meta]) => (
                  <option key={k} value={k}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">MOQ Grosir (pcs)</label>
              <input
                type="number"
                min={1}
                value={sMoq}
                onChange={(e) => setSMoq(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Est. Proses Kirim (Jam)</label>
              <input
                type="number"
                min={1}
                value={sLeadHours}
                onChange={(e) => setSLeadHours(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Skema Harga Grosir</label>
              <input
                type="text"
                value={sPriceNote}
                onChange={(e) => setSPriceNote(e.target.value)}
                placeholder="Misal: 12 pcs Rp 45rb, satuan 52rb"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium mb-1">Catatan Verifikasi & Produk</label>
            <textarea
              rows={2}
              value={sNotes}
              onChange={(e) => setSNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setSupplierModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit">
              {editingCandidate ? 'Simpan Perubahan' : 'Simpan Kandidat Supplier'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: 6-POINT FIRST-HAND SUPPLIER CHECKLIST */}
      <Modal
        open={Boolean(checklistCandidate)}
        onClose={() => setChecklistCandidateId(null)}
        title={
          checklistCandidate
            ? `Ceklis Tangan Pertama: ${checklistCandidate.name}`
            : 'Ceklis Tangan Pertama'
        }
        subtitle="Verifikasi apakah kandidat adalah pabrik/distributor utama atau sekadar reseller lapis kedua."
        maxWidth="max-w-xl"
      >
        {checklistCandidate && (
          <div className="space-y-4">
            {(() => {
              const fh = calculateFirstHandScore(checklistCandidate.checklist);
              return (
                <>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <div className="text-xs text-slate-500">Skor Keaslian Tangan Pertama</div>
                      <div className="text-lg font-bold text-slate-900 dark:text-white">
                        {fh.score}/100 · {fh.label}
                      </div>
                    </div>
                    <span className="text-xs text-slate-500">
                      {fh.completedCount} / {fh.totalCount} Kriteria Terpenuhi
                    </span>
                  </div>

                  <div className="space-y-2">
                    {FIRST_HAND_CHECKLIST_META.map((item) => {
                      const checked = checklistCandidate.checklist[item.key];
                      return (
                        <label
                          key={item.key}
                          className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                            checked
                              ? 'border-emerald-500/40 bg-emerald-500/5'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!perms.canEditProductsAndPricing}
                            onChange={() => handleToggleChecklistKey(checklistCandidate, item.key)}
                            className="mt-0.5 rounded border-slate-300"
                          />
                          <div className="flex-1 text-xs">
                            <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between">
                              <span>{item.label}</span>
                              <span className="text-[11px] text-slate-400">+{item.weight} poin</span>
                            </div>
                            <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                              {item.description}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </Modal>

      {/* MODAL: SUPPLIER WA OUTREACH TEMPLATE PICKER */}
      <Modal
        open={Boolean(outreachCandidate)}
        onClose={() => setOutreachCandidate(null)}
        title={
          outreachCandidate ? `Outreach WhatsApp: ${outreachCandidate.name}` : 'Outreach WhatsApp'
        }
        subtitle="Pilih skrip pesan verifikasi untuk dikirim via WhatsApp Gateway / WhatsApp Web."
        maxWidth="max-w-lg"
      >
        {outreachCandidate && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-medium mb-1">
                Nama Produk yang Ingin Ditanyakan (Opsional)
              </label>
              <input
                type="text"
                value={outreachProductHint}
                onChange={(e) => setOutreachProductHint(e.target.value)}
                placeholder="Misal: Rak Bumbu Putar 360"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => launchSupplierOutreach(outreachCandidate, 'CEK_TANGAN_PERTAMA')}
                className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 hover:bg-blue-500/5 cursor-pointer flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    1. Cek Status Tangan Pertama & Pricelist Grosir
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Minta harga bertingkat/MOQ, alamat gudang, dan foto/video real stock.
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => launchSupplierOutreach(outreachCandidate, 'TANYA_RESI_COD')}
                className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 hover:bg-blue-500/5 cursor-pointer flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    2. Tanya Dukungan Resi Otomatis & COD Marketplace
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Pastikan supplier mau cetak label PDF Shopee/TikTok & jam cut-off kirim.
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => launchSupplierOutreach(outreachCandidate, 'ORDER_SAMPLE')}
                className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 hover:bg-blue-500/5 cursor-pointer flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    3. Ajukan Order Sample Uji Kualitas
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Pesan 1–2 pcs sample untuk cek fisik barang, kemasan, dan garansi cacat.
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL: CSV RESEARCH IMPORT */}
      <Modal
        open={csvImportOpen}
        onClose={() => setCsvImportOpen(false)}
        title="Impor Data Riset Produk (CSV)"
        subtitle="Tempel data CSV hasil export riset marketplace untuk langsung dihitung skor winning & kandidat suppliernya."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-3 text-xs">
          <p className="text-slate-500 dark:text-slate-400">
            Format kolom: <code>Nama Produk,Kategori,Harga Jual,Harga Modal,Berat(g),Terjual/Bln,Persaingan(LOW/MEDIUM/HIGH),Nama Supplier,Kota,WhatsApp</code>
          </p>
          <textarea
            rows={7}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px]"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCsvImportOpen(false)}>
              Batal
            </Button>
            <Button
              onClick={() => {
                const res = importResearchCsv(csvText);
                if (res.importedCount > 0) setCsvImportOpen(false);
              }}
            >
              <Upload className="w-3.5 h-3.5" />
              Proses Impor CSV
            </Button>
          </div>
        </div>
      </Modal>

      <WhatsAppQuickModal
        open={Boolean(waModalCtx)}
        onClose={() => setWaModalCtx(null)}
        context={waModalCtx}
      />

      <GosomMapsScraperModal
        open={gmapsModalOpen}
        onClose={() => setGmapsModalOpen(false)}
        defaultKeyword={trendNiche}
        onImportLeads={(leads) => {
          const converted = leads.map((lead) => convertGosomLeadToCandidate(lead));
          const res = importSupplierCandidates(converted);
          if (res.createdCount > 0) {
            setActiveTab('suppliers');
          }
        }}
      />

      <ChromeExtensionScraperModal
        open={extensionModalOpen}
        onClose={() => setExtensionModalOpen(false)}
        onImportJson={(jsonText) => {
          const res = importExtensionJson(jsonText, 'JSON_IMPORT');
          if (res.createdCount > 0 || res.updatedCount > 0) {
            setActiveTab('extension-inbox');
          }
          return res;
        }}
      />

      {/* MODAL: EXTENSION SCRAPE PRODUCT DETAIL, VARIANTS & REAL SHOP */}
      <Modal
        open={Boolean(detailScrapeItem)}
        onClose={() => setDetailScrapeItem(null)}
        title={detailScrapeItem?.title || 'Detail Hasil Scrape'}
        subtitle={
          detailScrapeItem
            ? `${detailScrapeItem.channel} · ${detailScrapeItem.pageType === 'detail' ? 'Halaman Detail' : 'Halaman Pencarian'}${detailScrapeItem.category ? ` · ${detailScrapeItem.category}` : ''}`
            : ''
        }
        maxWidth="max-w-4xl"
      >
        {detailScrapeItem && (() => {
          const safeProdUrl = sanitizeExternalHttpUrl(detailScrapeItem.productUrl);
          const safeShopUrl = sanitizeExternalHttpUrl(detailScrapeItem.shopUrl);
          const gallery = Array.from(
            new Set(
              [detailScrapeItem.imageUrl, ...(detailScrapeItem.images || [])]
                .map((u) => sanitizeExternalHttpUrl(u))
                .filter((u): u is string => Boolean(u))
            )
          );
          const hasRealShop = Boolean(detailScrapeItem.shopName || detailScrapeItem.shopHandle);
          const isPromotedResearch = Boolean(detailScrapeItem.promotedResearchId);
          const isPromotedSupplier = Boolean(detailScrapeItem.promotedSupplierCandidateId);

          return (
            <div className="space-y-4 text-xs">
              {gallery.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {gallery.slice(0, 8).map((imgUrl, idx) => (
                    <img
                      key={`${imgUrl}-${idx}`}
                      src={imgUrl}
                      alt={`${detailScrapeItem.title} ${idx + 1}`}
                      className="w-16 h-16 rounded-lg object-cover border border-slate-200 dark:border-slate-800 shrink-0 bg-slate-100 dark:bg-slate-900"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Harga Pasar</div>
                  <div className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatIDR(detailScrapeItem.price)}
                  </div>
                  {detailScrapeItem.priceMax && detailScrapeItem.priceMax > detailScrapeItem.price && (
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      s/d {formatIDR(detailScrapeItem.priceMax)}
                    </div>
                  )}
                  {detailScrapeItem.originalPrice && detailScrapeItem.originalPrice > detailScrapeItem.price && (
                    <div className="text-[10px] text-slate-400 line-through tabular-nums">
                      {formatIDR(detailScrapeItem.originalPrice)}
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Terjual & Rating</div>
                  <div className="text-sm font-bold tabular-nums">
                    {detailScrapeItem.soldCount > 0
                      ? `${detailScrapeItem.soldCount.toLocaleString('id-ID')} terjual`
                      : detailScrapeItem.soldText || '-'}
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    {detailScrapeItem.rating ? `★ ${detailScrapeItem.rating}/5` : 'Belum ada rating'}
                    {detailScrapeItem.reviewCount ? ` (${detailScrapeItem.reviewCount} ulasan)` : ''}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Stok, Berat & SKU</div>
                  <div className="text-sm font-bold tabular-nums">
                    {detailScrapeItem.stock !== undefined
                      ? detailScrapeItem.stock === 0
                        ? 'Stok Habis'
                        : `Stok ${detailScrapeItem.stock.toLocaleString('id-ID')}`
                      : 'Stok -'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {[
                      detailScrapeItem.weightGrams ? `${detailScrapeItem.weightGrams}g` : '',
                      detailScrapeItem.brand ? `Brand: ${detailScrapeItem.brand}` : '',
                      detailScrapeItem.sku ? `SKU: ${detailScrapeItem.sku}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Detail standar'}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Data Toko Real</div>
                  {hasRealShop ? (
                    <>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {safeShopUrl ? (
                          <a
                            href={safeShopUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            {detailScrapeItem.shopName || `@${detailScrapeItem.shopHandle}`}
                          </a>
                        ) : (
                          detailScrapeItem.shopName || `@${detailScrapeItem.shopHandle}`
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {[
                          detailScrapeItem.shopCity,
                          detailScrapeItem.shopBadge,
                          detailScrapeItem.shopRating ? `★${detailScrapeItem.shopRating}` : '',
                          detailScrapeItem.shopFollowers
                            ? `${detailScrapeItem.shopFollowers} pengikut`
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </>
                  ) : (
                    <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">
                      Nama toko belum terbaca. Buka halaman detail produk lalu kirim ulang.
                    </div>
                  )}
                </div>
              </div>

              {detailScrapeItem.variantGroups && detailScrapeItem.variantGroups.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                    Kelompok Opsi Varian
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {detailScrapeItem.variantGroups.map((grp) => (
                      <div
                        key={grp.name}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                      >
                        <span className="font-semibold">{grp.name}:</span>{' '}
                        <span className="text-slate-500">{grp.options.join(', ')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                  Daftar Varian Lengkap ({detailScrapeItem.variants.length})
                </h4>
                {detailScrapeItem.variants.length === 0 ? (
                  <p className="text-slate-500">
                    Produk ini tidak memiliki pecahan varian atau diambil dari kartu pencarian ringkas.
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-60 overflow-y-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-50 dark:bg-slate-900 text-[11px] text-slate-500 sticky top-0">
                        <tr>
                          <th className="py-2 px-3 font-medium">Varian</th>
                          <th className="py-2 px-3 font-medium">SKU</th>
                          <th className="py-2 px-3 font-medium text-right">Harga</th>
                          <th className="py-2 px-3 font-medium text-right">Stok</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {detailScrapeItem.variants.map((v, idx) => {
                          const safeVarImg = sanitizeExternalHttpUrl(v.imageUrl);
                          return (
                            <tr key={`${v.name}-${idx}`}>
                              <td className="py-2 px-3">
                                <div className="flex items-center gap-2">
                                  {safeVarImg && (
                                    <img
                                      src={safeVarImg}
                                      alt={v.name}
                                      className="w-7 h-7 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                                      referrerPolicy="no-referrer"
                                    />
                                  )}
                                  <div>
                                    <div className="font-medium text-slate-900 dark:text-slate-100">
                                      {v.name}
                                    </div>
                                    {v.attributes && (
                                      <div className="text-[10px] text-slate-400">
                                        {typeof v.attributes === 'string'
                                          ? v.attributes
                                          : Object.entries(v.attributes as Record<string, string>)
                                              .map(([k, val]) => `${k}: ${val}`)
                                              .join(' · ')}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                                {v.sku || '-'}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums">
                                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                  {v.price && v.price > 0 ? formatIDR(v.price) : '-'}
                                </span>
                                {v.originalPrice && v.price && v.originalPrice > v.price && (
                                  <div className="text-[10px] text-slate-400 line-through">
                                    {formatIDR(v.originalPrice)}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums">
                                {v.stock !== undefined ? (
                                  v.stock === 0 ? (
                                    <span className="text-rose-500 font-medium">Habis</span>
                                  ) : (
                                    v.stock.toLocaleString('id-ID')
                                  )
                                ) : (
                                  '-'
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {detailScrapeItem.specifications && detailScrapeItem.specifications.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                    Spesifikasi Produk ({detailScrapeItem.specifications.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    {detailScrapeItem.specifications.map((spec, idx) => (
                      <div key={`${spec.label}-${idx}`} className="flex items-start gap-2">
                        <span className="text-slate-500 min-w-[110px] shrink-0">{spec.label}:</span>
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {spec.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {detailScrapeItem.description && (
                <div className="space-y-1.5">
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                    Deskripsi Produk
                  </h4>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-h-44 overflow-y-auto whitespace-pre-line text-slate-600 dark:text-slate-300 leading-relaxed">
                    {detailScrapeItem.description}
                  </div>
                </div>
              )}

              {detailScrapeItem.reviewHighlights && (
                <div className="space-y-1.5">
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                    Cuplikan Ulasan Pembeli
                  </h4>
                  <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/40 text-slate-700 dark:text-slate-200 leading-relaxed">
                    {detailScrapeItem.reviewHighlights}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {safeProdUrl && (
                    <a
                      href={safeProdUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Buka di {detailScrapeItem.channel}
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {perms.canEditProductsAndPricing && (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!isPromotedSupplier && !hasRealShop}
                        onClick={() => {
                          const cand = promoteExtensionScrapeToSupplier(detailScrapeItem.id);
                          if (cand) {
                            setDetailScrapeItem(null);
                            setActiveTab('suppliers');
                          }
                        }}
                      >
                        <Factory className="w-3.5 h-3.5" />
                        {isPromotedSupplier ? 'Lihat Toko' : '+ Ref. Toko'}
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          const res = promoteExtensionScrapeToResearch(detailScrapeItem.id);
                          if (res) {
                            setDetailScrapeItem(null);
                            setDetailResearchId(res.id);
                            setActiveTab('pipeline');
                          }
                        }}
                      >
                        <PackagePlus className="w-3.5 h-3.5" />
                        {isPromotedResearch ? 'Buka di Pipeline' : '+ Masuk Riset'}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
