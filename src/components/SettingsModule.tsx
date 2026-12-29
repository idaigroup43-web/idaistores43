import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Building2,
  Calculator,
  Check,
  ChevronDown,
  ChevronRight,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  FolderTree,
  Info,
  KeyRound,
  Lock,
  Package,
  Plane,
  Plus,
  RotateCcw,
  Save,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  AppDatabase,
  AppSettings,
  BusinessProfile,
  CustomFieldEntry,
  DocItemSettings,
  FirmRecord,
  TaxRateEntry,
} from '../types';
import { getBizFirms, uid } from '../data/store';
import {
  ALL_CURRENCY_CODES,
  convertBetweenCurrencies,
  DEFAULT_RATES_PER_USD,
  getCurrencyForCountry,
  GLOBAL_COUNTRY_OPTIONS,
  GLOBAL_CURRENCIES,
} from '../data/currencies';
import { createDefaultTravelPackages } from '../data/travelDefaults';
import { WhatsAppLinkCard } from './WhatsAppLinkCard';

export const SETTINGS_INVOICE_TYPES = [
  'Sale Invoice',
  'Purchase Invoice',
  'Sale Order',
  'Purchase Order',
  'Sale Return',
  'Purchase Return',
  'Sale Quotation',
  'Delivery Challan',
  'Production',
  'Proforma Invoice',
  'Expense',
  'Jewellery Sale Invoice',
  'Jewellery Purchase Invoice',
  'Job Work Out',
  'Job Work In',
  'Sale Fixed Assets',
  'Purchase Fixed Assets',
  'Visa',
  'Commission Invoice',
  'TCF',
  'Proposal',
  'Contract',
] as const;

export const ITEM_TABLE_COLUMN_KEYS = [
  'SR',
  'IMAGE',
  'CATEGORY',
  'ITEM',
  'SECONDARY NAME',
  'Item Desc',
  'ITEM CODE',
  'Custom Field 1',
  'Custom Field 2',
  'Custom Field 3',
  'Custom Field 4',
  'Custom Field 5',
  'Custom Field 6',
  'Serial No',
  'BATCH NO',
  'MODEL NO',
  'SIZE',
  'Mfg Date',
  'Expiry Date',
  'PRIMARY QTY',
  'UNIT',
  'SEC. QTY',
  'FREE QTY',
  'MRP',
  'PRICE/UNIT',
  'DISC %',
  'DISC AMT',
  'EXTRA DISC AMT',
  'SERVICE CHARGE',
  'TAXABLE AMT',
  'TAX',
  'TAX AMT',
  'TAX TYPE',
  'AMOUNT',
  'PURCHASE PRICE',
] as const;

const SUMMARY_CARD_KEYS = [
  'Document Summary',
  'Total Items',
  'Total Quantity',
  'Total Discount',
  'Additional Discount',
  'Total Tax',
  'Total Service Charge',
  'Tax',
  'Total Amount',
] as const;

const PARTY_INFO_KEYS = ['Party Name', 'Billing Name', 'Billing Address', 'Party Group'] as const;

const SHIPPING_INFO_KEYS = [
  'E-way Bill Number',
  'State of Supply',
  'PO Number',
  'PO Date',
  'Shipping Address',
] as const;

const DOCUMENT_DETAILS_KEYS = [
  'Document Number',
  'Manual Bill Number',
  'Document Date',
  'Document Time',
  'Due Date',
] as const;

const DELIVERY_INFO_KEYS = [
  'Delivery Information',
  'Transport Name',
  'Vehicle Number',
  'Delivery Date',
  'Delivery Location',
  'Description/Notes',
] as const;

const PAYMENT_INFO_KEYS = [
  'Payment Information',
  'Payment Type',
  'Bank Account',
  'Cheque Number',
  'Cheque Date',
  'Paid/Received Amount',
  'Balance Amount',
  'Customer Balance',
  'Tax Summary',
] as const;

const DEFAULT_TRANSACTION_NAMES: Record<string, string> = {
  'Sale Invoice': 'Tax Invoice',
  'Sale Quotation': 'Quotation',
  'Sales Order': 'Sales Order',
  'Sale Return': 'Credit Note',
  'Sale FA': 'Sale FA',
  'Purchase Invoice': 'Bill',
  'Purchase Order': 'Purchase Order',
  'Purchase Return': 'Debit Note',
  'Purchase FA': 'Purchase FA',
  'Delivery Challan': 'Delivery Challan',
  Production: 'Production',
  Expense: 'Expense',
  POS: 'POS',
  'Proforma Invoice': 'Proforma Invoice',
  'Jewellery Sale Invoice': 'Jewellery Sale',
  'Commission Invoice': 'Commission Invoice',
  'Job Work Out': 'Job Work Out',
  'Job Work In': 'Job Work In',
};

const DEFAULT_PARTY_SECTION_LABELS: Record<string, string> = {
  'Sale Invoice': 'Bill To',
  'Sale Quotation': 'Quotation For',
  'Sales Order': 'Order From',
  'Sale Return': 'Return From',
  'Delivery Challan': 'Delivery Challan For',
  'Proforma Invoice': 'Proforma Invoice For',
  'Purchase Invoice': 'Bill From',
  'Purchase Order': 'Order To',
  'Purchase Return': 'Return To',
};

const DEFAULT_PAYMENT_TERMS = [
  { id: 'pt-2', label: '2 days', days: 2 },
  { id: 'pt-5', label: '5 days', days: 5 },
  { id: 'pt-7', label: '7 days', days: 7 },
  { id: 'pt-15', label: '15 days', days: 15 },
  { id: 'pt-30', label: '30 days', days: 30 },
];

export function createDefaultDocItemSettings(): DocItemSettings {
  return {
    itemTableEnabled: true,
    itemTableColumns: {
      SR: true,
      IMAGE: false,
      CATEGORY: false,
      ITEM: true,
      'SECONDARY NAME': false,
      'Item Desc': false,
      'ITEM CODE': false,
      'Custom Field 1': false,
      'Custom Field 2': false,
      'Custom Field 3': false,
      'Custom Field 4': false,
      'Custom Field 5': false,
      'Custom Field 6': false,
      'Serial No': false,
      'BATCH NO': false,
      'MODEL NO': false,
      SIZE: false,
      'Mfg Date': false,
      'Expiry Date': false,
      'PRIMARY QTY': true,
      UNIT: true,
      'SEC. QTY': true,
      'FREE QTY': false,
      MRP: false,
      'PRICE/UNIT': true,
      'DISC %': true,
      'DISC AMT': true,
      'EXTRA DISC AMT': false,
      'SERVICE CHARGE': false,
      'TAXABLE AMT': false,
      TAX: true,
      'TAX AMT': true,
      'TAX TYPE': true,
      AMOUNT: true,
      'PURCHASE PRICE': true,
    },
    itemTableCustomFields: [],
    summaryCardEnabled: true,
    summaryCardFields: {
      'Document Summary': true,
      'Total Items': true,
      'Total Quantity': true,
      'Total Discount': true,
      'Additional Discount': true,
      'Total Tax': true,
      'Total Service Charge': true,
      Tax: true,
      'Total Amount': true,
    },
    partyInfoEnabled: true,
    partyInfoFields: {
      'Party Name': true,
      'Billing Name': true,
      'Billing Address': true,
      'Party Group': false,
    },
    partyInfoCustomFields: [],
    shippingInfoEnabled: false,
    shippingInfoFields: {
      'E-way Bill Number': true,
      'State of Supply': true,
      'PO Number': true,
      'PO Date': true,
      'Shipping Address': true,
    },
    shippingInfoCustomFields: [],
    documentDetailsEnabled: true,
    documentDetailsFields: {
      'Document Number': true,
      'Manual Bill Number': false,
      'Document Date': true,
      'Document Time': true,
      'Due Date': true,
    },
    docNumberPrefixes: [],
    docNumberSuffixes: [],
    documentDetailsCustomFields: [],
    documentFooterEnabled: true,
    documentFooterFields: {
      'Document Summary': true,
    },
    deliveryInfoEnabled: true,
    deliveryInfoFields: {
      'Delivery Information': true,
      'Transport Name': true,
      'Vehicle Number': true,
      'Delivery Date': true,
      'Delivery Location': true,
      'Description/Notes': true,
    },
    paymentInfoEnabled: true,
    paymentInfoFields: {
      'Payment Information': true,
      'Payment Type': true,
      'Bank Account': true,
      'Cheque Number': true,
      'Cheque Date': true,
      'Paid/Received Amount': true,
      'Balance Amount': true,
      'Customer Balance': true,
      'Tax Summary': true,
    },
  };
}

export function createDefaultAppSettings(): AppSettings {
  return {
    general: {
      enableGodownTransfer: false,
      enablePasscode: false,
      passcode: '',
      enableMultiCurrency: false,
      supportedCurrencies: ['PKR', 'USD', 'AED', 'SAR'],
      manufacturing: false,
      categoryHierarchy: true,
      restaurantMode: false,
      printingPressMode: false,
      pizzaShopMode: false,
      pharmacyMode: false,
      partyLending: false,
      batchTracking: false,
      partyWiseItemRate: false,
      travelButton: false,
      multiFirm: false,
      deliveryChallan: false,
      serialNoTracking: false,
      simpleUnitMode: false,
      saleLinesStartInSecondaryUnit: false,
      partyCode: false,
      partyCustomFields: [],
      customFormulas: false,
      itemAssetTracking: false,
      blockNegativeStock: true,
      blockSaleBelowPurchase: true,
      posShowPurchasePrice: true,
      posShowMrpLabel: false,
      posShowOnlyInStock: false,
      defaultCashTxn: {
        sales: true,
        purchase: true,
        expenseOtherIncome: true,
        misc: false,
      },
      manualPurchaseInvNo: false,
      manualSaleInvNo: false,
      manualBillNoOnInvoices: false,
      manualExpenseNo: false,
      manualSaleOrderNo: false,
      fixedAssets: false,
      otherIncome: false,
      production: false,
      pettyCash: true,
      settlementDiscountOnPayments: false,
      paymentProcessedBy: false,
      paymentReceiptNumberFormat: 'REC-',
      documentTracking: false,
      brokerage: false,
      projectManagement: false,
      hrModule: true,
      employeeAssets: true,
      payrollManagement: true,
      hrExpiryAlertDays: 30,
      hrWorkingDaysPerMonth: 30,
      hrDailyWorkingHours: 8,
      hrWeeklyOffDays: ['Fri'],
      hrEmpCodePrefix: 'EMP-',
      hrAutoPostPayrollExpense: true,
      hrAutoPostCompanyExpense: true,
      hrIncludeClaimsInPayroll: true,
      calculateSalePriceFromMrp: false,
      showItemDescOnInvoice: false,
      paymentReminderEnabled: false,
      paymentReminderDays: 7,
      paymentReminderTemplate:
        'Dear {{customerName}}, your payment of {{amount}} is pending since {{days}} days. Kindly clear your balance. Thank you — {{businessName}}',
    },
    customItemFields: [],
    itemSettingsByType: {
      'Sale Invoice': createDefaultDocItemSettings(),
    },
    invoice: {
      transactionNames: { ...DEFAULT_TRANSACTION_NAMES },
      partySectionLabels: { ...DEFAULT_PARTY_SECTION_LABELS },
      whatsappEnabled: false,
      whatsappAutoSend: false,
      whatsappTemplate:
        'Hi {{customerName}}, your invoice #{{invoiceNumber}} and amount {{amount}}.',
      footersByType: {
        'Sale Invoice': {
          enabled: true,
          openingNote:
            'After Compliments,\n\n*Subject:* Quotation for {{customerName}}\n\nWith reference to the above subject, we are pleased to submit our quotation as detailed below:',
          sections: [
            {
              id: 'sec-1',
              title: 'Terms & Conditions',
              body: 'Thank you for your business with us!',
            },
          ],
          closingNote: '',
        },
      },
      showReceiverSignature: true,
      showAuthorizedSignatory: true,
      signatureTemplate: 'For {{businessName}}:\nAuthorized Signatory',
      signatureImageHeight: 56,
      pageFooterText: '',
      footerTextSize: 'Medium',
      paymentTerms: [...DEFAULT_PAYMENT_TERMS],
      printPaymentAcknowledgement: false,
      hideItemTaxColumnsOnPrint: false,
      hideTaxDetailsWhenNoTax: false,
      companyNameColorOnPrint: false,
      eInvoiceQr: false,
    },
    taxes: {
      enableVat: true,
      additionalCessOnItem: false,
      reverseCharge: false,
      enablePlaceOfSupply: true,
      compositeScheme: false,
      enableManageTcsRates: false,
      enableManageTdsRates: false,
      tdsRates: [
        { id: 'tds-1', name: 'Contractor Payment', section: '194C', rate: 1 },
        { id: 'tds-2', name: 'Professional Services', section: '194J', rate: 10 },
      ],
      tcsRates: [
        { id: 'tcs-1', name: 'Sale of Goods', section: '206C(1H)', rate: 0.1 },
      ],
    },
    accounting: {
      enableAccounting: false,
      accountingMethod: 'Accrual',
      fiscalYearStartMonth: 'July',
    },
    additional: {
      taxNumber: '',
      dateFormat: 'DD-MMM-YYYY',
      decimalPlaces: 2,
    },
  };
}

