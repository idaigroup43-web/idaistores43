import {
  BusinessProfile,
  PrintingCategory,
  PrintingConfig,
  PrintingJobStage,
  PrintingServiceItem,
} from '../types';

export const PRINTING_CATEGORIES: PrintingCategory[] = [
  'Graphic Design',
  'Offset Printing',
  'Digital & Laser',
  'Large Format & Flex',
  'Packaging & Boxes',
  'Signage & Branding',
  'Merchandise & Sublimation',
  'Binding & Finishing',
];

export const PRINTING_STAGES: {
  id: PrintingJobStage;
  label: string;
  short: string;
  tone: 'slate' | 'sky' | 'amber' | 'emerald' | 'rose';
}[] = [
  { id: 'design_pending', label: 'Design & Artwork', short: 'Design', tone: 'slate' },
  { id: 'proof_sent', label: 'Proof Sent', short: 'Proof', tone: 'sky' },
  { id: 'proof_approved', label: 'Approved for Press', short: 'Approved', tone: 'sky' },
  { id: 'printing', label: 'In Printing', short: 'Printing', tone: 'amber' },
  { id: 'finishing', label: 'Cutting & Finishing', short: 'Finishing', tone: 'amber' },
  { id: 'ready', label: 'Ready for Pickup', short: 'Ready', tone: 'emerald' },
  { id: 'delivered', label: 'Delivered', short: 'Delivered', tone: 'emerald' },
  { id: 'cancelled', label: 'Cancelled', short: 'Cancelled', tone: 'rose' },
];

export const DEFAULT_PRINTING_DESIGNERS = [
  'DesignerBilal',
  'Graphic Studio',
  'Senior Designer Sana',
  'Client Provided File',
];

export const DEFAULT_PRESS_OPERATORS = [
  'Ustad Tariq (Offset)',
  'Master Usman (Flex)',
  'Digital Desk Ali',
  'Binding & Finishing Team',
];

export const DEFAULT_PRINTING_MACHINES = [
  'Heidelberg 4-Color Offset',
  'Konica Minolta Digital Press',
  'Large Format Flex Plotter (10ft)',
  'Eco-Solvent Vinyl Printer',
  'UV Flatbed / Laser Cutter',
  'Lamination & Die-Cut Unit',
];

export const DEFAULT_PAPER_STOCKS = [
  '300gsm Art Card (Matte/Gloss)',
  '350gsm Heavy Art Card',
  '135gsm Art Paper',
  '170gsm Art Paper',
  '80gsm Offset Paper (White)',
  'Carbonless NCR Paper (2/3 Ply)',
  'Star Flex 340gsm',
  'Blackout Flex 440gsm',
  'Vinyl Adhesive (White/Clear)',
  'One-Way Vision Perforated Vinyl',
  '300gsm Bleach Packaging Card',
  'Kraft / Corrugated Box Board',
  'PVC ID Card Sheet',
  'Digital Softcopy (AI/CDR/PDF)',
];

export const DEFAULT_FINISHING_OPTIONS = [
  'Matte Lamination',
  'Gloss Lamination',
  'Spot UV Coating',
  'Gold / Silver Foil Stamp',
  'Embossing / Debossing',
  'Round Corners',
  'Die Cutting & Creasing',
  'Numbering & Perforation',
  'Spiral / Wire-O Binding',
  'Center-Pin / Perfect Bind',
  'Flex Eyelets (Rings) & Welding',
  'Sunboard / Forex Mounting',
];

export const DEFAULT_PRINTING_CONFIG: PrintingConfig = {
  jobPrefix: 'JOB-',
  defaultDesignFee: 0,
  defaultTurnaroundDays: 2,
  taxPct: 0,
  designers: [...DEFAULT_PRINTING_DESIGNERS],
  pressOperators: [...DEFAULT_PRESS_OPERATORS],
  machines: [...DEFAULT_PRINTING_MACHINES],
  paperStocks: [...DEFAULT_PAPER_STOCKS],
  finishingOptions: [...DEFAULT_FINISHING_OPTIONS],
};

