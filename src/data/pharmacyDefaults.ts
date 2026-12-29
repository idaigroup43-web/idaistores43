import {
  BusinessProfile,
  PharmacyBatchRecord,
  PharmacyCategory,
  PharmacyConfig,
  PharmacyMedicineItem,
} from '../types';
import { offsetDaysStr, todayStr } from './store';

export const PHARMACY_CATEGORIES: PharmacyCategory[] = [
  'Tablets & Capsules',
  'Syrups & Suspensions',
  'Antibiotics (Rx)',
  'Injections & IV',
  'Vitamins & Supplements',
  'Ointments & Drops',
  'Baby Care & Nutrition',
  'Surgical & First Aid',
  'Personal Care',
];

export const DEFAULT_PHARMACY_CONFIG: PharmacyConfig = {
  billPrefix: 'RX-',
  drugLicenseNo: 'DL-2026-00412',
  pharmacistName: 'Dr. Ayesha (Pharm-D)',
  expiryAlertDays: 60,
  taxPct: 0,
  allowLooseUnitSale: true,
  blockExpiredSale: true,
  requireDoctorForRx: false,
};

export function getPharmacyConfig(biz?: BusinessProfile): PharmacyConfig {
  const raw = biz?.pharmacyConfig;
  if (!raw) return { ...DEFAULT_PHARMACY_CONFIG };
  return { ...DEFAULT_PHARMACY_CONFIG, ...raw };
}

function currencyFactor(currency: string): number {
  const c = (currency || 'PKR').toUpperCase();
  if (c === 'OMR' || c === 'BHD' || c === 'KWD') return 0.002;
  if (c === 'USD' || c === 'EUR' || c === 'GBP') return 0.004;
  if (c === 'AED' || c === 'SAR' || c === 'QAR') return 0.015;
  if (c === 'INR') return 0.35;
  return 1;
}

function scaleAmt(pkrAmt: number, currency: string): number {
  const k = currencyFactor(currency);
  return Number((pkrAmt * k).toFixed(k < 0.05 ? 3 : k < 1 ? 2 : 0));
}