export function getBizAppSettings(biz?: BusinessProfile): AppSettings {
  const def = createDefaultAppSettings();
  const s = biz?.appSettings;
  if (!s) return def;
  return {
    general: {
      ...def.general,
      ...(s.general || {}),
      restaurantMode: false,
      printingPressMode: false,
      pizzaShopMode: false,
      pharmacyMode: false,
    },
    customItemFields: s.customItemFields || def.customItemFields,
    itemSettingsByType: { ...def.itemSettingsByType, ...(s.itemSettingsByType || {}) },
    invoice: {
      ...def.invoice,
      ...(s.invoice || {}),
      transactionNames: {
        ...def.invoice.transactionNames,
        ...(s.invoice?.transactionNames || {}),
      },
      partySectionLabels: {
        ...def.invoice.partySectionLabels,
        ...(s.invoice?.partySectionLabels || {}),
      },
      footersByType: {
        ...def.invoice.footersByType,
        ...(s.invoice?.footersByType || {}),
      },
      paymentTerms:
        s.invoice?.paymentTerms && s.invoice.paymentTerms.length > 0
          ? s.invoice.paymentTerms
          : def.invoice.paymentTerms,
    },
    taxes: { ...def.taxes, ...(s.taxes || {}) },
    accounting: { ...def.accounting, ...(s.accounting || {}) },
    additional: { ...def.additional, ...(s.additional || {}) },
  };
}

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel?: string;
}> = ({ checked, onChange, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
      checked ? 'bg-[var(--app-primary)]' : 'bg-slate-200'
    }`}
  >
    <span
      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
        checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
      }`}
    />
  </button>
);

const InfoTip: React.FC<{ text: string }> = ({ text }) => (
  <span className="relative group inline-flex items-center ml-1.5 align-middle">
    <Info className="w-3.5 h-3.5 text-slate-400 hover:text-indigo-600 cursor-help" />
    <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 z-40 w-56 px-2.5 py-1.5 rounded-lg bg-[var(--app-primary)] text-white text-[11px] leading-snug shadow-lg font-normal">
      {text}
    </span>
  </span>
);

type SettingsTabId =
  | 'general'
  | 'item_settings'
  | 'invoice'
  | 'taxes'
  | 'accounting'
  | 'additional';

interface SettingsModuleProps {
  db: AppDatabase;
  biz: BusinessProfile;
  onSaveSettings: (
    bizPatch: Partial<BusinessProfile>,
    authPatch: { username: string; password: string }
  ) => void;
  onSwitchBiz?: (bizId: string) => void;
  onCreateBiz?: (name: string) => void;
  onRenameBiz?: (bizId: string, newName: string) => void;
  onDeleteBiz?: (bizId: string) => void;
  onClose?: () => void;
  onAfterSave?: () => void;
}