export function getPrintingConfig(biz?: BusinessProfile): PrintingConfig {
  const raw = biz?.printingConfig;
  if (!raw) return { ...DEFAULT_PRINTING_CONFIG };
  return {
    ...DEFAULT_PRINTING_CONFIG,
    ...raw,
    designers:
      raw.designers && raw.designers.length > 0
        ? raw.designers
        : [...DEFAULT_PRINTING_CONFIG.designers],
    pressOperators:
      raw.pressOperators && raw.pressOperators.length > 0
        ? raw.pressOperators
        : [...DEFAULT_PRINTING_CONFIG.pressOperators],
    machines:
      raw.machines && raw.machines.length > 0
        ? raw.machines
        : [...DEFAULT_PRINTING_CONFIG.machines],
    paperStocks:
      raw.paperStocks && raw.paperStocks.length > 0
        ? raw.paperStocks
        : [...DEFAULT_PRINTING_CONFIG.paperStocks],
    finishingOptions:
      raw.finishingOptions && raw.finishingOptions.length > 0
        ? raw.finishingOptions
        : [...DEFAULT_PRINTING_CONFIG.finishingOptions],
  };
}

function currencyFactor(currency: string): number {
  const c = (currency || 'PKR').toUpperCase();
  if (c === 'OMR' || c === 'BHD' || c === 'KWD') return 0.002;
  if (c === 'USD' || c === 'EUR' || c === 'GBP') return 0.004;
  if (c === 'AED' || c === 'SAR' || c === 'QAR') return 0.015;
  if (c === 'INR') return 0.35;
  return 1;
}