export function createDefaultPharmacyData(currency = 'PKR'): {
  medicines: PharmacyMedicineItem[];
  batches: PharmacyBatchRecord[];
} {
  const s = (n: number) => scaleAmt(n, currency);
  const medicines: PharmacyMedicineItem[] = [
    {
      id: 'med_panadol',
      brandName: 'Panadol 500mg Tabs (200 Box)',
      genericFormula: 'Paracetamol 500mg',
      manufacturer: 'GSK / Haleon',
      barcode: '896100100101',
      category: 'Tablets & Capsules',
      schedule: 'OTC',
      rackLocation: 'Rack A-1',
      packUnitLabel: 'Box (200 Tabs)',
      looseUnitLabel: 'Tab',
      unitsPerPack: 200,
      minStockUnits: 100,
      active: true,
    },
    {
      id: 'med_augmentin',
      brandName: 'Augmentin 625mg Tabs (12 Pack)',
      genericFormula: 'Amoxicillin 500mg + Clavulanic Acid 125mg',
      manufacturer: 'GSK',
      barcode: '896100100102',
      category: 'Antibiotics (Rx)',
      schedule: 'Rx Prescription',
      rackLocation: 'Rack B-2',
      packUnitLabel: 'Pack (12 Tabs)',
      looseUnitLabel: 'Tab',
      unitsPerPack: 12,
      minStockUnits: 24,
      active: true,
    },
    {
      id: 'med_risek',
      brandName: 'Risek 40mg Capsules (14 Pack)',
      genericFormula: 'Omeprazole 40mg',
      manufacturer: 'Getz Pharma',
      barcode: '896100100103',
      category: 'Tablets & Capsules',
      schedule: 'OTC',
      rackLocation: 'Rack A-4',
      packUnitLabel: 'Pack (14 Caps)',
      looseUnitLabel: 'Cap',
      unitsPerPack: 14,
      minStockUnits: 28,
      active: true,
    },
    {
      id: 'med_azomax',
      brandName: 'Azomax 500mg Tabs (6 Pack)',
      genericFormula: 'Azithromycin 500mg',
      manufacturer: 'Novartis / Sandoz',
      barcode: '896100100104',
      category: 'Antibiotics (Rx)',
      schedule: 'Rx Prescription',
      rackLocation: 'Rack B-4',
      packUnitLabel: 'Pack (6 Tabs)',
      looseUnitLabel: 'Tab',
      unitsPerPack: 6,
      minStockUnits: 12,
      active: true,
    },
    {
      id: 'med_brufen_syr',
      brandName: 'Brufen Syrup 120ml',
      genericFormula: 'Ibuprofen 100mg/5ml',
      manufacturer: 'Abbott',
      barcode: '896100100105',
      category: 'Syrups & Suspensions',
      schedule: 'OTC',
      rackLocation: 'Rack C-1',
      packUnitLabel: 'Bottle',
      looseUnitLabel: 'Bottle',
      unitsPerPack: 1,
      minStockUnits: 10,
      active: true,
    },
    {
      id: 'med_glucophage',
      brandName: 'Glucophage 500mg Tabs (50 Box)',
      genericFormula: 'Metformin HCl 500mg',
      manufacturer: 'Martin Dow',
      barcode: '896100100106',
      category: 'Tablets & Capsules',
      schedule: 'Rx Prescription',
      rackLocation: 'Rack D-3',
      packUnitLabel: 'Box (50 Tabs)',
      looseUnitLabel: 'Tab',
      unitsPerPack: 50,
      minStockUnits: 50,
      active: true,
    },
    {
      id: 'med_surbex',
      brandName: 'Surbex-Z Multivitamin (30 Bottle)',
      genericFormula: 'Vitamin B-Complex + Vitamin C + Zinc',
      manufacturer: 'Abbott',
      barcode: '896100100107',
      category: 'Vitamins & Supplements',
      schedule: 'OTC',
      rackLocation: 'Rack E-2',
      packUnitLabel: 'Bottle (30 Tabs)',
      looseUnitLabel: 'Tab',
      unitsPerPack: 30,
      minStockUnits: 30,
      active: true,
    },
    {
      id: 'med_ceftriaxone',
      brandName: 'Rocephin 1g IV Injection Vial',
      genericFormula: 'Ceftriaxone Sodium 1g',
      manufacturer: 'Roche',
      barcode: '896100100108',
      category: 'Injections & IV',
      schedule: 'Rx Prescription',
      rackLocation: 'Cold Shelf F-1',
      packUnitLabel: 'Vial',
      looseUnitLabel: 'Vial',
      unitsPerPack: 1,
      minStockUnits: 5,
      active: true,
    },
    {
      id: 'med_polyfax',
      brandName: 'Polyfax Skin Ointment 20g',
      genericFormula: 'Polymyxin B + Bacitracin Zinc',
      manufacturer: 'GSK',
      barcode: '896100100109',
      category: 'Ointments & Drops',
      schedule: 'OTC',
      rackLocation: 'Rack C-5',
      packUnitLabel: 'Tube',
      looseUnitLabel: 'Tube',
      unitsPerPack: 1,
      minStockUnits: 8,
      active: true,
    },
    {
      id: 'med_gauze',
      brandName: 'Sterile Crepe Bandage & Cotton Roll',
      genericFormula: 'Surgical First Aid Dressing',
      manufacturer: 'MedCare Surgical',
      barcode: '896100100110',
      category: 'Surgical & First Aid',
      schedule: 'OTC',
      rackLocation: 'Rack G-1',
      packUnitLabel: 'Roll',
      looseUnitLabel: 'Roll',
      unitsPerPack: 1,
      minStockUnits: 12,
      active: true,
    },
  ];

  const today = todayStr();
  const batches: PharmacyBatchRecord[] = [
    {
      id: 'bat_pan_1',
      medicineId: 'med_panadol',
      batchNo: 'PN-4402',
      expiryDate: offsetDaysStr(365),
      supplierName: 'Muller & Phipps',
      purchasePricePerPack: s(680),
      salePricePerPack: s(800), // 4 per tab
      stockUnits: 600,
      createdAt: today,
    },
    {
      id: 'bat_aug_1',
      medicineId: 'med_augmentin',
      batchNo: 'AG-9104',
      expiryDate: offsetDaysStr(210),
      supplierName: 'Premier Distributors',
      purchasePricePerPack: s(430),
      salePricePerPack: s(510),
      stockUnits: 72,
      createdAt: today,
    },
    {
      id: 'bat_ris_1',
      medicineId: 'med_risek',
      batchNo: 'RK-2088',
      expiryDate: offsetDaysStr(280),
      supplierName: 'Getz Direct',
      purchasePricePerPack: s(375),
      salePricePerPack: s(448),
      stockUnits: 84,
      createdAt: today,
    },
    {
      id: 'bat_azo_1',
      medicineId: 'med_azomax',
      batchNo: 'AZ-7731',
      expiryDate: offsetDaysStr(42), // Demonstrates near-expiry alert cleanly!
      supplierName: 'Premier Distributors',
      purchasePricePerPack: s(310),
      salePricePerPack: s(372),
      stockUnits: 30,
      createdAt: today,
    },
    {
      id: 'bat_bru_1',
      medicineId: 'med_brufen_syr',
      batchNo: 'BR-3319',
      expiryDate: offsetDaysStr(320),
      supplierName: 'Muller & Phipps',
      purchasePricePerPack: s(135),
      salePricePerPack: s(165),
      stockUnits: 24,
      createdAt: today,
    },
    {
      id: 'bat_glu_1',
      medicineId: 'med_glucophage',
      batchNo: 'GL-5102',
      expiryDate: offsetDaysStr(400),
      supplierName: 'City Medicos',
      purchasePricePerPack: s(255),
      salePricePerPack: s(300),
      stockUnits: 200,
      createdAt: today,
    },
    {
      id: 'bat_sur_1',
      medicineId: 'med_surbex',
      batchNo: 'SB-8820',
      expiryDate: offsetDaysStr(290),
      supplierName: 'Abbott Wholesale',
      purchasePricePerPack: s(540),
      salePricePerPack: s(660),
      stockUnits: 90,
      createdAt: today,
    },
    {
      id: 'bat_cef_1',
      medicineId: 'med_ceftriaxone',
      batchNo: 'RC-1190',
      expiryDate: offsetDaysStr(180),
      supplierName: 'Hospital Supply Co',
      purchasePricePerPack: s(740),
      salePricePerPack: s(890),
      stockUnits: 16,
      createdAt: today,
    },
    {
      id: 'bat_pol_1',
      medicineId: 'med_polyfax',
      batchNo: 'PF-6601',
      expiryDate: offsetDaysStr(340),
      supplierName: 'Premier Distributors',
      purchasePricePerPack: s(145),
      salePricePerPack: s(175),
      stockUnits: 20,
      createdAt: today,
    },
    {
      id: 'bat_gau_1',
      medicineId: 'med_gauze',
      batchNo: 'SR-901',
      expiryDate: offsetDaysStr(720),
      supplierName: 'MedCare Surgical',
      purchasePricePerPack: s(95),
      salePricePerPack: s(130),
      stockUnits: 35,
      createdAt: today,
    },
  ];

  return { medicines, batches };
}

export function getDaysUntilExpiry(expiryDate: string): number {
  if (!expiryDate) return 9999;
  const parsed = new Date(expiryDate.length === 7 ? `${expiryDate}-28` : expiryDate);
  if (Number.isNaN(parsed.getTime())) return 9999;
  const diffMs = parsed.getTime() - Date.now();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}
