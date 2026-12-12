import { useState } from 'react';
import { useAppStore } from '../../stores/useAppStore';
import { requestConfirm } from '../../stores/useConfirmStore';
import {
  BusinessUnitValidationErrors,
  validateBusinessUnitInput,
} from '../../utils/businessUnit';
import { Button, Modal } from '../ui/Primitives';

export function CreateBusinessModal() {
  const open = useAppStore((s) => s.createBusinessOpen);
  const setOpen = useAppStore((s) => s.setCreateBusinessOpen);
  const businesses = useAppStore((s) => s.businesses);
  const addBusiness = useAppStore((s) => s.addBusiness);

  const [name, setName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [city, setCity] = useState('');
  const [taxRatePercent, setTaxRatePercent] = useState('0.5');
  const [defaultAdAllocationPercent, setDefaultAdAllocationPercent] = useState('8');
  const [errors, setErrors] = useState<BusinessUnitValidationErrors>({});

  const resetForm = () => {
    setName('');
    setLegalName('');
    setCity('');
    setTaxRatePercent('0.5');
    setDefaultAdAllocationPercent('8');
    setErrors({});
  };

  const handleClose = () => {
    resetForm();
    setOpen(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name,
      legalName,
      city,
      taxRatePercent: Number(taxRatePercent),
      defaultAdAllocationPercent: Number(defaultAdAllocationPercent),
    };
    const nextErrors = validateBusinessUnitInput(payload, businesses);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    requestConfirm({
      title: `Buat Unit Bisnis "${payload.name.trim()}"?`,
      message: `Unit bisnis baru di ${payload.city.trim()} beserta kanal penjualan default akan dibuat dan langsung diaktifkan.`,
      confirmLabel: 'Ya, Buat & Aktifkan Unit',
      onConfirm: () => {
        const created = addBusiness(payload);
        if (created) {
          resetForm();
          setOpen(false);
        }
      },
    });
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Tambah Unit Bisnis Baru"
      subtitle="Buat profil toko atau badan usaha baru yang langsung aktif dengan kanal penjualan awal."
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label
            htmlFor="biz-unit-name"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Nama Toko / Unit Bisnis
          </label>
          <input
            id="biz-unit-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
            }}
            placeholder="Contoh: Surya Elektro ID"
            className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {errors.name && (
            <p role="alert" className="text-xs text-red-500 mt-1">
              {errors.name}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label
              htmlFor="biz-unit-legal"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Nama Badan Hukum (Opsional)
            </label>
            <input
              id="biz-unit-legal"
              type="text"
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              placeholder="Contoh: PT Surya Niaga Jaya"
              className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label
              htmlFor="biz-unit-city"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Kota Operasional
            </label>
            <input
              id="biz-unit-city"
              type="text"
              value={city}
              onChange={(e) => {
                setCity(e.target.value);
                if (errors.city) setErrors((prev) => ({ ...prev, city: undefined }));
              }}
              placeholder="Contoh: Surabaya"
              className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {errors.city && (
              <p role="alert" className="text-xs text-red-500 mt-1">
                {errors.city}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label
              htmlFor="biz-unit-tax"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Tarif Pajak UMKM (%)
            </label>
            <input
              id="biz-unit-tax"
              type="number"
              step="0.1"
              min="0"
              max="100"
              value={taxRatePercent}
              onChange={(e) => {
                setTaxRatePercent(e.target.value);
                if (errors.taxRatePercent) {
                  setErrors((prev) => ({ ...prev, taxRatePercent: undefined }));
                }
              }}
              className="w-full px-3 py-2 rounded-lg text-sm font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {errors.taxRatePercent && (
              <p role="alert" className="text-xs text-red-500 mt-1">
                {errors.taxRatePercent}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="biz-unit-ad"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Alokasi Iklan Default (%)
            </label>
            <input
              id="biz-unit-ad"
              type="number"
              step="0.5"
              min="0"
              max="100"
              value={defaultAdAllocationPercent}
              onChange={(e) => {
                setDefaultAdAllocationPercent(e.target.value);
                if (errors.defaultAdAllocationPercent) {
                  setErrors((prev) => ({ ...prev, defaultAdAllocationPercent: undefined }));
                }
              }}
              className="w-full px-3 py-2 rounded-lg text-sm font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {errors.defaultAdAllocationPercent && (
              <p role="alert" className="text-xs text-red-500 mt-1">
                {errors.defaultAdAllocationPercent}
              </p>
            )}
          </div>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Mata uang IDR · Zona waktu Asia/Jakarta (WIB) · Kanal Shopee, Tokopedia, TikTok Shop, Website, WhatsApp, dan Manual otomatis disiapkan.
        </p>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <Button type="button" variant="secondary" onClick={handleClose}>
            Batal
          </Button>
          <Button type="submit">Simpan & Aktifkan Unit</Button>
        </div>
      </form>
    </Modal>
  );
}