export function createDefaultPrintingServices(currency = 'PKR'): PrintingServiceItem[] {
  const k = currencyFactor(currency);
  const scale = (pkrAmt: number) =>
    Number((pkrAmt * k).toFixed(k < 0.05 ? 3 : k < 1 ? 2 : 0));

  return [
    {
      id: 'prs_logo',
      code: 'GD-01',
      name: 'Logo Design & Brand Identity Kit',
      category: 'Graphic Design',
      pricingUnit: 'flat_fee',
      defaultSize: 'Vector AI / CDR / PDF + PNG',
      defaultPaper: 'Digital Softcopy (AI/CDR/PDF)',
      unitPrice: scale(5000),
      costPrice: scale(1500),
      defaultDesignFee: 0,
      estDays: 2,
      active: true,
      description: '2-3 initial concepts with revisions & print-ready source files.',
    },
    {
      id: 'prs_social',
      code: 'GD-02',
      name: 'Social Media Post / Ad Creative Design',
      category: 'Graphic Design',
      pricingUnit: 'per_piece',
      defaultSize: '1080×1080px / 1080×1350px',
      defaultPaper: 'Digital Softcopy (AI/CDR/PDF)',
      unitPrice: scale(800),
      costPrice: scale(250),
      defaultDesignFee: 0,
      estDays: 1,
      active: true,
      description: 'Instagram, Facebook, or WhatsApp promotional poster design.',
    },
    {
      id: 'prs_layout',
      code: 'GD-03',
      name: 'Brochure / Menu / Catalog Graphic Design',
      category: 'Graphic Design',
      pricingUnit: 'per_piece',
      defaultSize: 'A4 / A3 Custom Spread',
      defaultPaper: 'Digital Softcopy (AI/CDR/PDF)',
      unitPrice: scale(1200),
      costPrice: scale(400),
      defaultDesignFee: 0,
      estDays: 2,
      active: true,
      description: 'Per page artwork composing & color separation setup.',
    },
    {
      id: 'prs_vcard',
      code: 'OF-01',
      name: 'Visiting Cards (1,000 Pcs Box · 350gsm)',
      category: 'Offset Printing',
      pricingUnit: 'per_pack',
      defaultSize: '3.5" × 2.0"',
      defaultPaper: '350gsm Heavy Art Card',
      unitPrice: scale(2800),
      costPrice: scale(1600),
      defaultDesignFee: scale(500),
      estDays: 2,
      active: true,
      description: 'Full color both-sides offset visiting cards with matte lamination.',
    },
    {
      id: 'prs_billbook',
      code: 'OF-02',
      name: 'Bill / Receipt Book NCR (10 Books Set)',
      category: 'Offset Printing',
      pricingUnit: 'per_pack',
      defaultSize: 'A4 / A5 (100 Leaves × 2 Ply)',
      defaultPaper: 'Carbonless NCR Paper (2/3 Ply)',
      unitPrice: scale(6500),
      costPrice: scale(4100),
      defaultDesignFee: scale(500),
      estDays: 3,
      active: true,
      description: 'Serial numbered & perforated NCR invoice/challan books.',
    },
    {
      id: 'prs_flyer',
      code: 'OF-03',
      name: 'A4 Flyers / Pamphlets (1,000 Sheets)',
      category: 'Offset Printing',
      pricingUnit: 'per_pack',
      defaultSize: '8.27" × 11.69" (A4)',
      defaultPaper: '135gsm Art Paper',
      unitPrice: scale(7500),
      costPrice: scale(4800),
      defaultDesignFee: scale(800),
      estDays: 2,
      active: true,
      description: '4-color offset commercial flyers single or double sided.',
    },
    {
      id: 'prs_letterhead',
      code: 'OF-04',
      name: 'Company Letterheads & Envelopes (500 Pcs)',
      category: 'Offset Printing',
      pricingUnit: 'per_pack',
      defaultSize: 'A4 (80gsm / 100gsm)',
      defaultPaper: '80gsm Offset Paper (White)',
      unitPrice: scale(4200),
      costPrice: scale(2500),
      defaultDesignFee: scale(400),
      estDays: 2,
      active: true,
      description: 'Corporate stationery printing on crisp imported offset paper.',
    },
    {
      id: 'prs_digital_sheet',
      code: 'DG-01',
      name: 'Digital Color Print Sheet (12×18" Art Card)',
      category: 'Digital & Laser',
      pricingUnit: 'per_piece',
      defaultSize: '12" × 18" SRA3',
      defaultPaper: '300gsm Art Card (Matte/Gloss)',
      unitPrice: scale(90),
      costPrice: scale(45),
      defaultDesignFee: scale(300),
      estDays: 1,
      active: true,
      description: 'Instant short-run certificates, invitations, stickers, and menus.',
    },
    {
      id: 'prs_idcard',
      code: 'DG-02',
      name: 'PVC ID Cards with Printed Lanyard',
      category: 'Digital & Laser',
      pricingUnit: 'per_piece',
      defaultSize: 'CR80 (85.6mm × 54mm)',
      defaultPaper: 'PVC ID Card Sheet',
      unitPrice: scale(220),
      costPrice: scale(110),
      defaultDesignFee: scale(500),
      estDays: 1,
      active: true,
      description: 'School, office, and event staff PVC cards both-sided.',
    },
    {
      id: 'prs_panaflex',
      code: 'LF-01',
      name: 'PanaFlex / Star Flex Banner Printing',
      category: 'Large Format & Flex',
      pricingUnit: 'per_sqft',
      defaultSize: 'Custom Width × Height (Ft)',
      defaultPaper: 'Star Flex 340gsm',
      unitPrice: scale(45),
      costPrice: scale(22),
      defaultDesignFee: scale(500),
      estDays: 1,
      active: true,
      description: 'High-DPI outdoor/indoor flex banner billed per Square Foot.',
    },
    {
      id: 'prs_vinyl',
      code: 'LF-02',
      name: 'Vinyl Sticker / One-Way Vision Print',
      category: 'Large Format & Flex',
      pricingUnit: 'per_sqft',
      defaultSize: 'Custom Width × Height (Ft)',
      defaultPaper: 'Vinyl Adhesive (White/Clear)',
      unitPrice: scale(95),
      costPrice: scale(48),
      defaultDesignFee: scale(500),
      estDays: 1,
      active: true,
      description: 'Eco-solvent adhesive vinyl for glass branding, vehicles & boards.',
    },
    {
      id: 'prs_standee',
      code: 'SG-01',
      name: 'Roll-Up / X-Banner Standee (2.5 × 5 ft)',
      category: 'Signage & Branding',
      pricingUnit: 'per_piece',
      defaultSize: '2.5ft × 5ft with Aluminum Stand',
      defaultPaper: 'Star Flex 340gsm',
      unitPrice: scale(3500),
      costPrice: scale(2100),
      defaultDesignFee: scale(600),
      estDays: 1,
      active: true,
      description: 'Complete portable display standee with printed media.',
    },
    {
      id: 'prs_signboard',
      code: 'SG-02',
      name: 'Shop Front Backlit / Iron Frame Signboard',
      category: 'Signage & Branding',
      pricingUnit: 'per_sqft',
      defaultSize: 'Custom Shop Fascia (Sq.Ft)',
      defaultPaper: 'Blackout Flex 440gsm',
      unitPrice: scale(350),
      costPrice: scale(210),
      defaultDesignFee: scale(1000),
      estDays: 3,
      active: true,
      description: 'Fabricated iron frame board with backlit flex or 3D acrylic letters.',
    },
    {
      id: 'prs_box',
      code: 'PK-01',
      name: 'Custom Product / Sweet / Food Packaging Box',
      category: 'Packaging & Boxes',
      pricingUnit: 'per_piece',
      defaultSize: 'Custom Die-Cut Dimensions',
      defaultPaper: '300gsm Bleach Packaging Card',
      unitPrice: scale(38),
      costPrice: scale(22),
      defaultDesignFee: scale(1500),
      estDays: 4,
      active: true,
      description: 'Printed box with custom die-cut, creasing, lamination & pasting.',
    },
    {
      id: 'prs_wedding',
      code: 'DG-03',
      name: 'Wedding / Invitation Cards with Envelopes',
      category: 'Digital & Laser',
      pricingUnit: 'per_piece',
      defaultSize: '5" × 7" / 6" × 9"',
      defaultPaper: '300gsm Art Card (Matte/Gloss)',
      unitPrice: scale(110),
      costPrice: scale(55),
      defaultDesignFee: scale(1000),
      estDays: 3,
      active: true,
      description: 'Luxury textured & foil-ready invitation suites.',
    },
    {
      id: 'prs_tshirt',
      code: 'MD-01',
      name: 'Custom T-Shirt / Mug / Shield Printing',
      category: 'Merchandise & Sublimation',
      pricingUnit: 'per_piece',
      defaultSize: 'A4 Front / Back Print',
      defaultPaper: 'Digital Softcopy (AI/CDR/PDF)',
      unitPrice: scale(650),
      costPrice: scale(360),
      defaultDesignFee: scale(300),
      estDays: 2,
      active: true,
      description: 'DTF, sublimation & corporate gift branding.',
    },
    {
      id: 'prs_finishing',
      code: 'FN-01',
      name: 'Post-Press Lamination / Die-Cut / Binding Job',
      category: 'Binding & Finishing',
      pricingUnit: 'per_piece',
      defaultSize: 'As per Sheet / Book',
      defaultPaper: '300gsm Art Card (Matte/Gloss)',
      unitPrice: scale(35),
      costPrice: scale(15),
      defaultDesignFee: 0,
      estDays: 1,
      active: true,
      description: 'Commercial finishing, thermal lamination, wire-o & cutting work.',
    },
  ];
}