export const SettingsModule: React.FC<SettingsModuleProps> = ({
  db,
  biz,
  onSaveSettings,
  onSwitchBiz,
  onCreateBiz,
  onRenameBiz,
  onDeleteBiz,
  onClose,
  onAfterSave,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>('general');
  const [settings, setSettings] = useState<AppSettings>(() => getBizAppSettings(biz));
  const [selectedInvoiceType, setSelectedInvoiceType] = useState<string>('Sale Invoice');

  // Business Profile & Login Credentials (in Additional + Multi Firm modal)
  const [bizName, setBizName] = useState(biz.name);
  const [country, setCountry] = useState(biz.country || 'Pakistan');
  const [currency, setCurrency] = useState(biz.currency);
  const [exchangeRates, setExchangeRates] = useState<Record<string, number>>(() => ({
    ...DEFAULT_RATES_PER_USD,
    ...(biz.travelExchangeRates || {}),
  }));
  const [phone, setPhone] = useState(biz.phone);
  const [address, setAddress] = useState(biz.address);
  const [taxRate, setTaxRate] = useState(String(biz.taxRate ?? 0));
  const [username, setUsername] = useState(db.auth.username);
  const [password, setPassword] = useState(db.auth.password);
  const [showPass, setShowPass] = useState(false);

  // Toast / Feedback & Confirm Save modal
  const [savedNotice, setSavedNotice] = useState('');
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);

  // Sub-modals & expandable state
  const [passcodeModalOpen, setPasscodeModalOpen] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState(settings.general.passcode || '');
  const [defaultCashModalOpen, setDefaultCashModalOpen] = useState(false);
  const [partyCustomExpanded, setPartyCustomExpanded] = useState(false);
  const [newPartyFieldLabel, setNewPartyFieldLabel] = useState('');
  const [newPartyFieldType, setNewPartyFieldType] = useState<'Text' | 'Number' | 'Date'>('Text');

  // Multi-firm (branches within the same Business ID)
  const [firms, setFirms] = useState<FirmRecord[]>(() => getBizFirms(biz));
  const [activeFirmId, setActiveFirmId] = useState<string>(
    () => biz.activeFirmId || getBizFirms(biz)[0]?.id || 'firm-default'
  );
  const [addFirmModalOpen, setAddFirmModalOpen] = useState(false);
  const [newFirmName, setNewFirmName] = useState('');
  const [newFirmTax, setNewFirmTax] = useState('');
  const [newFirmPhone, setNewFirmPhone] = useState('');
  const [newFirmAddress, setNewFirmAddress] = useState('');
  const [editingFirm, setEditingFirm] = useState<FirmRecord | null>(null);

  // Custom Item Field input
  const [customItemModalOpen, setCustomItemModalOpen] = useState(false);
  const [newItemFieldLabel, setNewItemFieldLabel] = useState('');
  const [newItemFieldType, setNewItemFieldType] = useState<'Text' | 'Number' | 'Date'>('Text');

  // Item Settings inline custom field inputs per section
  const [tableCustomLabel, setTableCustomLabel] = useState('');
  const [tableCustomType, setTableCustomType] = useState<'Text' | 'Number' | 'Date'>('Text');
  const [tableCustomEnabled, setTableCustomEnabled] = useState(true);

  const [partyCustomLabel, setPartyCustomLabel] = useState('');
  const [partyCustomType, setPartyCustomType] = useState<'Text' | 'Number' | 'Date'>('Text');
  const [partyCustomEnabled, setPartyCustomEnabled] = useState(true);

  const [shipCustomLabel, setShipCustomLabel] = useState('');
  const [shipCustomType, setShipCustomType] = useState<'Text' | 'Number' | 'Date'>('Text');
  const [shipCustomEnabled, setShipCustomEnabled] = useState(true);

  const [docPrefixInput, setDocPrefixInput] = useState('');
  const [docSuffixInput, setDocSuffixInput] = useState('');
  const [docCustomLabel, setDocCustomLabel] = useState('');
  const [docCustomType, setDocCustomType] = useState<'Text' | 'Number' | 'Date'>('Text');
  const [docCustomEnabled, setDocCustomEnabled] = useState(true);

  // Invoice payment terms add inputs
  const [newTermLabel, setNewTermLabel] = useState('');
  const [newTermDays, setNewTermDays] = useState('');

  // Tax rate manager modal ('tds' | 'tcs' | null)
  const [taxModalKind, setTaxModalKind] = useState<'tds' | 'tcs' | null>(null);
  const [newTaxName, setNewTaxName] = useState('');
  const [newTaxSection, setNewTaxSection] = useState('');
  const [newTaxRateVal, setNewTaxRateVal] = useState('');

  const flashNotice = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(''), 2800);
  };

  const docSettings: DocItemSettings = useMemo(() => {
    const existing = settings.itemSettingsByType[selectedInvoiceType];
    const base = createDefaultDocItemSettings();
    if (!existing) return base;
    return {
      ...base,
      ...existing,
      itemTableColumns: { ...base.itemTableColumns, ...(existing.itemTableColumns || {}) },
      summaryCardFields: { ...base.summaryCardFields, ...(existing.summaryCardFields || {}) },
      partyInfoFields: { ...base.partyInfoFields, ...(existing.partyInfoFields || {}) },
      shippingInfoFields: { ...base.shippingInfoFields, ...(existing.shippingInfoFields || {}) },
      documentDetailsFields: {
        ...base.documentDetailsFields,
        ...(existing.documentDetailsFields || {}),
      },
      documentFooterFields: {
        ...base.documentFooterFields,
        ...(existing.documentFooterFields || {}),
      },
      deliveryInfoFields: { ...base.deliveryInfoFields, ...(existing.deliveryInfoFields || {}) },
      paymentInfoFields: { ...base.paymentInfoFields, ...(existing.paymentInfoFields || {}) },
    };
  }, [settings.itemSettingsByType, selectedInvoiceType]);

  const updateDocSettings = (updater: (cur: DocItemSettings) => DocItemSettings) => {
    setSettings((prev) => ({
      ...prev,
      itemSettingsByType: {
        ...prev.itemSettingsByType,
        [selectedInvoiceType]: updater(docSettings),
      },
    }));
  };

  const activeFooter = useMemo(() => {
    const f = settings.invoice.footersByType[selectedInvoiceType];
    if (f) return f;
    return {
      enabled: true,
      openingNote: '',
      sections: [
        {
          id: uid(),
          title: 'Terms & Conditions',
          body: 'Thank you for your business with us!',
        },
      ],
      closingNote: '',
    };
  }, [settings.invoice.footersByType, selectedInvoiceType]);

  const updateActiveFooter = (
    updater: (cur: typeof activeFooter) => typeof activeFooter
  ) => {
    setSettings((prev) => ({
      ...prev,
      invoice: {
        ...prev.invoice,
        footersByType: {
          ...prev.invoice.footersByType,
          [selectedInvoiceType]: updater(activeFooter),
        },
      },
    }));
  };

  const updateGeneral = (patch: Partial<AppSettings['general']>) => {
    setSettings((prev) => ({
      ...prev,
      general: { ...prev.general, ...patch },
    }));
  };

  const executeSaveSettings = (triggerRedirect = true) => {
    const cleanUser = username.trim() || db.auth.username;
    const cleanPass = password || db.auth.password;
    onSaveSettings(
      {
        name: bizName.trim() || biz.name,
        country,
        currency: currency.trim().toUpperCase() || getCurrencyForCountry(country),
        travelExchangeRates: exchangeRates,
        phone: phone.trim(),
        address: address.trim(),
        taxRate: Number(taxRate) || 0,
        firms,
        activeFirmId,
        appSettings: {
          ...settings,
          general: {
            ...settings.general,
            restaurantMode: false,
            printingPressMode: false,
            pizzaShopMode: false,
            pharmacyMode: false,
          },
        },
        ...(settings.general.travelButton && (!biz.travelPackages || biz.travelPackages.length === 0)
          ? { travelPackages: createDefaultTravelPackages(currency.trim().toUpperCase() || biz.currency) }
          : {}),
        companyAuth: {
          username: cleanUser,
          password: cleanPass,
        },
      },
      {
        username: cleanUser,
        password: cleanPass,
      }
    );
    flashNotice('Settings saved successfully!');
    if (triggerRedirect && onAfterSave) {
      onAfterSave();
    }
  };

  const handleSave = () => {
    setConfirmSaveOpen(true);
  };

  const handleReset = () => {
    setSettings(createDefaultAppSettings());
    flashNotice('Settings reset to defaults. Click Save to apply.');
  };

  const whatsappPreview = useMemo(() => {
    return settings.invoice.whatsappTemplate
      .replace(/\{\{customerName\}\}/g, 'John Doe')
      .replace(/\{\{invoiceNumber\}\}/g, 'INV-1001')
      .replace(/\{\{amount\}\}/g, `${currency || 'PKR'} 1,250.00`);
  }, [settings.invoice.whatsappTemplate, currency]);

  const SIDEBAR_TABS: { id: SettingsTabId; label: string }[] = [
    { id: 'general', label: 'General' },
    { id: 'item_settings', label: 'Item Settings' },
    { id: 'invoice', label: 'Invoice' },
    { id: 'taxes', label: 'Taxes & VAT' },
    { id: 'accounting', label: 'Accounting' },
    { id: 'additional', label: 'Additional' },
  ];

  const renderInvoiceTypeBar = () => (
    <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-3 flex flex-col gap-1.5">
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
        INVOICE TYPE:
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[260px]">
          <select
            value={selectedInvoiceType}
            onChange={(e) => setSelectedInvoiceType(e.target.value)}
            className="w-full appearance-none px-3.5 py-2 pr-9 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            {SETTINGS_INVOICE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <Info className="w-3.5 h-3.5 text-slate-400" />
          <span>Configure settings for this document type</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col min-h-[78vh]">
      {/* Main Split Container */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        {/* Left Vertical Navigation */}
        <aside className="w-full md:w-52 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 bg-white flex flex-col">
          <div className="px-4 py-4 flex items-center gap-2.5 border-b border-slate-100">
            <Settings className="w-4 h-4 text-indigo-600" />
            <span className="text-base font-bold text-slate-900">Settings</span>
          </div>
          <nav className="p-2 flex md:flex-col gap-1 overflow-x-auto">
            {SIDEBAR_TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`text-left px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-indigo-50/70 text-indigo-600 border border-indigo-400'
                      : 'text-slate-700 hover:bg-slate-50 border border-transparent'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right Content Area */}
        <div className="flex-1 flex flex-col min-w-0 bg-white relative">
          {/* Top-right Close Button */}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Close Settings"
              className="absolute top-3 right-3 z-20 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {/* Sticky Invoice Type Bar for Item Settings & Invoice */}
          {(activeTab === 'item_settings' || activeTab === 'invoice') && renderInvoiceTypeBar()}

          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            {/* =====================================================
                TAB 1: GENERAL
               ===================================================== */}
            {activeTab === 'general' && (
              <div className="space-y-5 max-w-5xl">
                {/* Stock Transfer Between Godowns */}
                <section className="space-y-3 pb-4 border-b border-slate-100">
                  <h3 className="text-sm font-bold text-slate-900">
                    Stock Transfer Between Godowns
                  </h3>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 flex items-start gap-2.5">
                    <Info className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-slate-800">
                        Stock Transfer Between Godowns
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Manage all your stores/godowns and transfer stock seamlessly between them.
                        Using this feature, you can transfer stock between stores/godowns and
                        manage your inventory more efficiently.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 pt-1">
                    <span className="text-xs font-semibold text-slate-800">
                      Enable Godown Transfer
                    </span>
                    <ToggleSwitch
                      checked={settings.general.enableGodownTransfer}
                      onChange={(v) => updateGeneral({ enableGodownTransfer: v })}
                    />
                  </div>
                </section>

                {/* Enable Passcode for edit/delete */}
                <section className="pb-4 border-b border-slate-100 flex flex-wrap items-center gap-4">
                  <ToggleSwitch
                    checked={settings.general.enablePasscode}
                    onChange={(v) => {
                      updateGeneral({ enablePasscode: v });
                      if (v && !settings.general.passcode) setPasscodeModalOpen(true);
                    }}
                  />
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      Enable Passcode for edit/delete
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Require passcode for sensitive actions
                      {settings.general.passcode ? ' (Passcode configured)' : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPasscodeInput(settings.general.passcode || '');
                      setPasscodeModalOpen(true);
                    }}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                  >
                    {settings.general.passcode ? 'Change Passcode' : 'Set Passcode'}
                  </button>
                </section>

                {/* Enable Multi-Currency */}
                <section className="space-y-3 pb-4 border-b border-slate-100">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      Global Multi-Currency &amp; Exchange Rates
                    </h3>
                    <span className="text-xs font-semibold text-slate-500">
                      Company Base: <strong className="text-slate-900">{currency}</strong> ({country})
                    </span>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 flex items-start gap-2.5">
                    <Info className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-slate-800">
                        International Multi-Currency &amp; Custom Rate Conversion
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Your primary currency follows your Company Country ({country} → {currency}). When tickets or supplier bills are in another currency (e.g. OMR, SAR, USD, GBP), they auto-convert using international rates or your custom rates below.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <span className="text-xs font-semibold text-slate-800">Enable Multi-Currency</span>
                    <ToggleSwitch
                      checked={settings.general.enableMultiCurrency}
                      onChange={(v) => updateGeneral({ enableMultiCurrency: v })}
                    />
                    {settings.general.enableMultiCurrency && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                        <span>Active:</span>
                        {[
                          'OMR',
                          'PKR',
                          'SAR',
                          'AED',
                          'QAR',
                          'KWD',
                          'BHD',
                          'USD',
                          'GBP',
                          'EUR',
                          'INR',
                          'CAD',
                          'AUD',
                          'TRY',
                        ].map((cur) => {
                          const on = settings.general.supportedCurrencies.includes(cur);
                          return (
                            <button
                              key={cur}
                              type="button"
                              onClick={() => {
                                const list = settings.general.supportedCurrencies;
                                updateGeneral({
                                  supportedCurrencies: on
                                    ? list.filter((c) => c !== cur)
                                    : [...list, cur],
                                });
                              }}
                              className={`px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer ${
                                on
                                  ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                                  : 'bg-white border-slate-200 text-slate-500'
                              }`}
                            >
                              {cur}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {settings.general.enableMultiCurrency && (
                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 mt-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            Exchange Rates (International Defaults / Custom Rate per 1 USD)
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Customize any currency rate below or reset to international market rates.
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setExchangeRates({ ...DEFAULT_RATES_PER_USD })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset International Rates</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                        {Array.from(
                          new Set([
                            currency,
                            ...settings.general.supportedCurrencies,
                            ...ALL_CURRENCY_CODES.slice(0, 12),
                          ])
                        )
                          .filter(Boolean)
                          .map((c) => {
                            const perBase = convertBetweenCurrencies(1, c, currency, exchangeRates);
                            return (
                              <div key={c} className="rounded-lg border border-slate-200 p-2 bg-slate-50/40">
                                <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 mb-1">
                                  <span>1 USD = {c}</span>
                                  {c !== currency && (
                                    <span className="text-[10px] font-normal text-slate-500 font-mono-num">
                                      1 {c} = {perBase.toFixed(currency === 'OMR' ? 3 : 2)} {currency}
                                    </span>
                                  )}
                                </div>
                                <input
                                  type="number"
                                  step="any"
                                  min={0.0001}
                                  disabled={c === 'USD'}
                                  value={exchangeRates[c] ?? DEFAULT_RATES_PER_USD[c] ?? 1}
                                  onChange={(e) =>
                                    setExchangeRates((prev) => ({
                                      ...prev,
                                      [c]: Math.max(0.0001, Number(e.target.value) || 1),
                                    }))
                                  }
                                  className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-xs font-mono-num disabled:bg-slate-100"
                                />
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </section>

                {/* Manufacturing */}
                <section className="pb-2 flex items-center gap-3">
                  <ToggleSwitch
                    checked={settings.general.manufacturing}
                    onChange={(v) => updateGeneral({ manufacturing: v })}
                  />
                  <span className="text-xs font-semibold text-slate-800">
                    Manufacturing
                    <InfoTip text="Enable bill of materials (BOM) and raw material to finished goods conversion." />
                  </span>
                </section>

                {/* Category Hierarchy */}
                <section className="rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                      <FolderTree className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        Category Hierarchy
                        <InfoTip text="Organize product categories into nested Parent and Sub-categories." />
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Organize items into Parent and Sub-categories.
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.general.categoryHierarchy}
                    onChange={(v) => updateGeneral({ categoryHierarchy: v })}
                  />
                </section>

                {/* Party Lending */}
                <section className="py-3 border-b border-slate-100 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-bold text-slate-800">Party Lending</div>
                    <div className="text-[11px] text-slate-500">
                      Advance cash to a party as a revolving credit line with interest.
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.general.partyLending}
                    onChange={(v) => updateGeneral({ partyLending: v })}
                  />
                </section>

                {/* Batch Tracking */}
                <section className="rounded-xl border border-slate-200 px-4 py-3 flex items-center gap-3">
                  <ToggleSwitch
                    checked={settings.general.batchTracking}
                    onChange={(v) => updateGeneral({ batchTracking: v })}
                  />
                  <span className="text-xs font-semibold text-slate-800">
                    Batch Tracking
                    <InfoTip text="Track inventory batches, manufacturing dates, and expiry dates." />
                  </span>
                </section>

                {/* Party-wise Item Rate */}
                <section className="py-3 border-b border-slate-100 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-bold text-slate-800">
                      Party-wise Item Rate (Last 5 Prices)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Auto-fill the last sale/purchase price for each party–item pair. A dropdown
                      showing the last 5 transaction prices appears when you click the Rate field.
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.general.partyWiseItemRate}
                    onChange={(v) => updateGeneral({ partyWiseItemRate: v })}
                  />
                </section>

                {/* Travel Button */}
                <section className="rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                      <Plane className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        Travel Button (Travel Agency Mode)
                        <InfoTip text="Enable Travel Agency mode to unlock the Travel Agency sidebar page (Airline Tickets Record, Hotels, Packages, Bus/Transport, PAX Manifest) and add Travel Package & PAX entry buttons to invoices." />
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Opens Travel Agency page in sidebar &amp; enables Package, Hotel, Airline/Bus Tickets, Transport, and PAX fields on invoices.
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.general.travelButton}
                    onChange={(v) => {
                      const nextSettings: AppSettings = {
                        ...settings,
                        general: { ...settings.general, travelButton: v },
                      };
                      setSettings(nextSettings);
                      onSaveSettings(
                        {
                          appSettings: nextSettings,
                          ...(v && (!biz.travelPackages || biz.travelPackages.length === 0)
                            ? {
                                travelPackages: createDefaultTravelPackages(
                                  currency || biz.currency
                                ),
                              }
                            : {}),
                        },
                        db.auth
                      );
                      flashNotice(
                        v
                          ? 'Travel Agency Mode enabled! Travel Agency & Packages added to Online Market.'
                          : 'Travel Agency Mode disabled.'
                      );
                    }}
                  />
                </section>

                {/* Multi Firm (Branches inside same Business ID) */}
                <section className="space-y-3 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-4">
                    <ToggleSwitch
                      checked={settings.general.multiFirm}
                      onChange={(v) => updateGeneral({ multiFirm: v })}
                    />
                    <span className="text-xs font-bold text-slate-800">
                      Multi Firm
                      <InfoTip text="Manage multiple firms/branches under this same business ID. Filter sales, purchases, items, parties, payments, cash, and reports per firm or combined." />
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNewFirmName('');
                        setNewFirmTax('');
                        setNewFirmPhone('');
                        setNewFirmAddress('');
                        setAddFirmModalOpen(true);
                      }}
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                    >
                      + Add Firm
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    {firms.map((firm) => {
                      const isActive = firm.id === activeFirmId;
                      return (
                        <div
                          key={firm.id}
                          className={`min-w-[260px] rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                            isActive
                              ? 'border-indigo-300 bg-indigo-50/40'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setActiveFirmId(firm.id);
                              onSaveSettings(
                                { firms, activeFirmId: firm.id },
                                db.auth
                              );
                            }}
                            className="flex items-center gap-2.5 text-left cursor-pointer"
                          >
                            <span
                              className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                isActive ? 'border-indigo-600' : 'border-slate-300'
                              }`}
                            >
                              {isActive && <span className="w-2 h-2 rounded-full bg-indigo-600" />}
                            </span>
                            <div>
                              <div className="text-xs font-bold text-slate-800">{firm.name}</div>
                              {firm.taxNumber && (
                                <div className="text-[10px] text-slate-400 font-mono-num">
                                  Tax #: {firm.taxNumber}
                                </div>
                              )}
                            </div>
                          </button>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingFirm({ ...firm })}
                              title="Edit Firm"
                              className="p-1 rounded text-slate-400 hover:text-indigo-600 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {firms.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextFirms = firms.filter((f) => f.id !== firm.id);
                                  const nextActive =
                                    activeFirmId === firm.id
                                      ? nextFirms[0]?.id || 'firm-default'
                                      : activeFirmId;
                                  setFirms(nextFirms);
                                  setActiveFirmId(nextActive);
                                  onSaveSettings(
                                    { firms: nextFirms, activeFirmId: nextActive },
                                    db.auth
                                  );
                                }}
                                title="Delete Firm"
                                className="p-1 rounded text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Simple toggles block */}
                <div className="divide-y divide-slate-100">
                  {[
                    {
                      key: 'deliveryChallan' as const,
                      label: 'Delivery Challan',
                      tip: '',
                    },
                    {
                      key: 'serialNoTracking' as const,
                      label: 'Serial No. Tracking',
                      tip: 'Track IMEI or unique serial numbers for electronics & appliances.',
                    },
                    {
                      key: 'simpleUnitMode' as const,
                      label: 'Simple Unit Mode',
                      tip: 'Hide secondary units and conversions on item forms.',
                    },
                    {
                      key: 'saleLinesStartInSecondaryUnit' as const,
                      label: 'Sale Lines Start In Secondary Unit',
                      tip: 'Default new invoice item lines to their secondary unit.',
                    },
                    {
                      key: 'partyCode' as const,
                      label: 'Party Code',
                      tip: 'Show custom Party Code input on customer & supplier profiles.',
                    },
                  ].map((row) => (
                    <div key={row.key} className="py-3 flex items-center gap-3">
                      <ToggleSwitch
                        checked={settings.general[row.key]}
                        onChange={(v) => updateGeneral({ [row.key]: v })}
                      />
                      <span className="text-xs font-semibold text-slate-800">
                        {row.label}
                        {row.tip && <InfoTip text={row.tip} />}
                      </span>
                    </div>
                  ))}

                  {/* Expandable Party Custom Fields */}
                  <div className="py-3">
                    <button
                      type="button"
                      onClick={() => setPartyCustomExpanded((p) => !p)}
                      className="flex items-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer"
                    >
                      {partyCustomExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                      )}
                      <span>Party Custom Fields</span>
                      <InfoTip text="Add custom attributes to customer & supplier profiles (e.g. License No, Route)." />
                    </button>
                    {partyCustomExpanded && (
                      <div className="mt-3 pl-5 space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={newPartyFieldLabel}
                            onChange={(e) => setNewPartyFieldLabel(e.target.value)}
                            placeholder="Add custom field label"
                            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-52"
                          />
                          <select
                            value={newPartyFieldType}
                            onChange={(e) =>
                              setNewPartyFieldType(e.target.value as 'Text' | 'Number' | 'Date')
                            }
                            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            <option value="Text">Text</option>
                            <option value="Number">Number</option>
                            <option value="Date">Date</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              if (!newPartyFieldLabel.trim()) return;
                              updateGeneral({
                                partyCustomFields: [
                                  ...settings.general.partyCustomFields,
                                  {
                                    id: uid(),
                                    label: newPartyFieldLabel.trim(),
                                    type: newPartyFieldType,
                                    enabled: true,
                                  },
                                ],
                              });
                              setNewPartyFieldLabel('');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            Add
                          </button>
                        </div>
                        {settings.general.partyCustomFields.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {settings.general.partyCustomFields.map((cf) => (
                              <div
                                key={cf.id}
                                className="flex items-center gap-2 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs"
                              >
                                <span className="font-semibold text-slate-800">{cf.label}</span>
                                <span className="text-[10px] text-slate-400">({cf.type})</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateGeneral({
                                      partyCustomFields: settings.general.partyCustomFields.filter(
                                        (x) => x.id !== cf.id
                                      ),
                                    })
                                  }
                                  className="text-slate-400 hover:text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Custom Formulas card */}
                <section className="rounded-xl border border-slate-200 px-4 py-3 space-y-1">
                  <div className="flex items-center gap-3">
                    <ToggleSwitch
                      checked={settings.general.customFormulas}
                      onChange={(v) => updateGeneral({ customFormulas: v })}
                    />
                    <span className="text-xs font-bold text-slate-800">
                      Custom Formulas
                      <InfoTip text="Define custom math expressions for length × width or area pricing." />
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 pl-12">
                    Calculate a line&apos;s price or quantity from your own fields.
                  </p>
                </section>

                {/* Item Asset Tracking */}
                <section className="py-2 border-b border-slate-100 flex items-center gap-3">
                  <ToggleSwitch
                    checked={settings.general.itemAssetTracking}
                    onChange={(v) => updateGeneral({ itemAssetTracking: v })}
                  />
                  <span className="text-xs font-semibold text-slate-800">
                    Item Asset Tracking
                    <InfoTip text="Track rentable or loaned company assets per item." />
                  </span>
                </section>

                {/* Prevent Negative Stock */}
                <section className="space-y-3 pb-4 border-b border-slate-100">
                  <h3 className="text-sm font-bold text-slate-900">Prevent Negative Stock</h3>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 flex items-start gap-2.5">
                    <Package className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-slate-800">Stock Protection</div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        When enabled, you will not be able to sell items or manufacture products if
                        the quantity required exceeds available stock. A warning dialog will appear
                        preventing the action.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 pt-1">
                    <span className="text-xs font-semibold text-slate-800">
                      Block sales &amp; manufacturing with insufficient stock
                    </span>
                    <ToggleSwitch
                      checked={settings.general.blockNegativeStock}
                      onChange={(v) => updateGeneral({ blockNegativeStock: v })}
                    />
                  </div>
                </section>

                {/* Prevent Sale Below Purchase Price */}
                <section className="space-y-3 pb-4 border-b border-slate-100">
                  <h3 className="text-sm font-bold text-slate-900">
                    Prevent Sale Below Purchase Price
                  </h3>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-slate-800">Price Protection</div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        When enabled, you will not be able to set a sale price lower than the
                        item&apos;s latest purchase price on any sale document.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 pt-1">
                    <span className="text-xs font-semibold text-slate-800">
                      Block sales priced below purchase price
                    </span>
                    <ToggleSwitch
                      checked={settings.general.blockSaleBelowPurchase}
                      onChange={(v) => updateGeneral({ blockSaleBelowPurchase: v })}
                    />
                  </div>
                </section>

                {/* POS Settings */}
                <section className="rounded-xl border border-slate-200 p-4 space-y-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">POS Settings</h3>
                    <p className="text-xs text-slate-500">
                      Configure the display and behavior of the POS Sale screen.
                    </p>
                  </div>
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-xs font-semibold text-slate-800">
                        Show Purchase Price in POS Cards
                        <InfoTip text="Display item cost price on POS product cards for cashier margin reference." />
                      </span>
                      <ToggleSwitch
                        checked={settings.general.posShowPurchasePrice}
                        onChange={(v) => updateGeneral({ posShowPurchasePrice: v })}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-xs font-semibold text-slate-800">
                        Pos Show Mrp Label
                        <InfoTip text="Display MRP badge on POS item cards." />
                      </span>
                      <ToggleSwitch
                        checked={settings.general.posShowMrpLabel}
                        onChange={(v) => updateGeneral({ posShowMrpLabel: v })}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-xs font-semibold text-slate-800">
                        Show Only Items In Stock
                        <InfoTip text="Hide out-of-stock products from the POS catalog grid." />
                      </span>
                      <ToggleSwitch
                        checked={settings.general.posShowOnlyInStock}
                        onChange={(v) => updateGeneral({ posShowOnlyInStock: v })}
                      />
                    </div>
                  </div>
                </section>

                {/* Default Cash Transaction */}
                <section className="rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-bold text-slate-800">
                      Default Cash Transaction
                      <InfoTip text="Automatically select Cash instead of Credit for new documents." />
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Set Cash as the default transaction type per document group (Sales, Purchase,
                      Expense/Other Income, Misc).
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDefaultCashModalOpen(true)}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
                  >
                    Configure
                  </button>
                </section>

                {/* Manual Document Numbers */}
                <section className="space-y-2.5 py-2 border-b border-slate-100">
                  <div>
                    <div className="text-xs font-bold text-slate-900">Manual Document Numbers</div>
                    <div className="text-[11px] text-slate-500">
                      Type the number yourself instead of using auto-numbering for the selected
                      document types.
                    </div>
                  </div>
                  <div className="space-y-2 pt-1">
                    {[
                      {
                        key: 'manualSaleInvNo' as const,
                        label: 'Manual Sale Invoice Number',
                        tip: 'Show manual bill number input box below System Invoice No. on Sale Invoices.',
                      },
                      {
                        key: 'manualPurchaseInvNo' as const,
                        label: 'Manual Purchase Invoice Number',
                        tip: 'Show manual supplier bill number input box below System Bill No. on Purchase Invoices.',
                      },
                      {
                        key: 'manualExpenseNo' as const,
                        label: 'Manual Expense Number',
                        tip: 'Enter expense voucher numbers manually.',
                      },
                      {
                        key: 'manualSaleOrderNo' as const,
                        label: 'Manual Sale Order Number',
                        tip: 'Enter sale order numbers manually.',
                      },
                    ].map((row) => (
                      <div key={row.key} className="flex items-center gap-3">
                        <ToggleSwitch
                          checked={Boolean(settings.general[row.key])}
                          onChange={(v) => updateGeneral({ [row.key]: v })}
                        />
                        <span className="text-xs font-semibold text-slate-800">
                          {row.label}
                          <InfoTip text={row.tip} />
                        </span>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Additional General Toggles */}
                <div className="divide-y divide-slate-100">
                  {[
                    {
                      key: 'fixedAssets' as const,
                      label: 'Fixed Assets (FA)',
                      tip: 'Enable Fixed Assets purchase and sale invoices.',
                    },
                    {
                      key: 'otherIncome' as const,
                      label: 'Other Income',
                      tip: 'Track non-sales income entries.',
                    },
                    {
                      key: 'production' as const,
                      label: 'Production',
                      tip: 'Enable Production batches in inventory.',
                    },
                    {
                      key: 'pettyCash' as const,
                      label: 'Petty Cash',
                      tip: 'Enable Petty Cash wallets inside Cash & Bank.',
                    },
                    {
                      key: 'settlementDiscountOnPayments' as const,
                      label: 'Settlement Discount on Payments',
                      tip: 'Allow entering settlement discounts when recording Payment In/Out.',
                    },
                    {
                      key: 'paymentProcessedBy' as const,
                      label: 'Payment Processed By (Collected By / Paid By)',
                      tip: 'Track staff member who collected or disbursed each payment.',
                    },
                  ].map((row) => (
                    <div key={row.key} className="py-3 flex items-center gap-3">
                      <ToggleSwitch
                        checked={settings.general[row.key]}
                        onChange={(v) => updateGeneral({ [row.key]: v })}
                      />
                      <span className="text-xs font-semibold text-slate-800">
                        {row.label}
                        <InfoTip text={row.tip} />
                      </span>
                    </div>
                  ))}
                </div>

                {/* Payment Receipt Number Format */}
                <section className="rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-800">
                      Payment Receipt Number Format
                      <InfoTip text="Prefix used when auto-generating Payment-In and Payment-Out receipt numbers." />
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Example: {settings.general.paymentReceiptNumberFormat || 'REC-'}001
                    </div>
                  </div>
                  <input
                    type="text"
                    value={settings.general.paymentReceiptNumberFormat}
                    onChange={(e) =>
                      updateGeneral({ paymentReceiptNumberFormat: e.target.value })
                    }
                    placeholder="REC-"
                    className="w-36 px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
                  />
                </section>

                {/* Document */}
                <section className="rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        Document
                        <InfoTip text="Attach and track scanned PDFs or images with transactions." />
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Enable to track your document (Photo/Pdf)
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.general.documentTracking}
                    onChange={(v) => updateGeneral({ documentTracking: v })}
                  />
                </section>

                {/* Brokerage */}
                <section className="rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        Brokerage
                        <InfoTip text="Enable commission invoices and agent brokerage calculations." />
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Enable to manage property commission invoices and agents
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.general.brokerage}
                    onChange={(v) => updateGeneral({ brokerage: v })}
                  />
                </section>

                {/* Project Management */}
                <section className="py-3 border-b border-slate-100 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-bold text-slate-800">Project Management</div>
                    <div className="text-[11px] text-slate-500">
                      Enable project-based tracking for sales, purchases and payments.
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.general.projectManagement}
                    onChange={(v) => updateGeneral({ projectManagement: v })}
                  />
                </section>

                {/* HR & PAYROLL MODULES */}
                <section className="space-y-3 pt-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    HR &amp; PAYROLL MODULES
                  </div>
                  <div className="rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                        <Users className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-800">
                          Human Resources (HR)
                          <InfoTip text="Manage staff directory, attendance, and designations." />
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Staff attendance, directory, and employee management
                        </div>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.general.hrModule}
                      onChange={(v) => updateGeneral({ hrModule: v })}
                    />
                  </div>

                  <div className="rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                        <Briefcase className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-800">
                          Employee Assets
                          <InfoTip text="Track company assets assigned to employees like bikes, SIM cards, uniforms." />
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Manage vehicles, equipment, and issued items
                        </div>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.general.employeeAssets}
                      onChange={(v) => updateGeneral({ employeeAssets: v })}
                    />
                  </div>

                  <div className="rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                        <Wallet className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-800">
                          Payroll Management
                          <InfoTip text="Run monthly salary cycles, advances, and deductions." />
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Salary calculations, deductions, and payroll runs
                        </div>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.general.payrollManagement}
                      onChange={(v) => updateGeneral({ payrollManagement: v })}
                    />
                  </div>

                  {settings.general.hrModule && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
                      <div className="text-xs font-bold text-emerald-900">
                        HR &amp; Payroll Setup Preferences
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Employee Code Prefix
                          </label>
                          <input
                            type="text"
                            value={settings.general.hrEmpCodePrefix ?? 'EMP-'}
                            onChange={(e) => updateGeneral({ hrEmpCodePrefix: e.target.value })}
                            placeholder="EMP-"
                            className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Doc Expiry Alert (Days)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={365}
                            value={settings.general.hrExpiryAlertDays ?? 30}
                            onChange={(e) =>
                              updateGeneral({ hrExpiryAlertDays: Math.max(1, Number(e.target.value) || 30) })
                            }
                            className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Daily Working Hours
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={24}
                            step={0.5}
                            value={settings.general.hrDailyWorkingHours ?? 8}
                            onChange={(e) =>
                              updateGeneral({
                                hrDailyWorkingHours: Math.max(1, Math.min(24, Number(e.target.value) || 8)),
                              })
                            }
                            className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-mono-num"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-1">
                        <div className="text-xs font-semibold text-slate-700">Weekly Off Days</div>
                        <div className="flex flex-wrap gap-1.5">
                          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => {
                            const offDays = settings.general.hrWeeklyOffDays ?? ['Fri'];
                            const checked = offDays.includes(day);
                            return (
                              <button
                                key={day}
                                type="button"
                                onClick={() =>
                                  updateGeneral({
                                    hrWeeklyOffDays: checked
                                      ? offDays.filter((d) => d !== day)
                                      : [...offDays, day],
                                  })
                                }
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                  checked
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-white text-slate-700 border-slate-300'
                                }`}
                              >
                                {day}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-xs font-semibold text-slate-800">
                            Auto-Post Paid Payroll to Accounting Expenses &amp; Cash/Bank
                          </span>
                          <ToggleSwitch
                            checked={settings.general.hrAutoPostPayrollExpense !== false}
                            onChange={(v) => updateGeneral({ hrAutoPostPayrollExpense: v })}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-xs font-semibold text-slate-800">
                            Auto-Post Company HR Expenses to Accounting Expenses
                          </span>
                          <ToggleSwitch
                            checked={settings.general.hrAutoPostCompanyExpense !== false}
                            onChange={(v) => updateGeneral({ hrAutoPostCompanyExpense: v })}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-xs font-semibold text-slate-800">
                            Include Pending Staff Claims in Monthly Payroll Run
                          </span>
                          <ToggleSwitch
                            checked={settings.general.hrIncludeClaimsInPayroll !== false}
                            onChange={(v) => updateGeneral({ hrIncludeClaimsInPayroll: v })}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </section>

                {/* Item MRP and Description */}
                <section className="rounded-xl border border-slate-200 p-4 space-y-3">
                  <div className="text-xs font-bold text-slate-900">Item MRP and Description</div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs font-semibold text-slate-800">
                      Calculate Sale Price From MRP &amp; Discount
                      <InfoTip text="Auto-calculate Sale Price = MRP minus discount %." />
                    </span>
                    <ToggleSwitch
                      checked={settings.general.calculateSalePriceFromMrp}
                      onChange={(v) => updateGeneral({ calculateSalePriceFromMrp: v })}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs font-semibold text-slate-800">
                      Show Item Description on Invoice
                      <InfoTip text="Include item notes/description below item names on invoices." />
                    </span>
                    <ToggleSwitch
                      checked={settings.general.showItemDescOnInvoice}
                      onChange={(v) => updateGeneral({ showItemDescOnInvoice: v })}
                    />
                  </div>
                </section>

                {/* Payment Reminders */}
                <section className="rounded-xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Payment Reminders
                        <InfoTip text="Automatically show overdue payment notifications and allow sending customer reminder messages after the specified days." />
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Notify when customer credit balance exceeds the set number of days and send reminder messages.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={Boolean(settings.general.paymentReminderEnabled)}
                      onChange={(v) => updateGeneral({ paymentReminderEnabled: v })}
                    />
                  </div>

                  {settings.general.paymentReminderEnabled && (
                    <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Reminder After (Days)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={settings.general.paymentReminderDays ?? 7}
                          onChange={(e) =>
                            updateGeneral({
                              paymentReminderDays: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          placeholder="e.g. 7"
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                        />
                        <p className="text-[10px] text-slate-400 mt-1">
                          Alert triggers after these days
                        </p>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Customer Reminder Message
                        </label>
                        <input
                          type="text"
                          value={
                            settings.general.paymentReminderTemplate ??
                            'Dear {{customerName}}, your payment of {{amount}} is pending since {{days}} days. Kindly clear your balance. Thank you — {{businessName}}'
                          }
                          onChange={(e) =>
                            updateGeneral({ paymentReminderTemplate: e.target.value })
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                        <p className="text-[10px] text-slate-400 mt-1">
                          Placeholders: {'{{customerName}}'}, {'{{amount}}'}, {'{{days}}'}, {'{{businessName}}'}
                        </p>
                      </div>
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* =====================================================
                TAB 2: ITEM SETTINGS
               ===================================================== */}
            {activeTab === 'item_settings' && (
              <div className="space-y-6">
                {/* Highlighted Quick Toggle: Manual Bill Number Box on Every Invoice */}
                <section className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <span>Manual Bill / Invoice Number Box</span>
                      <InfoTip text="Turn ON to show a Manual Bill Number input box right below System Invoice Number on every Sale Invoice and Purchase Invoice." />
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      When ON, every invoice opens with both System Number and MBN (Manual Bill No.) field, and displays the MBN column after DOC NO.
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-bold text-slate-700">
                      {settings.general.manualBillNoOnInvoices ||
                      docSettings.documentDetailsFields['Manual Bill Number']
                        ? 'ON'
                        : 'OFF'}
                    </span>
                    <ToggleSwitch
                      ariaLabel="Manual Bill / Invoice Number Box"
                      checked={Boolean(
                        settings.general.manualBillNoOnInvoices ||
                          docSettings.documentDetailsFields['Manual Bill Number']
                      )}
                      onChange={(v) => {
                        updateGeneral({
                          manualBillNoOnInvoices: v,
                          manualSaleInvNo: v,
                          manualPurchaseInvNo: v,
                        });
                        updateDocSettings((cur) => ({
                          ...cur,
                          documentDetailsFields: {
                            ...cur.documentDetailsFields,
                            'Manual Bill Number': v,
                          },
                        }));
                      }}
                    />
                  </div>
                </section>

                {/* Document -> ItemTable */}
                <section className="space-y-3 pb-5 border-b border-slate-200">
                  <h3 className="text-sm font-bold text-slate-900">Document</h3>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-slate-800">ItemTable</span>
                    <ToggleSwitch
                      checked={docSettings.itemTableEnabled}
                      onChange={(v) =>
                        updateDocSettings((cur) => ({ ...cur, itemTableEnabled: v }))
                      }
                    />
                    <button
                      type="button"
                      title="Reset ItemTable columns"
                      onClick={() =>
                        updateDocSettings((cur) => ({
                          ...cur,
                          itemTableColumns: createDefaultDocItemSettings().itemTableColumns,
                        }))
                      }
                      className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Readable responsive toggle grid for ItemTable columns */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2">
                    {ITEM_TABLE_COLUMN_KEYS.map((col) => {
                      const on = Boolean(docSettings.itemTableColumns[col]);
                      return (
                        <div
                          key={col}
                          className="flex items-center justify-between gap-2 border border-slate-200 rounded-lg px-3 py-2 bg-white"
                        >
                          <span
                            className="text-xs font-medium text-slate-700 truncate min-w-0 flex-1"
                            title={col}
                          >
                            {col}
                          </span>
                          <ToggleSwitch
                            ariaLabel={col}
                            checked={on}
                            onChange={(v) =>
                              updateDocSettings((cur) => ({
                                ...cur,
                                itemTableColumns: { ...cur.itemTableColumns, [col]: v },
                              }))
                            }
                          />
                        </div>
                      );
                    })}
                  </div>

                  {/* Custom Item Fields box */}
                  <div className="rounded-xl border border-slate-200 p-4 space-y-3 mt-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          Custom Item Fields
                          <InfoTip text="Add custom attributes to items such as Brand, Rack, or Warranty." />
                        </div>
                        <div className="text-[11px] text-slate-500">
                          These fields will appear in the &quot;Add Item&quot; form.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setNewItemFieldLabel('');
                          setCustomItemModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Field
                      </button>
                    </div>

                    {settings.customItemFields.length === 0 ? (
                      <div className="border border-dashed border-slate-200 rounded-lg py-4 text-center text-xs italic text-slate-400">
                        No custom fields defined. Click &quot;Add Field&quot; to start.
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {settings.customItemFields.map((cf) => (
                          <div
                            key={cf.id}
                            className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs"
                          >
                            <span className="font-semibold text-slate-800">{cf.label}</span>
                            <span className="text-[10px] text-slate-500">({cf.type})</span>
                            <button
                              type="button"
                              onClick={() =>
                                setSettings((prev) => ({
                                  ...prev,
                                  customItemFields: prev.customItemFields.filter(
                                    (x) => x.id !== cf.id
                                  ),
                                }))
                              }
                              className="text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Custom Fields for ItemTable */}
                  <div className="space-y-2 pt-1">
                    <div className="text-[11px] font-semibold text-slate-600">Custom Fields</div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={tableCustomLabel}
                        onChange={(e) => setTableCustomLabel(e.target.value)}
                        placeholder="Add custom field label"
                        className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg w-44"
                      />
                      <select
                        value={tableCustomType}
                        onChange={(e) =>
                          setTableCustomType(e.target.value as 'Text' | 'Number' | 'Date')
                        }
                        className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="Text">Text</option>
                        <option value="Number">Number</option>
                        <option value="Date">Date</option>
                      </select>
                      <ToggleSwitch
                        checked={tableCustomEnabled}
                        onChange={setTableCustomEnabled}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!tableCustomLabel.trim()) return;
                          updateDocSettings((cur) => ({
                            ...cur,
                            itemTableCustomFields: [
                              ...cur.itemTableCustomFields,
                              {
                                id: uid(),
                                label: tableCustomLabel.trim(),
                                type: tableCustomType,
                                enabled: tableCustomEnabled,
                              },
                            ],
                          }));
                          setTableCustomLabel('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100 text-xs font-semibold cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                    {docSettings.itemTableCustomFields.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {docSettings.itemTableCustomFields.map((cf) => (
                          <span
                            key={cf.id}
                            className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-slate-200 text-xs bg-slate-50"
                          >
                            {cf.label} ({cf.type})
                            <button
                              type="button"
                              onClick={() =>
                                updateDocSettings((cur) => ({
                                  ...cur,
                                  itemTableCustomFields: cur.itemTableCustomFields.filter(
                                    (x) => x.id !== cf.id
                                  ),
                                }))
                              }
                              className="text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </section>

                {/* SummaryCard */}
                <section className="space-y-3 pb-5 border-b border-slate-200">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-slate-800">SummaryCard</span>
                    <ToggleSwitch
                      checked={docSettings.summaryCardEnabled}
                      onChange={(v) =>
                        updateDocSettings((cur) => ({ ...cur, summaryCardEnabled: v }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDocSettings((cur) => ({
                          ...cur,
                          summaryCardFields: createDefaultDocItemSettings().summaryCardFields,
                        }))
                      }
                      className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {SUMMARY_CARD_KEYS.map((k) => (
                      <div
                        key={k}
                        className="flex items-center justify-between gap-3 border border-slate-200 rounded-lg px-3 py-1.5 min-w-[140px]"
                      >
                        <span className="text-xs text-slate-700">{k}</span>
                        <ToggleSwitch
                          checked={Boolean(docSettings.summaryCardFields[k])}
                          onChange={(v) =>
                            updateDocSettings((cur) => ({
                              ...cur,
                              summaryCardFields: { ...cur.summaryCardFields, [k]: v },
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                </section>

                {/* PartyInfo */}
                <section className="space-y-3 pb-5 border-b border-slate-200">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-slate-800">PartyInfo</span>
                    <ToggleSwitch
                      checked={docSettings.partyInfoEnabled}
                      onChange={(v) =>
                        updateDocSettings((cur) => ({ ...cur, partyInfoEnabled: v }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDocSettings((cur) => ({
                          ...cur,
                          partyInfoFields: createDefaultDocItemSettings().partyInfoFields,
                        }))
                      }
                      className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {PARTY_INFO_KEYS.map((k) => (
                      <div
                        key={k}
                        className="flex items-center justify-between gap-2 border border-slate-200 rounded-lg px-3 py-1.5"
                      >
                        <span className="text-xs text-slate-700">{k}</span>
                        <ToggleSwitch
                          checked={Boolean(docSettings.partyInfoFields[k])}
                          onChange={(v) =>
                            updateDocSettings((cur) => ({
                              ...cur,
                              partyInfoFields: { ...cur.partyInfoFields, [k]: v },
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-600">Custom Fields</div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={partyCustomLabel}
                        onChange={(e) => setPartyCustomLabel(e.target.value)}
                        placeholder="Add custom field label"
                        className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg w-44"
                      />
                      <select
                        value={partyCustomType}
                        onChange={(e) =>
                          setPartyCustomType(e.target.value as 'Text' | 'Number' | 'Date')
                        }
                        className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="Text">Text</option>
                        <option value="Number">Number</option>
                        <option value="Date">Date</option>
                      </select>
                      <ToggleSwitch
                        checked={partyCustomEnabled}
                        onChange={setPartyCustomEnabled}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!partyCustomLabel.trim()) return;
                          updateDocSettings((cur) => ({
                            ...cur,
                            partyInfoCustomFields: [
                              ...cur.partyInfoCustomFields,
                              {
                                id: uid(),
                                label: partyCustomLabel.trim(),
                                type: partyCustomType,
                                enabled: partyCustomEnabled,
                              },
                            ],
                          }));
                          setPartyCustomLabel('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100 text-xs font-semibold cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                </section>

                {/* ShippingInfo */}
                <section className="space-y-3 pb-5 border-b border-slate-200">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-slate-800">ShippingInfo</span>
                    <ToggleSwitch
                      checked={docSettings.shippingInfoEnabled}
                      onChange={(v) =>
                        updateDocSettings((cur) => ({ ...cur, shippingInfoEnabled: v }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDocSettings((cur) => ({
                          ...cur,
                          shippingInfoFields: createDefaultDocItemSettings().shippingInfoFields,
                        }))
                      }
                      className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                    {SHIPPING_INFO_KEYS.map((k) => (
                      <div
                        key={k}
                        className="flex items-center justify-between gap-2 border border-slate-200 rounded-lg px-3 py-1.5"
                      >
                        <span className="text-xs text-slate-700">{k}</span>
                        <ToggleSwitch
                          checked={Boolean(docSettings.shippingInfoFields[k])}
                          onChange={(v) =>
                            updateDocSettings((cur) => ({
                              ...cur,
                              shippingInfoFields: { ...cur.shippingInfoFields, [k]: v },
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-600">Custom Fields</div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={shipCustomLabel}
                        onChange={(e) => setShipCustomLabel(e.target.value)}
                        placeholder="Add custom field label"
                        className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg w-44"
                      />
                      <select
                        value={shipCustomType}
                        onChange={(e) =>
                          setShipCustomType(e.target.value as 'Text' | 'Number' | 'Date')
                        }
                        className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="Text">Text</option>
                        <option value="Number">Number</option>
                        <option value="Date">Date</option>
                      </select>
                      <ToggleSwitch
                        checked={shipCustomEnabled}
                        onChange={setShipCustomEnabled}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!shipCustomLabel.trim()) return;
                          updateDocSettings((cur) => ({
                            ...cur,
                            shippingInfoCustomFields: [
                              ...cur.shippingInfoCustomFields,
                              {
                                id: uid(),
                                label: shipCustomLabel.trim(),
                                type: shipCustomType,
                                enabled: shipCustomEnabled,
                              },
                            ],
                          }));
                          setShipCustomLabel('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100 text-xs font-semibold cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                </section>

                {/* DocumentDetails */}
                <section className="space-y-3 pb-5 border-b border-slate-200">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-slate-800">DocumentDetails</span>
                    <ToggleSwitch
                      checked={docSettings.documentDetailsEnabled}
                      onChange={(v) =>
                        updateDocSettings((cur) => ({ ...cur, documentDetailsEnabled: v }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDocSettings((cur) => ({
                          ...cur,
                          documentDetailsFields:
                            createDefaultDocItemSettings().documentDetailsFields,
                        }))
                      }
                      className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {DOCUMENT_DETAILS_KEYS.map((k) => (
                      <div
                        key={k}
                        className="flex items-center justify-between gap-2 border border-slate-200 rounded-lg px-3 py-1.5"
                      >
                        <span className="text-xs text-slate-700 min-w-0 flex-1 truncate">{k}</span>
                        <ToggleSwitch
                          ariaLabel={k}
                          checked={Boolean(docSettings.documentDetailsFields[k])}
                          onChange={(v) =>
                            updateDocSettings((cur) => ({
                              ...cur,
                              documentDetailsFields: { ...cur.documentDetailsFields, [k]: v },
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>

                  {/* Document Number Prefixes */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-600">
                      Document Number Prefixes
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={docPrefixInput}
                        onChange={(e) => setDocPrefixInput(e.target.value)}
                        placeholder="Add prefix"
                        className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg w-32"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!docPrefixInput.trim()) return;
                          updateDocSettings((cur) => ({
                            ...cur,
                            docNumberPrefixes: [
                              ...cur.docNumberPrefixes,
                              docPrefixInput.trim(),
                            ],
                          }));
                          setDocPrefixInput('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100 text-xs font-semibold cursor-pointer"
                      >
                        Add
                      </button>
                      {docSettings.docNumberPrefixes.map((p, idx) => (
                        <span
                          key={`${p}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-semibold"
                        >
                          {p}
                          <button
                            type="button"
                            onClick={() =>
                              updateDocSettings((cur) => ({
                                ...cur,
                                docNumberPrefixes: cur.docNumberPrefixes.filter(
                                  (_, i) => i !== idx
                                ),
                              }))
                            }
                            className="hover:text-red-600 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Document Number Suffixes */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-600">
                      Document Number Suffixes
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={docSuffixInput}
                        onChange={(e) => setDocSuffixInput(e.target.value)}
                        placeholder="Add suffix"
                        className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg w-32"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!docSuffixInput.trim()) return;
                          updateDocSettings((cur) => ({
                            ...cur,
                            docNumberSuffixes: [
                              ...cur.docNumberSuffixes,
                              docSuffixInput.trim(),
                            ],
                          }));
                          setDocSuffixInput('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100 text-xs font-semibold cursor-pointer"
                      >
                        Add
                      </button>
                      {docSettings.docNumberSuffixes.map((s, idx) => (
                        <span
                          key={`${s}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-semibold"
                        >
                          {s}
                          <button
                            type="button"
                            onClick={() =>
                              updateDocSettings((cur) => ({
                                ...cur,
                                docNumberSuffixes: cur.docNumberSuffixes.filter(
                                  (_, i) => i !== idx
                                ),
                              }))
                            }
                            className="hover:text-red-600 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Custom Fields */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-600">Custom Fields</div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={docCustomLabel}
                        onChange={(e) => setDocCustomLabel(e.target.value)}
                        placeholder="Add custom field label"
                        className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg w-44"
                      />
                      <select
                        value={docCustomType}
                        onChange={(e) =>
                          setDocCustomType(e.target.value as 'Text' | 'Number' | 'Date')
                        }
                        className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="Text">Text</option>
                        <option value="Number">Number</option>
                        <option value="Date">Date</option>
                      </select>
                      <ToggleSwitch
                        checked={docCustomEnabled}
                        onChange={setDocCustomEnabled}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!docCustomLabel.trim()) return;
                          updateDocSettings((cur) => ({
                            ...cur,
                            documentDetailsCustomFields: [
                              ...cur.documentDetailsCustomFields,
                              {
                                id: uid(),
                                label: docCustomLabel.trim(),
                                type: docCustomType,
                                enabled: docCustomEnabled,
                              },
                            ],
                          }));
                          setDocCustomLabel('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100 text-xs font-semibold cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                </section>

                {/* DocumentFooter */}
                <section className="space-y-3 pb-5 border-b border-slate-200">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-slate-800">DocumentFooter</span>
                    <ToggleSwitch
                      checked={docSettings.documentFooterEnabled}
                      onChange={(v) =>
                        updateDocSettings((cur) => ({ ...cur, documentFooterEnabled: v }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDocSettings((cur) => ({
                          ...cur,
                          documentFooterFields: { 'Document Summary': true },
                        }))
                      }
                      className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 border border-slate-200 rounded-lg px-3 py-2">
                    <span className="text-xs text-slate-700">Document Summary</span>
                    <ToggleSwitch
                      checked={Boolean(docSettings.documentFooterFields['Document Summary'])}
                      onChange={(v) =>
                        updateDocSettings((cur) => ({
                          ...cur,
                          documentFooterFields: { 'Document Summary': v },
                        }))
                      }
                    />
                  </div>
                </section>

                {/* DeliveryInfo */}
                <section className="space-y-3 pb-5 border-b border-slate-200">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-slate-800">DeliveryInfo</span>
                    <ToggleSwitch
                      checked={docSettings.deliveryInfoEnabled}
                      onChange={(v) =>
                        updateDocSettings((cur) => ({ ...cur, deliveryInfoEnabled: v }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDocSettings((cur) => ({
                          ...cur,
                          deliveryInfoFields: createDefaultDocItemSettings().deliveryInfoFields,
                        }))
                      }
                      className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {DELIVERY_INFO_KEYS.map((k) => (
                      <div
                        key={k}
                        className="flex items-center justify-between gap-2 border border-slate-200 rounded-lg px-3 py-1.5"
                      >
                        <span className="text-xs text-slate-700 min-w-0 flex-1 truncate">{k}</span>
                        <ToggleSwitch
                          ariaLabel={k}
                          checked={Boolean(docSettings.deliveryInfoFields[k])}
                          onChange={(v) =>
                            updateDocSettings((cur) => ({
                              ...cur,
                              deliveryInfoFields: { ...cur.deliveryInfoFields, [k]: v },
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                </section>

                {/* PaymentInfo */}
                <section className="space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-slate-800">PaymentInfo</span>
                    <ToggleSwitch
                      checked={docSettings.paymentInfoEnabled}
                      onChange={(v) =>
                        updateDocSettings((cur) => ({ ...cur, paymentInfoEnabled: v }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDocSettings((cur) => ({
                          ...cur,
                          paymentInfoFields: createDefaultDocItemSettings().paymentInfoFields,
                        }))
                      }
                      className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {PAYMENT_INFO_KEYS.map((k) => (
                      <div
                        key={k}
                        className="flex items-center justify-between gap-3 border border-slate-200 rounded-lg px-3 py-1.5 min-w-[140px]"
                      >
                        <span className="text-xs text-slate-700">{k}</span>
                        <ToggleSwitch
                          checked={Boolean(docSettings.paymentInfoFields[k])}
                          onChange={(v) =>
                            updateDocSettings((cur) => ({
                              ...cur,
                              paymentInfoFields: { ...cur.paymentInfoFields, [k]: v },
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* =====================================================
                TAB 3: INVOICE
               ===================================================== */}
            {activeTab === 'invoice' && (
              <div className="space-y-6">
                {/* Change Transaction Names */}
                <section className="space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Change Transaction Names</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-3">
                    {Object.keys(DEFAULT_TRANSACTION_NAMES).map((key) => (
                      <div key={key} className="relative">
                        <label className="absolute -top-2 left-2.5 bg-white px-1 text-[11px] font-semibold text-slate-600">
                          {key}
                        </label>
                        <input
                          type="text"
                          value={settings.invoice.transactionNames[key] ?? ''}
                          onChange={(e) =>
                            setSettings((prev) => ({
                              ...prev,
                              invoice: {
                                ...prev.invoice,
                                transactionNames: {
                                  ...prev.invoice.transactionNames,
                                  [key]: e.target.value,
                                },
                              },
                            }))
                          }
                          className="w-full px-3 py-2 text-xs text-slate-800 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    ))}
                  </div>
                </section>

                {/* Party Section Labels */}
                <section className="space-y-3 pt-2 border-t border-slate-200">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Party Section Labels</h3>
                    <p className="text-xs text-slate-500">
                      Customize the &quot;Bill To&quot; / &quot;Bill From&quot; heading shown on
                      each document type.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-3">
                    {Object.keys(DEFAULT_PARTY_SECTION_LABELS).map((key) => (
                      <div key={key} className="relative">
                        <label className="absolute -top-2 left-2.5 bg-white px-1 text-[11px] font-semibold text-slate-600">
                          {key}
                        </label>
                        <input
                          type="text"
                          value={settings.invoice.partySectionLabels[key] ?? ''}
                          onChange={(e) =>
                            setSettings((prev) => ({
                              ...prev,
                              invoice: {
                                ...prev.invoice,
                                partySectionLabels: {
                                  ...prev.invoice.partySectionLabels,
                                  [key]: e.target.value,
                                },
                              },
                            }))
                          }
                          className="w-full px-3 py-2 text-xs text-slate-800 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    ))}
                  </div>
                </section>

                {/* WhatsApp */}
                <section className="space-y-3 pt-3 border-t border-slate-200">
                  <div className="flex items-center gap-3">
                    <ToggleSwitch
                      checked={settings.invoice.whatsappEnabled}
                      onChange={(v) =>
                        setSettings((prev) => ({
                          ...prev,
                          invoice: { ...prev.invoice, whatsappEnabled: v },
                        }))
                      }
                    />
                    <span className="text-sm font-bold text-slate-900">WhatsApp</span>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-xs font-semibold text-slate-700">
                      Auto-send via WhatsApp
                    </span>
                    <ToggleSwitch
                      checked={settings.invoice.whatsappAutoSend}
                      onChange={(v) =>
                        setSettings((prev) => ({
                          ...prev,
                          invoice: { ...prev.invoice, whatsappAutoSend: v },
                        }))
                      }
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Message Template
                    </label>
                    <textarea
                      rows={2}
                      value={settings.invoice.whatsappTemplate}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          invoice: { ...prev.invoice, whatsappTemplate: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 flex items-start gap-2.5">
                    <Info className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                    <div className="text-xs text-slate-600 space-y-1">
                      <div className="font-bold text-slate-800">Dynamic Placeholders</div>
                      <div>You can use the following placeholders:</div>
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                        <li>
                          <code className="px-1 py-0.5 bg-slate-200/70 rounded">
                            {'{{customerName}}'}
                          </code>
                        </li>
                        <li>
                          <code className="px-1 py-0.5 bg-slate-200/70 rounded">
                            {'{{invoiceNumber}}'}
                          </code>
                        </li>
                        <li>
                          <code className="px-1 py-0.5 bg-slate-200/70 rounded">
                            {'{{amount}}'}
                          </code>
                        </li>
                      </ul>
                    </div>
                  </div>

                  <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 px-4 py-2.5 text-xs text-slate-700">
                    <div className="text-[11px] font-semibold text-slate-500 mb-0.5">Preview:</div>
                    <div>{whatsappPreview}</div>
                  </div>

                  <WhatsAppLinkCard bizId={biz.id} />
                </section>

                {/* Configuring Footer for selected Invoice Type */}
                <section className="space-y-4 pt-3 border-t border-slate-200">
                  <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-3.5 py-2 text-xs text-blue-700">
                    Configuring footer for: <span className="font-bold">{selectedInvoiceType}</span>
                  </div>

                  <div className="flex items-center gap-3">
                    <ToggleSwitch
                      checked={activeFooter.enabled}
                      onChange={(v) => updateActiveFooter((f) => ({ ...f, enabled: v }))}
                    />
                    <span className="text-xs font-bold text-slate-800">Enable Invoice Footer</span>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-800">Opening Note</label>
                    <textarea
                      rows={4}
                      value={activeFooter.openingNote}
                      onChange={(e) =>
                        updateActiveFooter((f) => ({ ...f, openingNote: e.target.value }))
                      }
                      placeholder="Write opening greeting or subject..."
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                    <div className="text-[11px] text-slate-500">
                      Shown near the top of the document, above the items table, followed by a dotted
                      divider. Use placeholders:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {['{{businessName}}', '{{date}}', '{{invoiceNumber}}', '{{customerName}}'].map(
                        (ph) => (
                          <button
                            key={ph}
                            type="button"
                            onClick={() =>
                              updateActiveFooter((f) => ({
                                ...f,
                                openingNote: f.openingNote + (f.openingNote ? ' ' : '') + ph,
                              }))
                            }
                            className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[11px] text-slate-600 font-mono-num cursor-pointer"
                          >
                            {ph}
                          </button>
                        )
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Wrap text in *asterisks* for bold, _underscores_ for italic, or both (_*text*_)
                      for bold+italic — same as WhatsApp.
                    </div>
                  </div>

                  {/* Footer Sections */}
                  <div className="space-y-3">
                    {activeFooter.sections.map((sec, idx) => (
                      <div
                        key={sec.id}
                        className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-white"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-800">
                            Section {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateActiveFooter((f) => ({
                                ...f,
                                sections: f.sections.filter((s) => s.id !== sec.id),
                              }))
                            }
                            className="text-red-500 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={sec.title}
                          onChange={(e) =>
                            updateActiveFooter((f) => ({
                              ...f,
                              sections: f.sections.map((s) =>
                                s.id === sec.id ? { ...s, title: e.target.value } : s
                              ),
                            }))
                          }
                          placeholder="Section Title (e.g. Terms & Conditions)"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                        <textarea
                          rows={2}
                          value={sec.body}
                          onChange={(e) =>
                            updateActiveFooter((f) => ({
                              ...f,
                              sections: f.sections.map((s) =>
                                s.id === sec.id ? { ...s, body: e.target.value } : s
                              ),
                            }))
                          }
                          placeholder="Section details..."
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        updateActiveFooter((f) => ({
                          ...f,
                          sections: [
                            ...f.sections,
                            { id: uid(), title: 'Additional Notes', body: '' },
                          ],
                        }))
                      }
                      className="px-4 py-2 rounded-lg bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-semibold cursor-pointer"
                    >
                      Add Footer Section
                    </button>
                  </div>

                  {/* Closing Note */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-800">Closing Note</label>
                    <textarea
                      rows={2}
                      value={activeFooter.closingNote}
                      onChange={(e) =>
                        updateActiveFooter((f) => ({ ...f, closingNote: e.target.value }))
                      }
                      placeholder="e.g. We trust this meets your requirements and look forward to your confirmation."
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                    <div className="text-[11px] text-slate-500">
                      Shown after terms, before the signature. Use placeholders:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {['{{businessName}}', '{{date}}', '{{invoiceNumber}}', '{{customerName}}'].map(
                        (ph) => (
                          <button
                            key={ph}
                            type="button"
                            onClick={() =>
                              updateActiveFooter((f) => ({
                                ...f,
                                closingNote: f.closingNote + (f.closingNote ? ' ' : '') + ph,
                              }))
                            }
                            className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[11px] text-slate-600 font-mono-num cursor-pointer"
                          >
                            {ph}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </section>

                {/* Signatures & Page Footer */}
                <section className="space-y-3 pt-3 border-t border-slate-200">
                  <div className="flex items-center gap-3">
                    <ToggleSwitch
                      checked={settings.invoice.showReceiverSignature}
                      onChange={(v) =>
                        setSettings((prev) => ({
                          ...prev,
                          invoice: { ...prev.invoice, showReceiverSignature: v },
                        }))
                      }
                    />
                    <span className="text-xs font-bold text-slate-800">
                      Show Receiver&apos;s Signature
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <ToggleSwitch
                      checked={settings.invoice.showAuthorizedSignatory}
                      onChange={(v) =>
                        setSettings((prev) => ({
                          ...prev,
                          invoice: { ...prev.invoice, showAuthorizedSignatory: v },
                        }))
                      }
                    />
                    <span className="text-xs font-bold text-slate-800">
                      Show Authorized Signatory
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Turn a block off to remove it from the printed invoice.
                  </p>

                  <div className="space-y-1.5 pt-1">
                    <label className="block text-xs font-bold text-slate-800">
                      Signature Template
                    </label>
                    <textarea
                      rows={2}
                      value={settings.invoice.signatureTemplate}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          invoice: { ...prev.invoice, signatureTemplate: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        '{{businessName}}',
                        '__SIGNATURE__',
                        '{{date}}',
                        '{{invoiceNumber}}',
                        '{{customerName}}',
                      ].map((ph) => (
                        <button
                          key={ph}
                          type="button"
                          onClick={() =>
                            setSettings((prev) => ({
                              ...prev,
                              invoice: {
                                ...prev.invoice,
                                signatureTemplate:
                                  prev.invoice.signatureTemplate +
                                  (prev.invoice.signatureTemplate ? ' ' : '') +
                                  ph,
                              },
                            }))
                          }
                          className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[11px] text-slate-600 font-mono-num cursor-pointer"
                        >
                          {ph}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <label className="text-xs font-bold text-slate-800">
                      Signature Image Height (px)
                    </label>
                    <input
                      type="number"
                      min={20}
                      max={200}
                      value={settings.invoice.signatureImageHeight}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          invoice: {
                            ...prev.invoice,
                            signatureImageHeight: Number(e.target.value) || 56,
                          },
                        }))
                      }
                      className="w-20 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-num"
                    />
                    <span className="text-[11px] text-slate-500">
                      Controls the __SIGNATURE__ image size on printed invoices.
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-[1fr_180px] gap-4 pt-2">
                    <div>
                      <label className="block text-xs font-bold text-slate-800 mb-1">
                        Page Footer Text
                      </label>
                      <textarea
                        rows={2}
                        value={settings.invoice.pageFooterText}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            invoice: { ...prev.invoice, pageFooterText: e.target.value },
                          }))
                        }
                        placeholder="e.g. Thank you for your business!\nwww.example.com | +92-300-1234567"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-800 mb-1">
                        Footer Text Size
                      </label>
                      <select
                        value={settings.invoice.footerTextSize}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            invoice: {
                              ...prev.invoice,
                              footerTextSize: e.target.value as 'Small' | 'Medium' | 'Large',
                            },
                          }))
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="Small">Small</option>
                        <option value="Medium">Medium</option>
                        <option value="Large">Large</option>
                      </select>
                    </div>
                  </div>
                </section>

                {/* Payment Term Options */}
                <section className="space-y-3 pt-3 border-t border-slate-200">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-bold text-slate-900">Payment Term Options</h3>
                      <p className="text-[11px] text-slate-500">
                        Customize the credit period buttons shown when adding Payment Terms to a
                        document
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          invoice: { ...prev.invoice, paymentTerms: [...DEFAULT_PAYMENT_TERMS] },
                        }))
                      }
                      className="text-xs font-semibold text-slate-600 hover:text-indigo-600 cursor-pointer"
                    >
                      Reset to defaults
                    </button>
                  </div>

                  <div className="space-y-2">
                    {settings.invoice.paymentTerms.map((pt) => (
                      <div
                        key={pt.id}
                        className="flex items-center justify-between px-3.5 py-2 rounded-lg border border-slate-100 bg-slate-50/70"
                      >
                        <span className="text-xs font-bold text-slate-800">{pt.label}</span>
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-slate-500">{pt.days} days</span>
                          <button
                            type="button"
                            onClick={() =>
                              setSettings((prev) => ({
                                ...prev,
                                invoice: {
                                  ...prev.invoice,
                                  paymentTerms: prev.invoice.paymentTerms.filter(
                                    (x) => x.id !== pt.id
                                  ),
                                },
                              }))
                            }
                            className="text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newTermLabel}
                      onChange={(e) => setNewTermLabel(e.target.value)}
                      placeholder='Label e.g. "Net 89"'
                      className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                    <input
                      type="number"
                      min={1}
                      value={newTermDays}
                      onChange={(e) => setNewTermDays(e.target.value)}
                      placeholder="Days"
                      className="w-24 px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono-num"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const daysNum = Number(newTermDays);
                        if (!newTermLabel.trim() || !daysNum) return;
                        setSettings((prev) => ({
                          ...prev,
                          invoice: {
                            ...prev.invoice,
                            paymentTerms: [
                              ...prev.invoice.paymentTerms,
                              { id: uid(), label: newTermLabel.trim(), days: daysNum },
                            ],
                          },
                        }));
                        setNewTermLabel('');
                        setNewTermDays('');
                      }}
                      className="w-9 h-9 rounded-lg bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </section>

                {/* Print Behavior & QR */}
                <section className="divide-y divide-slate-100 pt-2 border-t border-slate-200">
                  {[
                    {
                      key: 'printPaymentAcknowledgement' as const,
                      label: 'Print Payment Acknowledgement',
                      tip: 'Include a payment receipt slip at the bottom of paid invoices.',
                    },
                    {
                      key: 'hideItemTaxColumnsOnPrint' as const,
                      label: 'Hide item tax columns on print',
                      tip: 'Omit tax % and tax amount columns in printed item tables.',
                    },
                    {
                      key: 'hideTaxDetailsWhenNoTax' as const,
                      label: 'Hide tax details when the bill has no tax',
                      tip: 'Automatically hide tax breakdown when total tax equals zero.',
                    },
                    {
                      key: 'companyNameColorOnPrint' as const,
                      label: 'Company name color on print',
                      tip: 'Use your brand theme color for the business name on printed invoices.',
                    },
                  ].map((row) => (
                    <div key={row.key} className="py-3 flex items-center gap-3">
                      <ToggleSwitch
                        checked={settings.invoice[row.key]}
                        onChange={(v) =>
                          setSettings((prev) => ({
                            ...prev,
                            invoice: { ...prev.invoice, [row.key]: v },
                          }))
                        }
                      />
                      <span className="text-xs font-semibold text-slate-800">
                        {row.label}
                        <InfoTip text={row.tip} />
                      </span>
                    </div>
                  ))}

                  <div className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-bold text-slate-800">E-Invoice QR</div>
                      <div className="text-[11px] text-slate-500">
                        Print an e-invoice QR on invoices. The QR encodes seller name, tax number,
                        date/time, total and VAT. Requires a Tax Number to be set in Additional /
                        Edit Firm.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.invoice.eInvoiceQr}
                      onChange={(v) =>
                        setSettings((prev) => ({
                          ...prev,
                          invoice: { ...prev.invoice, eInvoiceQr: v },
                        }))
                      }
                    />
                  </div>
                </section>
              </div>
            )}

            {/* =====================================================
                TAB 4: TAXES & VAT
               ===================================================== */}
            {activeTab === 'taxes' && (
              <div className="space-y-4 max-w-4xl">
                <div className="divide-y divide-slate-100">
                  <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <ToggleSwitch
                        checked={settings.taxes.enableVat}
                        onChange={(v) =>
                          setSettings((prev) => ({
                            ...prev,
                            taxes: { ...prev.taxes, enableVat: v },
                          }))
                        }
                      />
                      <span className="text-xs font-bold text-slate-800">
                        Enable VAT
                        <InfoTip text="Enable VAT / GST tax fields on items and invoices." />
                      </span>
                    </div>
                    {settings.taxes.enableVat && (
                      <div className="flex items-center gap-2">
                        <label className="text-xs text-slate-500">Default Tax %:</label>
                        <input
                          type="number"
                          step="0.01"
                          value={taxRate}
                          onChange={(e) => setTaxRate(e.target.value)}
                          className="w-24 px-2.5 py-1 text-xs border border-slate-300 rounded-lg font-mono-num"
                        />
                      </div>
                    )}
                  </div>

                  {[
                    {
                      key: 'additionalCessOnItem' as const,
                      label: 'Additional Cess On Item',
                      tip: 'Allow adding an extra Cess tax rate per line item.',
                    },
                    {
                      key: 'reverseCharge' as const,
                      label: 'Reverse Charge',
                      tip: 'Enable Reverse Charge Mechanism (RCM) flag on purchase bills.',
                    },
                    {
                      key: 'enablePlaceOfSupply' as const,
                      label: 'Enable Place of Supply',
                      tip: 'Show State / Place of Supply dropdown on invoices.',
                    },
                    {
                      key: 'compositeScheme' as const,
                      label: 'Composite Scheme',
                      tip: 'Enable Composite Dealer tax reporting.',
                    },
                    {
                      key: 'enableManageTcsRates' as const,
                      label: 'Enable Manage TCS Rates',
                      tip: 'Enable Tax Collected at Source (TCS) on sales invoices.',
                    },
                    {
                      key: 'enableManageTdsRates' as const,
                      label: 'Enable Manage TDS Rates',
                      tip: 'Enable Tax Deducted at Source (TDS) on purchase and expense bills.',
                    },
                  ].map((row) => (
                    <div key={row.key} className="py-3.5 flex items-center gap-3">
                      <ToggleSwitch
                        checked={settings.taxes[row.key]}
                        onChange={(v) =>
                          setSettings((prev) => ({
                            ...prev,
                            taxes: { ...prev.taxes, [row.key]: v },
                          }))
                        }
                      />
                      <span className="text-xs font-bold text-slate-800">
                        {row.label}
                        <InfoTip text={row.tip} />
                      </span>
                    </div>
                  ))}
                </div>

                {/* Manage Tax Rates */}
                <div className="pt-3 space-y-2.5">
                  <div className="text-xs font-bold text-slate-900">Manage Tax Rates</div>
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setNewTaxName('');
                        setNewTaxSection('');
                        setNewTaxRateVal('');
                        setTaxModalKind('tds');
                      }}
                      className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
                    >
                      Manage TDS Rates &gt;
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewTaxName('');
                        setNewTaxSection('');
                        setNewTaxRateVal('');
                        setTaxModalKind('tcs');
                      }}
                      className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
                    >
                      Manage TCS Rates &gt;
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Add, edit, or delete your company&apos;s TDS/TCS tax rates.
                  </p>
                </div>
              </div>
            )}

            {/* =====================================================
                TAB 5: ACCOUNTING
               ===================================================== */}
            {activeTab === 'accounting' && (
              <div className="space-y-5 max-w-4xl">
                <div className="rounded-xl border border-slate-200 px-4 py-3.5 flex items-center justify-between gap-4">
                  <div className="flex items-start gap-2.5">
                    <Calculator className="w-4 h-4 text-slate-700 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-slate-900">Enable Accounting</div>
                      <div className="text-[11px] text-slate-500">
                        Enable or disable accounting features for your firm.
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.accounting.enableAccounting}
                    onChange={(v) =>
                      setSettings((prev) => ({
                        ...prev,
                        accounting: { ...prev.accounting, enableAccounting: v },
                      }))
                    }
                  />
                </div>

                {!settings.accounting.enableAccounting ? (
                  <div className="rounded-xl border border-dashed border-slate-200 py-14 px-6 text-center space-y-2.5">
                    <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                      <Calculator className="w-5 h-5" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-800">
                      Accounting &amp; Journal Entries
                    </h3>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Accounting and journal entry feature is coming soon! You will be able to
                      manage your accounts, ledgers, and journal entries all in one place.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-xs font-bold text-slate-900">
                          Double-Entry Accounting Configuration
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Active ledger basis and fiscal year setup for {bizName}.
                        </p>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-semibold border border-emerald-200">
                        Enabled
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Accounting Method
                        </label>
                        <select
                          value={settings.accounting.accountingMethod}
                          onChange={(e) =>
                            setSettings((prev) => ({
                              ...prev,
                              accounting: {
                                ...prev.accounting,
                                accountingMethod: e.target.value as 'Accrual' | 'Cash',
                              },
                            }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="Accrual">Accrual Basis (Standard)</option>
                          <option value="Cash">Cash Basis</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Fiscal Year Starting Month
                        </label>
                        <select
                          value={settings.accounting.fiscalYearStartMonth}
                          onChange={(e) =>
                            setSettings((prev) => ({
                              ...prev,
                              accounting: {
                                ...prev.accounting,
                                fiscalYearStartMonth: e.target.value,
                              },
                            }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          {['January', 'April', 'July', 'October'].map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* =====================================================
                TAB 6: ADDITIONAL
               ===================================================== */}
            {activeTab === 'additional' && (
              <div className="space-y-5 max-w-4xl">
                {/* Business Profile */}
                <section className="rounded-xl border border-slate-200 p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Firm &amp; Business Profile
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Business Name *
                      </label>
                      <input
                        type="text"
                        value={bizName}
                        onChange={(e) => setBizName(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Country *
                      </label>
                      <select
                        value={country}
                        onChange={(e) => {
                          const nextCountry = e.target.value;
                          setCountry(nextCountry);
                          if (nextCountry !== 'Other') {
                            setCurrency(getCurrencyForCountry(nextCountry));
                          }
                        }}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {GLOBAL_COUNTRY_OPTIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Primary Currency (By Country) *
                      </label>
                      <select
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
                      >
                        {GLOBAL_CURRENCIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code} — {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Phone
                      </label>
                      <input
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Address
                      </label>
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Tax / TRN / NTN Number
                      </label>
                      <input
                        type="text"
                        value={settings.additional.taxNumber}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            additional: { ...prev.additional, taxNumber: e.target.value },
                          }))
                        }
                        placeholder="Used for E-Invoice QR"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </section>

                {/* Admin Login Password Settings */}
                <section className="rounded-xl border border-slate-200 p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Admin Login Credentials
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 max-w-xl">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Admin Username *
                      </label>
                      <input
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Admin Password *
                      </label>
                      <div className="relative">
                        <input
                          type={showPass ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full px-3 py-2 pr-9 text-xs border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPass((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Formatting & Display */}
                <section className="rounded-xl border border-slate-200 p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Formatting &amp; Regional Preferences
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 max-w-xl">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Date Display Format
                      </label>
                      <select
                        value={settings.additional.dateFormat}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            additional: {
                              ...prev.additional,
                              dateFormat: e.target.value as
                                | 'DD-MMM-YYYY'
                                | 'YYYY-MM-DD'
                                | 'DD/MM/YYYY',
                            },
                          }))
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="DD-MMM-YYYY">26-Nov-2026</option>
                        <option value="DD/MM/YYYY">26/11/2026</option>
                        <option value="YYYY-MM-DD">2026-11-26</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Decimal Places (Amounts &amp; Qty)
                      </label>
                      <select
                        value={settings.additional.decimalPlaces}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            additional: {
                              ...prev.additional,
                              decimalPlaces: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value={0}>0 (Whole Numbers)</option>
                        <option value={2}>2 (0.00)</option>
                        <option value={3}>3 (0.000)</option>
                      </select>
                    </div>
                  </div>
                </section>
              </div>
            )}
          </div>

          {/* Sticky Bottom Footer Bar */}
          <div className="border-t border-slate-200 bg-white px-6 py-3 flex items-center justify-between gap-3 shrink-0">
            <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
              {savedNotice && (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span>{savedNotice}</span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleReset}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-semibold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Save
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* =====================================================
          MODALS
         ===================================================== */}
      {/* Set Passcode Modal */}
      {passcodeModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">Set Edit / Delete Passcode</h3>
              </div>
              <button
                type="button"
                onClick={() => setPasscodeModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-500">
                Enter a 4–6 digit passcode required before editing or deleting saved transactions.
              </p>
              <input
                type="password"
                maxLength={6}
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="Enter passcode (e.g. 1234)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasscodeModalOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  updateGeneral({
                    passcode: passcodeInput.trim(),
                    enablePasscode: Boolean(passcodeInput.trim()),
                  });
                  setPasscodeModalOpen(false);
                }}
                className="px-4 py-1.5 text-xs font-semibold bg-[var(--app-primary)] text-white rounded-lg cursor-pointer"
              >
                Save Passcode
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Default Cash Transaction Modal */}
      {defaultCashModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Default Cash Transaction</h3>
              <button
                type="button"
                onClick={() => setDefaultCashModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-500">
                Choose which document groups default to Cash instead of Credit when created.
              </p>
              {[
                { key: 'sales' as const, label: 'Sales Documents (Invoice, POS, Order)' },
                { key: 'purchase' as const, label: 'Purchase Documents (Bill, Order)' },
                { key: 'expenseOtherIncome' as const, label: 'Expense & Other Income' },
                { key: 'misc' as const, label: 'Miscellaneous Documents' },
              ].map((row) => (
                <div
                  key={row.key}
                  className="flex items-center justify-between border border-slate-200 rounded-lg px-3.5 py-2.5"
                >
                  <span className="text-xs font-semibold text-slate-800">{row.label}</span>
                  <ToggleSwitch
                    checked={settings.general.defaultCashTxn[row.key]}
                    onChange={(v) =>
                      updateGeneral({
                        defaultCashTxn: { ...settings.general.defaultCashTxn, [row.key]: v },
                      })
                    }
                  />
                </div>
              ))}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setDefaultCashModalOpen(false)}
                className="px-4 py-1.5 text-xs font-semibold bg-[var(--app-primary)] text-white rounded-lg cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Firm Modal */}
      {(addFirmModalOpen || editingFirm) && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingFirm ? 'Edit Firm / Branch' : 'Add New Firm / Branch'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setAddFirmModalOpen(false);
                  setEditingFirm(null);
                }}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Firm / Branch Name *
                </label>
                <input
                  type="text"
                  value={editingFirm ? editingFirm.name : newFirmName}
                  onChange={(e) =>
                    editingFirm
                      ? setEditingFirm({ ...editingFirm, name: e.target.value })
                      : setNewFirmName(e.target.value)
                  }
                  placeholder="e.g. FALCON TRADING INVESTMENT"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tax / VAT / NTN Number
                </label>
                <input
                  type="text"
                  value={editingFirm ? editingFirm.taxNumber || '' : newFirmTax}
                  onChange={(e) =>
                    editingFirm
                      ? setEditingFirm({ ...editingFirm, taxNumber: e.target.value })
                      : setNewFirmTax(e.target.value)
                  }
                  placeholder="Optional"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  value={editingFirm ? editingFirm.phone || '' : newFirmPhone}
                  onChange={(e) =>
                    editingFirm
                      ? setEditingFirm({ ...editingFirm, phone: e.target.value })
                      : setNewFirmPhone(e.target.value)
                  }
                  placeholder="Optional"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={editingFirm ? editingFirm.address || '' : newFirmAddress}
                  onChange={(e) =>
                    editingFirm
                      ? setEditingFirm({ ...editingFirm, address: e.target.value })
                      : setNewFirmAddress(e.target.value)
                  }
                  placeholder="Optional"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setAddFirmModalOpen(false);
                  setEditingFirm(null);
                }}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (editingFirm) {
                    if (editingFirm.name.trim()) {
                      const nextFirms = firms.map((f) =>
                        f.id === editingFirm.id
                          ? { ...editingFirm, name: editingFirm.name.trim().toUpperCase() }
                          : f
                      );
                      setFirms(nextFirms);
                      onSaveSettings({ firms: nextFirms, activeFirmId }, db.auth);
                    }
                    setEditingFirm(null);
                  } else if (newFirmName.trim()) {
                    const createdFirm: FirmRecord = {
                      id: uid(),
                      name: newFirmName.trim().toUpperCase(),
                      taxNumber: newFirmTax.trim(),
                      phone: newFirmPhone.trim(),
                      address: newFirmAddress.trim(),
                    };
                    const nextFirms = [...firms, createdFirm];
                    setFirms(nextFirms);
                    updateGeneral({ multiFirm: true });
                    onSaveSettings(
                      {
                        firms: nextFirms,
                        activeFirmId,
                        appSettings: {
                          ...settings,
                          general: { ...settings.general, multiFirm: true },
                        },
                      },
                      db.auth
                    );
                    setAddFirmModalOpen(false);
                  }
                }}
                className="px-4 py-1.5 text-xs font-semibold bg-[var(--app-primary)] text-white rounded-lg cursor-pointer"
              >
                {editingFirm ? 'Update Firm' : 'Create Firm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Item Field Modal */}
      {customItemModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Add Custom Item Field</h3>
              <button
                type="button"
                onClick={() => setCustomItemModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Field Label *
                </label>
                <input
                  type="text"
                  value={newItemFieldLabel}
                  onChange={(e) => setNewItemFieldLabel(e.target.value)}
                  placeholder="e.g. Rack No, Brand, Warranty"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Field Type
                </label>
                <select
                  value={newItemFieldType}
                  onChange={(e) =>
                    setNewItemFieldType(e.target.value as 'Text' | 'Number' | 'Date')
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Text">Text</option>
                  <option value="Number">Number</option>
                  <option value="Date">Date</option>
                </select>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCustomItemModalOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!newItemFieldLabel.trim()) return;
                  const entry: CustomFieldEntry = {
                    id: uid(),
                    label: newItemFieldLabel.trim(),
                    type: newItemFieldType,
                    enabled: true,
                  };
                  setSettings((prev) => ({
                    ...prev,
                    customItemFields: [...prev.customItemFields, entry],
                  }));
                  setCustomItemModalOpen(false);
                }}
                className="px-4 py-1.5 text-xs font-semibold bg-[var(--app-primary)] text-white rounded-lg cursor-pointer"
              >
                Add Field
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manage TDS / TCS Rates Modal */}
      {taxModalKind && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Manage {taxModalKind.toUpperCase()} Rates
              </h3>
              <button
                type="button"
                onClick={() => setTaxModalKind(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {(taxModalKind === 'tds' ? settings.taxes.tdsRates : settings.taxes.tcsRates).map(
                  (r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-800">{r.name}</span>
                        {r.section && (
                          <span className="ml-2 text-slate-500">({r.section})</span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono-num font-bold text-indigo-700">{r.rate}%</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSettings((prev) => ({
                              ...prev,
                              taxes: {
                                ...prev.taxes,
                                [taxModalKind === 'tds' ? 'tdsRates' : 'tcsRates']: (
                                  taxModalKind === 'tds'
                                    ? prev.taxes.tdsRates
                                    : prev.taxes.tcsRates
                                ).filter((x) => x.id !== r.id),
                              },
                            }))
                          }
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_100px_80px_auto] gap-2 pt-2 border-t border-slate-200">
                <input
                  type="text"
                  value={newTaxName}
                  onChange={(e) => setNewTaxName(e.target.value)}
                  placeholder="Nature / Title"
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={newTaxSection}
                  onChange={(e) => setNewTaxSection(e.target.value)}
                  placeholder="Section"
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="number"
                  step="0.01"
                  value={newTaxRateVal}
                  onChange={(e) => setNewTaxRateVal(e.target.value)}
                  placeholder="Rate %"
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newTaxName.trim()) return;
                    const entry: TaxRateEntry = {
                      id: uid(),
                      name: newTaxName.trim(),
                      section: newTaxSection.trim(),
                      rate: Number(newTaxRateVal) || 0,
                    };
                    setSettings((prev) => ({
                      ...prev,
                      taxes: {
                        ...prev.taxes,
                        [taxModalKind === 'tds' ? 'tdsRates' : 'tcsRates']: [
                          ...(taxModalKind === 'tds'
                            ? prev.taxes.tdsRates
                            : prev.taxes.tcsRates),
                          entry,
                        ],
                      },
                    }));
                    setNewTaxName('');
                    setNewTaxSection('');
                    setNewTaxRateVal('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[var(--app-primary)] text-white text-xs font-semibold cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Confirm Save Settings Modal */}
      {confirmSaveOpen && (
        <div className="fixed inset-0 z-[100] bg-slate-900/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Save className="w-4 h-4 text-[var(--app-primary)]" />
                <h3 className="text-sm font-bold text-slate-900">Confirm Save Settings</h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmSaveOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-2 text-xs text-slate-600 leading-relaxed">
              <p className="font-semibold text-slate-900">
                Are you sure you want to save these software settings?
              </p>
              <p>
                After confirming, your changes will be saved and you will return automatically.
              </p>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmSaveOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmSaveOpen(false);
                  executeSaveSettings(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-semibold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Confirm &amp; Save</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
