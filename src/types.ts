export type NavSection =
  | 'home'
  | 'items'
  | 'godown'
  | 'parties'
  | 'loyalty'
  | 'hr'
  | 'hr_employees'
  | 'hr_masters'
  | 'hr_custom_fields'
  | 'hr_assets'
  | 'hr_payroll'
  | 'sales'
  | 'sale_quotation'
  | 'proforma_invoice'
  | 'sale_order'
  | 'delivery_challan'
  | 'sale_return'
  | 'job_work_out'
  | 'pos'
  | 'store'
  | 'coupons'
  | 'customer_data'
  | 'ai_sales_agent'
  | 'bank_transfer'
  | 'delivery_company'
  | 'travel'
  | 'restaurant'
  | 'printing'
  | 'pizza_shop'
  | 'pharmacy'
  | 'purchase'
  | 'purchase_order'
  | 'purchase_return'
  | 'expenses'
  | 'payment'
  | 'payment_out'
  | 'report'
  | 'bank'
  | 'cash_payments'
  | 'cod_account'
  | 'petty_cash'
  | 'cheque'
  | 'loan_account'
  | 'utilities'
  | 'import_item'
  | 'import_parties'
  | 'bulk_update_items'
  | 'export_item'
  | 'export_parties'
  | 'recycle_bin'
  | 'purchase_limit'
  | 'close_fy'
  | 'track_salesperson'
  | 'system_audit'
  | 'backup'
  | 'settings'
  | 'edit_company';

export type ReportTab =
  | 'sales'
  | 'purchase'
  | 'daybook'
  | 'all_transactions'
  | 'pnl'
  | 'bill_wise_profit'
  | 'cashflow'
  | 'balance_sheet'
  | 'pos_salesperson'
  | 'job_work'
  | 'party'
  | 'all_parties'
  | 'party_monthly_balance'
  | 'party_by_item'
  | 'sale_purchase_by_party'
  | 'sale_purchase_by_party_group'
  | 'party_wise_pnl'
  | 'tax_report'
  | 'tax_rate'
  | 'sale_vat'
  | 'purchase_vat'
  | 'stock'
  | 'stock_detail'
  | 'item_sales_analysis'
  | 'low_stock_alert'
  | 'stock_summary_category'
  | 'sale_purchase_by_category'
  | 'item_wise_discount'
  | 'item_report_by_party'
  | 'item_wise_pnl'
  | 'item_sale_purchase'
  | 'item_category_pnl'
  | 'item_ledger'
  | 'item_supplier_analysis'
  | 'financial_flow'
  | 'unified_ledger'
  | 'bank_statement'
  | 'discount_report'
  | 'cleaning_report'
  | 'visa_expiry_report'
  | 'expense_report'
  | 'expense_category_report'
  | 'expense_item_report'
  | 'sale_purchase_orders'
  | 'sale_purchase_order_item'
  | 'user_transactions'
  | 'loan_report'
  | 'custom_report_builder'
  | 'module_overview'
  | 'travel_report'
  | 'restaurant_report'
  | 'pizza_report'
  | 'pharmacy_report'
  | 'printing_report';

export type LangCode = 'en' | 'ur';

export interface AuthConfig {
  username: string;
  password: string;
}

export interface SyncableRecord {
  id: string;
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface UnitRecord extends SyncableRecord {
  id: string;
  name: string;
  short: string;
}

export interface UnitConversion extends SyncableRecord {
  id: string;
  fromUnit: string;
  toUnit: string;
  rate: number;
}

export interface CategoryRecord extends SyncableRecord {
  id: string;
  name: string;
  parentId: string;
  description: string;
}

export interface WholesaleBreak {
  minQty: number;
  price: number;
}

export interface ItemRecord {
  id: string;
  type: 'product' | 'service';
  serviceGroup?: string;
  name: string;
  code: string;
  categoryId: string;
  unit: string;
  secUnit: string;
  convRate: number;
  buyPrice: number;
  purchaseTaxMode?: 'without' | 'with';
  sellPrice: number;
  mrp: number;
  taxMode: 'without' | 'with';
  itemTaxRate?: number;
  discVal: number;
  discType: 'pct' | 'flat';
  wholesaleBreaks?: WholesaleBreak[];
  stock: number;
  openingPricePerUnit?: number;
  asOfDate?: string;
  mfgDate?: string;
  minStock: number;
  expiry: string;
  location: string;
  godownStock?: Record<string, number>;
  image: string;
  storePrice?: number;
  storeWholesalePrice?: number;
  storeVisible?: boolean;
  storeInStock?: boolean;
  storeInStockManual?: boolean;
  firmId?: string;
  firmName?: string;
  description?: string;
  showDescriptionOnOnlineStore?: boolean;
  showDiscountOnOnlineStore?: boolean;
  images?: string[];
  videos?: string[];
  shortDescription?: string;
  longDescription?: string;
  isNewArrival?: boolean;
  isBestSelling?: boolean;
  isDraft?: boolean;
  urlHandle?: string;
  brand?: string;
  weight?: string;
  dimensions?: string;
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface PartyGroup {
  id: string;
  name: string;
  description: string;
}

export interface PartyCustomField {
  label: string;
  value: string;
}

export interface PartyRecord {
  id: string;
  name: string;
  type: 'customer' | 'supplier' | 'both';
  phone: string;
  balance: number;
  country?: string;
  state?: string;
  gstType?: 'Unregistered' | 'Registered';
  gstNumber?: string;
  email?: string;
  contactPerson?: string;
  groupId?: string;
  billingAddress?: string;
  shippingAddress?: string;
  asOfDate?: string;
  loyaltyOpeningBalance?: number;
  loyaltyAsOfDate?: string;
  creditDays?: number;
  creditLimitMode?: 'none' | 'custom';
  creditLimit?: number;
  partyDiscountBasis?: 'sale' | 'mrp';
  partyDiscountPct?: number;
  paymentReminders?: boolean;
  paymentReminderDays?: number;
  loyaltyPointsEnabled?: boolean;
  additionalFields?: PartyCustomField[];
  paymentTerms?: string;
  notes?: string;
  firmId?: string;
  firmName?: string;
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface InvoiceLine {
  itemId: string;
  name: string;
  qty: number;
  unit: string;
  secQty?: number;
  secUnit?: string;
  convRate?: number;
  price: number;
  discPct?: number;
  discAmt?: number;
  taxRate?: number;
  taxAmt?: number;
  taxType?: 'without' | 'with';
  total: number;
}

export interface PaymentSplit {
  id: string;
  method: string;
  amount: number;
  reference?: string;
}

export interface AdditionalCharge {
  id: string;
  label: string;
  amount: number;
}

export interface AttachmentRecord {
  id: string;
  name: string;
  type: string;
  dataUrl: string;
}

export type SalesDocKind =
  | 'sale_invoice'
  | 'sale_quotation'
  | 'proforma_invoice'
  | 'sale_order'
  | 'delivery_challan'
  | 'sale_return'
  | 'job_work_out'
  | 'purchase_bill'
  | 'purchase_order'
  | 'purchase_return'
  | 'expense';

export type BusinessUnitTag =
  | 'Product Sale'
  | 'Travel Agency'
  | 'Printing Press'
  | 'Restaurant'
  | 'Pizza Shop'
  | 'Pharmacy';

export interface InvoiceRecord {
  id: string;
  invNo: string;
  manualInvNo?: string;
  type: 'sale' | 'purchase';
  businessUnit?: BusinessUnitTag;
  date: string;
  time?: string;
  dueDate?: string;
  godown?: string;
  partyId: string;
  partyName: string;
  phone?: string;
  billingName?: string;
  billingAddress?: string;
  payMode: 'cash' | 'credit';
  lines: InvoiceLine[];
  subtotal: number;
  discount: number;
  additionalDiscPct?: number;
  additionalDiscAmt?: number;
  tax: number;
  invoiceTaxRate?: number;
  invoiceTaxAmt?: number;
  serviceCharge?: number;
  shipping?: number;
  packaging?: number;
  adjustment?: number;
  extraCharges?: AdditionalCharge[];
  roundOffEnabled?: boolean;
  roundOffAmt?: number;
  loyaltyRedeemed?: number;
  grandTotal: number;
  paidAmount?: number;
  status?: 'Paid' | 'Partial' | 'Unpaid' | 'Cancelled';
  transportName?: string;
  vehicleNumber?: string;
  deliveryDate?: string;
  deliveryLocation?: string;
  deliveryCompanyId?: string;
  deliveryCompanyName?: string;
  deliveryPaymentMode?: 'Online' | 'COD';
  deliveryChargeType?: 'service' | 'per_kg' | 'per_pack';
  deliveryWeightUnit?: 'kg' | 'g';
  deliveryKg?: number;
  deliveryPacks?: number;
  deliveryServiceCharge?: number;
  deliveryBaseCharge?: number;
  deliveryCodFee?: number;
  deliverySalesTax?: number;
  deliveryIncomeTax?: number;
  deliveryReturnCharge?: number;
  deliveryCustomerReceived?: number;
  deliveryPaidAmount?: number;
  deliveryTrackingNo?: string;
  deliveryStatus?: 'confirmed' | 'delivered' | 'returned';
  salesperson?: string;
  shiftId?: string;
  paymentSplits?: PaymentSplit[];
  paymentTerms?: string;
  attachments?: AttachmentRecord[];
  notes?: string;
  travelBooking?: TravelBookingDetails;
  firmId?: string;
  firmName?: string;
  createdByUserId?: string;
  createdByName?: string;
  linkedAdjustments?: DocumentLinkEntry[];
  ingredientDeductions?: {
    itemId: string;
    name: string;
    qty: number;
  }[];
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface SalesDocumentRecord {
  id: string;
  docType: Exclude<SalesDocKind, 'sale_invoice'>;
  docNo: string;
  manualInvNo?: string;
  businessUnit?: BusinessUnitTag;
  date: string;
  time: string;
  dueDate?: string;
  godown?: string;
  partyId: string;
  partyName: string;
  phone?: string;
  billingName?: string;
  billingAddress?: string;
  payMode: 'cash' | 'credit';
  lines: InvoiceLine[];
  subtotal: number;
  discount: number;
  additionalDiscPct?: number;
  additionalDiscAmt?: number;
  tax: number;
  invoiceTaxRate?: number;
  invoiceTaxAmt?: number;
  serviceCharge?: number;
  shipping?: number;
  packaging?: number;
  adjustment?: number;
  extraCharges?: AdditionalCharge[];
  roundOffEnabled?: boolean;
  roundOffAmt?: number;
  grandTotal: number;
  paidAmount: number;
  status: 'Paid' | 'Partial' | 'Unpaid' | 'Open' | 'Converted' | 'Cancelled';
  transportName?: string;
  vehicleNumber?: string;
  deliveryDate?: string;
  deliveryLocation?: string;
  deliveryCompanyId?: string;
  deliveryCompanyName?: string;
  deliveryPaymentMode?: 'Online' | 'COD';
  deliveryChargeType?: 'service' | 'per_kg' | 'per_pack';
  deliveryWeightUnit?: 'kg' | 'g';
  deliveryKg?: number;
  deliveryPacks?: number;
  deliveryServiceCharge?: number;
  deliveryBaseCharge?: number;
  deliveryCodFee?: number;
  deliverySalesTax?: number;
  deliveryIncomeTax?: number;
  deliveryReturnCharge?: number;
  deliveryCustomerReceived?: number;
  deliveryPaidAmount?: number;
  deliveryTrackingNo?: string;
  deliveryStatus?: 'confirmed' | 'delivered' | 'returned';
  paymentSplits?: PaymentSplit[];
  paymentTerms?: string;
  attachments?: AttachmentRecord[];
  notes?: string;
  travelBooking?: TravelBookingDetails;
  firmId?: string;
  firmName?: string;
  createdByUserId?: string;
  createdByName?: string;
  linkedAdjustments?: DocumentLinkEntry[];
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface DocumentLinkEntry {
  targetId: string;
  targetSource: 'payment' | 'invoice' | 'salesDoc' | 'expense';
  targetDocType: string;
  refNo: string;
  date: string;
  amount: number;
}

export interface PaymentLinkedTxn {
  txnId: string;
  source: 'invoice' | 'salesDoc' | 'expense' | 'travelSupplierBill';
  docType: string;
  refNo: string;
  amount: number;
}

export interface PaymentRecord {
  id: string;
  receiptNo?: string;
  date: string;
  partyId: string;
  partyName: string;
  deliveryCompanyId?: string;
  deliveryCompanyName?: string;
  type: 'Received' | 'Paid';
  payMode?: string;
  paymentSplits?: PaymentSplit[];
  reference?: string;
  amount: number;
  note: string;
  linkedTxns?: PaymentLinkedTxn[];
  firmId?: string;
  firmName?: string;
  createdByUserId?: string;
  createdByName?: string;
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface ExpenseRecord {
  id: string;
  expNo?: string;
  date: string;
  time?: string;
  dueDate?: string;
  godown?: string;
  category: string;
  partyId?: string;
  partyName?: string;
  phone?: string;
  billingName?: string;
  billingAddress?: string;
  payMode?: 'cash' | 'credit';
  lines?: InvoiceLine[];
  subtotal?: number;
  discount?: number;
  additionalDiscPct?: number;
  additionalDiscAmt?: number;
  tax?: number;
  invoiceTaxRate?: number;
  invoiceTaxAmt?: number;
  serviceCharge?: number;
  shipping?: number;
  packaging?: number;
  adjustment?: number;
  extraCharges?: AdditionalCharge[];
  roundOffEnabled?: boolean;
  roundOffAmt?: number;
  amount: number;
  paidAmount?: number;
  status?: 'Paid' | 'Partial' | 'Unpaid';
  paymentSplits?: PaymentSplit[];
  paymentTerms?: string;
  attachments?: AttachmentRecord[];
  note: string;
  firmId?: string;
  firmName?: string;
  createdByUserId?: string;
  createdByName?: string;
  linkedAdjustments?: DocumentLinkEntry[];
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface BankAccount {
  id: string;
  name: string;
  balance: number;
  accountOwner?: string;
  accountNumber?: string;
  iban?: string;
  qrUrl?: string;
  asOfDate?: string;
  notes?: string;
  printOnInvoices?: boolean;
  showOnOnlineStore?: boolean;
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface BankTransaction {
  id: string;
  bankId: string;
  date: string;
  type:
    | 'Bank To Cash Transfer'
    | 'Cash To Bank Transfer'
    | 'Bank To Bank Transfer'
    | 'Transfer to Petty Cash'
    | 'Receive from Petty Cash'
    | 'Adjust Bank Balance';
  details: string;
  counterparty: string;
  amount: number; // positive = inflow to this bank, negative = outflow from this bank
  pairId?: string;
  firmId?: string;
  firmName?: string;
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface PettyCashWallet {
  id: string;
  name: string;
  balance: number;
  asOfDate?: string;
  projectName?: string;
  ownerName?: string;
  notes?: string;
}

export interface PettyCashTransaction {
  id: string;
  walletId: string;
  date: string;
  type: 'Expense' | 'deposit' | 'transfer';
  description: string;
  head: string;
  amount: number; // positive = deposit, negative = expense/outflow
  pairId?: string;
  firmId?: string;
  firmName?: string;
}

export interface ChequeRecord {
  id: string;
  date: string;
  type: 'Received' | 'Paid';
  partyName: string;
  chequeNo: string;
  bankName?: string;
  amount: number;
  status: 'Pending' | 'Cleared' | 'Bounced';
  note?: string;
}

export interface LoanAccount {
  id: string;
  partyName: string;
  partyId?: string;
  lenderBank?: string;
  accountNumber?: string;
  description?: string;
  balance: number;
  asOfDate?: string;
  loanReceivedIn?: string;
  updateBankCash?: boolean;
  interestRate?: number;
  termMonths?: number;
  processingFee?: number;
  processingFeePaidFrom?: string;
}

export interface LoanTransaction {
  id: string;
  loanId: string;
  type: 'Opening Loan' | 'Take more loan' | 'Make Payment' | 'Charges on Loan';
  date: string;
  principal: number;
  interestAndCharges: number;
  totalAmount: number;
  accountMethod?: string;
  note?: string;
}

export interface EmployeeDocument {
  id: string;
  docType: string;
  docNumber: string;
  issueDate?: string;
  expiryDate?: string;
  notes?: string;
}

export interface EmployeeRecord {
  id: string;
  code?: string;
  name: string;
  role: string;
  department?: string;
  platform?: string;
  workLocation?: string;
  phone: string;
  email?: string;
  salary: number;
  status?: 'Active' | 'Inactive';
  joiningDate?: string;
  cnicOrId?: string;
  bankAccount?: string;
  notes?: string;
  documents?: EmployeeDocument[];
  customValues?: Record<string, string>;
  userId?: string;
  password?: string;
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface HrExpenseClaimRecord {
  id: string;
  entryType: 'company_paid' | 'staff_claim';
  employeeId: string;
  employeeName: string;
  date: string;
  category: string;
  description: string;
  receiptNo?: string;
  amount: number;
  status: 'Pending' | 'Settled';
  settledOn?: string;
  payMode?: string;
  mappedTxnId?: string;
  mappedTxnRef?: string;
  accountingExpenseId?: string;
  notes?: string;
}

export interface HrSalaryComponent {
  id: string;
  name: string;
  kind: 'allowance' | 'deduction';
  calcType: 'fixed' | 'percent';
  defaultValue: number;
}

export interface HrMasterEntry {
  id: string;
  name: string;
  status: 'Active' | 'Inactive';
}

export interface HrMasterConfig {
  departments: string[];
  designations: string[];
  documentTypes: string[];
  expenseCategories: string[];
  salaryComponents: HrSalaryComponent[];
  platforms?: HrMasterEntry[];
  workLocations?: HrMasterEntry[];
}

export interface HrCustomFieldDef {
  id: string;
  label: string;
  fieldType: 'text' | 'number' | 'date' | 'select';
  options?: string[];
  required: boolean;
  active: boolean;
}

export interface HrAssetCategoryRecord {
  id: string;
  name: string;
  description?: string;
  createdAt?: string;
}

export interface EmployeeAssetRecord {
  id: string;
  categoryId?: string;
  assetName: string;
  assetTag: string;
  category: string;
  employeeId: string;
  employeeName: string;
  issueDate: string;
  returnDate?: string;
  value: number;
  condition: 'New' | 'Good' | 'Fair' | 'Damaged';
  status: 'Available' | 'Issued' | 'Returned' | 'Damaged';
  notes?: string;
}

export interface PayrollRunLine {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  role: string;
  department?: string;
  workingDays: number;
  presentDays: number;
  scheduledHours?: number;
  workedHours?: number;
  proratedBase?: number;
  baseSalary: number;
  allowances: number;
  overtimeOrBonus: number;
  claimsPayout: number;
  deductions: number;
  grossPay?: number;
  netPay: number;
  settledClaimIds?: string[];
  note?: string;
}

export interface PayrollRunRecord {
  id: string;
  month: string; // YYYY-MM
  runDate: string;
  payMode: string;
  status: 'Draft' | 'Paid';
  lockedAt?: string;
  totalGross: number;
  totalDeductions: number;
  totalClaims: number;
  totalNet: number;
  lines: PayrollRunLine[];
  accountingExpenseId?: string;
}

export interface PosShiftRecord {
  id: string;
  salespersonId: string;
  salespersonName: string;
  userId?: string;
  date: string;
  startedAt: string;
  closedAt?: string;
  status: 'open' | 'closed';
  invoiceIds: string[];
}

export interface LoyaltySettings {
  enabled: boolean;
  spendAmount: number;
  earnAmount: number;
  minInvoiceForEarn: number;
  maxRedeemPct: number;
  minInvoiceForRedeem: number;
}

export interface LoyaltyTransaction {
  id: string;
  date: string;
  partyId: string;
  partyName: string;
  type: 'earned' | 'redeemed';
  amount: number;
  invoiceId?: string;
  note: string;
}

export interface InvoicePrintColumns {
  sr: boolean;
  serviceStaff: boolean;
  image: boolean;
  item: boolean;
  secondaryName: boolean;
  itemDesc: boolean;
  itemCode: boolean;
  batchNo: boolean;
  modelNo: boolean;
  size: boolean;
  mrp: boolean;
  expiryDate: boolean;
  mfgDate: boolean;
  category: boolean;
  primaryQty: boolean;
  unit: boolean;
  secQty: boolean;
  freeQty: boolean;
  pricePerUnit: boolean;
  disc: boolean;
  extraDiscAmt?: boolean;
  serviceCharge?: boolean;
  taxableAmt?: boolean;
  tax: boolean;
  taxAmt: boolean;
  amount: boolean;
  customField1?: boolean;
  customField2?: boolean;
  customField3?: boolean;
  customField4?: boolean;
  customField5?: boolean;
  customField6?: boolean;
}

export interface InvoicePrintSettings {
  theme: string;
  printerMode: 'regular' | 'thermal';
  paperSize: 'A4' | 'A5' | 'Letter';
  thermalWidth: '80mm' | '58mm';
  orientation: 'portrait' | 'landscape';
  fontSize: number;
  brandColor: string;
  printOriginalDuplicate: boolean;
  showBankDetails: boolean;
  selectedBankId: string;
  showSignature: boolean;
  columns: InvoicePrintColumns;
}

export interface BusinessProfile {
  id: string;
  name: string;
  ownerName?: string;
  phone: string;
  country?: string;
  address: string;
  arabicAddress?: string;
  gstNumber?: string;
  email?: string;
  website?: string;
  bilingualName?: string;
  secondaryFirmName?: string;
  logoUrl?: string;
  signatureUrl?: string;
  bannerUrl?: string;
  companyAuth?: AuthConfig;
  currency: string;
  taxRate: number;
  godowns?: string[];
  godownDetails?: GodownRecord[];
  stockTransfers?: StockTransferRecord[];
  units: UnitRecord[];
  conversions: UnitConversion[];
  categories: CategoryRecord[];
  items: ItemRecord[];
  partyGroups?: PartyGroup[];
  parties: PartyRecord[];
  loyaltySettings?: LoyaltySettings;
  loyaltyTransactions?: LoyaltyTransaction[];
  printSettings?: InvoicePrintSettings;
  favouriteItemIds?: string[];
  invoices: InvoiceRecord[];
  salesDocs?: SalesDocumentRecord[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  expenseCategories?: string[];
  banks: BankAccount[];
  bankTransactions?: BankTransaction[];
  pettyCashWallets?: PettyCashWallet[];
  pettyCashTransactions?: PettyCashTransaction[];
  cheques?: ChequeRecord[];
  loanAccounts?: LoanAccount[];
  loanTransactions?: LoanTransaction[];
  recycleBin?: {
    id: string;
    entityType: 'invoice' | 'salesDoc' | 'expense' | 'payment';
    txnDate: string;
    refNo: string;
    partyName: string;
    label: string;
    payMode: string;
    amount: number;
    deletedOn: string;
    deletedBy?: string;
    payload: Record<string, unknown>;
  }[];
  purchaseLimitSettings?: {
    enabled: boolean;
    limitAmount: number;
    applyTo: 'purchase_only' | 'purchase_and_sale';
  };
  closedFinancialYears?: {
    fy: string;
    closedOn: string;
  }[];
  syncSettings?: SyncShareSettings;
  customRoles?: CustomRoleRecord[];
  syncedUsers?: SyncedUserRecord[];
  appSettings?: AppSettings;
  firms?: FirmRecord[];
  activeFirmId?: string;
  onlineStore?: OnlineStoreConfig;
  onlineOrders?: OnlineStoreOrder[];
  onlineFollowers?: OnlineStoreFollower[];
  onlineStoreNotifications?: OnlineStoreNotification[];
  discountCoupons?: DiscountCouponRecord[];
  deliveryCompanies?: DeliveryCompanyRecord[];
  deliveryCompanyPayments?: DeliveryCompanyPayment[];
  travelBookings?: TravelRecordEntry[];
  travelPackages?: TravelPackageRecord[];
  travelSectors?: string[];
  travelExchangeRates?: Record<string, number>;
  travelAirlinePortals?: TravelAirlinePortal[];
  travelPortalTxns?: TravelPortalTransaction[];
  travelSupplierBills?: TravelSupplierBill[];
  travelVisaApplications?: TravelVisaApplication[];
  travelVisaCountries?: string[];
  travelVisaNationalities?: string[];
  restaurantConfig?: RestaurantConfig;
  restaurantTables?: RestaurantTable[];
  restaurantMenu?: RestaurantMenuItem[];
  restaurantOrders?: RestaurantOrder[];
  restaurantKots?: RestaurantKotTicket[];
  restaurantWaiters?: string[];
  printingConfig?: PrintingConfig;
  printingServices?: PrintingServiceItem[];
  printingJobs?: PrintingJobOrder[];
  pizzaConfig?: PizzaConfig;
  pizzaMenu?: PizzaMenuItem[];
  pizzaOrders?: PizzaOrder[];
  pizzaRiders?: PizzaRider[];
  pharmacyConfig?: PharmacyConfig;
  pharmacyMedicines?: PharmacyMedicineItem[];
  pharmacyBatches?: PharmacyBatchRecord[];
  pharmacySales?: PharmacySaleRecord[];
  activePosShift?: PosShiftRecord | null;
  posShiftHistory?: PosShiftRecord[];
  whatsappSession?: {
    connected: boolean;
    phone?: string;
    connectedAt?: string;
    deviceLabel?: string;
  };
  employees: EmployeeRecord[];
  hrExpenseClaims?: HrExpenseClaimRecord[];
  hrMasters?: HrMasterConfig;
  hrCustomFields?: HrCustomFieldDef[];
  hrAssetCategories?: HrAssetCategoryRecord[];
  employeeAssets?: EmployeeAssetRecord[];
  payrollRuns?: PayrollRunRecord[];
  salespersonLocations?: SalespersonCheckIn[];
  appliedStaffEventIds?: string[];
  deviceSessions?: DeviceSessionRecord[];
  updatedAt?: number;
}

export interface SalespersonCheckIn {
  id: string;
  salespersonName: string;
  salespersonEmail?: string;
  employeeId?: string;
  lat: number;
  lng: number;
  accuracy?: number;
  note?: string;
  invoiceNo?: string;
  createdAt: string;
  updatedAt?: number;
}

export interface DeliveryCompanyPayment {
  id: string;
  companyId: string;
  companyName: string;
  date: string;
  amount: number;
  payMode: string;
  reference?: string;
  note?: string;
  firmId?: string;
  firmName?: string;
}

export interface DeliveryCompanyRecord {
  id: string;
  companyName: string;
  contactPerson: string;
  contactNumber: string;
  trackingUrl: string;
  serviceRate: number;
  perKgRate: number;
  perBoxRate: number;
  rateUpTo500g?: number;
  rate500gTo1kg?: number;
  additionalWeightRate?: number;
  additionalWeightUnit?: 'per_500g' | 'per_kg' | 'proportional_kg';
  codHandlingPct?: number;
  salesTaxPct?: number;
  incomeTaxPct?: number;
  taxBasis?: 'cod_amount' | 'split_gst_fee_wht_cod' | 'delivery_charges';
  returnChargeMode?: 'base_delivery' | 'full_delivery' | 'custom' | 'none';
  returnFixedRate?: number;
  active?: boolean;
  createdAt: string;
}

export interface OnlineStoreConfig {
  slug: string;
  storeName: string;
  description: string;
  address: string;
  gstNumber?: string;
  phone: string;
  email: string;
  logo?: string;
  storeViews: number;
  deliveryChargesEnabled?: boolean;
  deliveryCharge?: number;
  deliveryRate500g?: number;
  deliveryRate1kg?: number;
  deliveryRateExtraPerKg?: number;
  freeDeliveryMinOrder?: number;
  allowPickupNoDelivery?: boolean;
  deliveryNote?: string;
  followerCount?: number;
  active?: boolean;
  syncServicesToStore?: boolean;
  onlineBankIds?: string[];
  customWebsiteUrl?: string;
  marketConnected?: boolean;
}

export interface OnlineStoreFollower {
  id: string;
  name: string;
  phone: string;
  email?: string;
  followedAt: string;
  date: string;
  notifyWhatsApp?: boolean;
  notifyBrowser?: boolean;
  active?: boolean;
  source?: 'storefront' | 'manual';
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface OnlineStoreNotification {
  id: string;
  type: 'new_product' | 'announcement';
  productId?: string;
  productName: string;
  productPrice: number;
  productImage?: string;
  categoryName?: string;
  title: string;
  message: string;
  sentAt: string;
  date: string;
  followerCount: number;
  whatsappSentCount?: number;
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface OnlineStoreOrderItem {
  itemId: string;
  name: string;
  qty: number;
  price: number;
  total: number;
  image?: string;
}

export interface OnlineStoreOrder {
  id: string;
  orderNo: string;
  orderRefId: string;
  placedAt: string;
  date: string;
  status: 'Open' | 'Delivered' | 'Cancelled' | 'Returned';
  customerName: string;
  address: string;
  phone: string;
  partyId?: string;
  firmId?: string;
  firmName?: string;
  deliveryType?: 'delivery' | 'pickup';
  items: OnlineStoreOrderItem[];
  subtotal: number;
  discount: number;
  otherCharges: number;
  total: number;
  convertedToSale?: boolean;
  convertedInvNo?: string;
  deliveryCompanyId?: string;
  deliveryCompanyName?: string;
  trackingNumber?: string;
  customerEmail?: string;
  customerUid?: string;
  customerType?: 'retail' | 'wholesale';
  wholesaleId?: string;
  paymentMethod?: 'cod' | 'bank_transfer';
  paymentBankId?: string;
  paymentBankName?: string;
  paymentBankTitle?: string;
  paymentBankAccountNo?: string;
  paymentBankIban?: string;
  paymentRef?: string;
  paymentSlip?: string;
  totalWeightKg?: number;
  weightEdited?: boolean;
  deliveryChargeEdited?: boolean;
  deliverySuggestedFee?: number;
  couponCode?: string;
  couponDiscountPct?: number;
  stockDeducted?: boolean;
  orderConfirmed?: boolean;
  orderConfirmedAt?: string;
  orderConfirmedNote?: string;
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface DiscountCouponRecord {
  id: string;
  code: string;
  discountPct: number;
  active: boolean;
  minOrder?: number;
  maxDiscount?: number;
  expiresAt?: string;
  usageCount?: number;
  note?: string;
  createdAt: string;
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface FirmRecord {
  id: string;
  name: string;
  taxNumber?: string;
  phone?: string;
  address?: string;
  isDefault?: boolean;
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface CustomFieldEntry {
  id: string;
  label: string;
  type: 'Text' | 'Number' | 'Date';
  enabled: boolean;
}

export interface DocItemSettings {
  itemTableEnabled: boolean;
  itemTableColumns: Record<string, boolean>;
  itemTableCustomFields: CustomFieldEntry[];
  summaryCardEnabled: boolean;
  summaryCardFields: Record<string, boolean>;
  partyInfoEnabled: boolean;
  partyInfoFields: Record<string, boolean>;
  partyInfoCustomFields: CustomFieldEntry[];
  shippingInfoEnabled: boolean;
  shippingInfoFields: Record<string, boolean>;
  shippingInfoCustomFields: CustomFieldEntry[];
  documentDetailsEnabled: boolean;
  documentDetailsFields: Record<string, boolean>;
  docNumberPrefixes: string[];
  docNumberSuffixes: string[];
  documentDetailsCustomFields: CustomFieldEntry[];
  documentFooterEnabled: boolean;
  documentFooterFields: Record<string, boolean>;
  deliveryInfoEnabled: boolean;
  deliveryInfoFields: Record<string, boolean>;
  paymentInfoEnabled: boolean;
  paymentInfoFields: Record<string, boolean>;
}

export interface InvoiceFooterConfig {
  enabled: boolean;
  openingNote: string;
  sections: { id: string; title: string; body: string }[];
  closingNote: string;
}

export interface TaxRateEntry {
  id: string;
  name: string;
  section: string;
  rate: number;
}

export interface AppSettings {
  general: {
    enableGodownTransfer: boolean;
    enablePasscode: boolean;
    passcode: string;
    enableMultiCurrency: boolean;
    supportedCurrencies: string[];
    manufacturing: boolean;
    categoryHierarchy: boolean;
    restaurantMode: boolean;
    printingPressMode: boolean;
    pizzaShopMode: boolean;
    pharmacyMode: boolean;
    partyLending: boolean;
    batchTracking: boolean;
    partyWiseItemRate: boolean;
    travelButton: boolean;
    multiFirm: boolean;
    deliveryChallan: boolean;
    serialNoTracking: boolean;
    simpleUnitMode: boolean;
    saleLinesStartInSecondaryUnit: boolean;
    partyCode: boolean;
    partyCustomFields: CustomFieldEntry[];
    customFormulas: boolean;
    itemAssetTracking: boolean;
    blockNegativeStock: boolean;
    blockSaleBelowPurchase: boolean;
    posShowPurchasePrice: boolean;
    posShowMrpLabel: boolean;
    posShowOnlyInStock: boolean;
    defaultCashTxn: {
      sales: boolean;
      purchase: boolean;
      expenseOtherIncome: boolean;
      misc: boolean;
    };
    manualPurchaseInvNo: boolean;
    manualSaleInvNo?: boolean;
    manualBillNoOnInvoices?: boolean;
    manualExpenseNo: boolean;
    manualSaleOrderNo: boolean;
    fixedAssets: boolean;
    otherIncome: boolean;
    production: boolean;
    pettyCash: boolean;
    settlementDiscountOnPayments: boolean;
    paymentProcessedBy: boolean;
    paymentReceiptNumberFormat: string;
    documentTracking: boolean;
    brokerage: boolean;
    projectManagement: boolean;
    hrModule: boolean;
    employeeAssets: boolean;
    payrollManagement: boolean;
    hrExpiryAlertDays?: number;
    hrWorkingDaysPerMonth?: number;
    hrDailyWorkingHours?: number;
    hrWeeklyOffDays?: string[]; // e.g. ['Fri'] or ['Sun']
    hrEmpCodePrefix?: string;
    hrAutoPostPayrollExpense?: boolean;
    hrAutoPostCompanyExpense?: boolean;
    hrIncludeClaimsInPayroll?: boolean;
    calculateSalePriceFromMrp: boolean;
    showItemDescOnInvoice: boolean;
    paymentReminderEnabled?: boolean;
    paymentReminderDays?: number;
    paymentReminderTemplate?: string;
  };
  customItemFields: CustomFieldEntry[];
  itemSettingsByType: Record<string, DocItemSettings>;
  invoice: {
    transactionNames: Record<string, string>;
    partySectionLabels: Record<string, string>;
    whatsappEnabled: boolean;
    whatsappAutoSend: boolean;
    whatsappTemplate: string;
    footersByType: Record<string, InvoiceFooterConfig>;
    showReceiverSignature: boolean;
    showAuthorizedSignatory: boolean;
    signatureTemplate: string;
    signatureImageHeight: number;
    pageFooterText: string;
    footerTextSize: 'Small' | 'Medium' | 'Large';
    paymentTerms: { id: string; label: string; days: number }[];
    printPaymentAcknowledgement: boolean;
    hideItemTaxColumnsOnPrint: boolean;
    hideTaxDetailsWhenNoTax: boolean;
    companyNameColorOnPrint: boolean;
    eInvoiceQr: boolean;
  };
  taxes: {
    enableVat: boolean;
    additionalCessOnItem: boolean;
    reverseCharge: boolean;
    enablePlaceOfSupply: boolean;
    compositeScheme: boolean;
    enableManageTcsRates: boolean;
    enableManageTdsRates: boolean;
    tdsRates: TaxRateEntry[];
    tcsRates: TaxRateEntry[];
  };
  accounting: {
    enableAccounting: boolean;
    accountingMethod: 'Accrual' | 'Cash';
    fiscalYearStartMonth: string;
  };
  additional: {
    taxNumber: string;
    dateFormat: 'DD-MMM-YYYY' | 'YYYY-MM-DD' | 'DD/MM/YYYY';
    decimalPlaces: number;
  };
}

export type RolePermLevel = 'None' | 'Allowed' | 'Restricted';

export interface CustomRoleTransactionPerm {
  view: RolePermLevel;
  create: RolePermLevel;
  edit: RolePermLevel;
  delete: RolePermLevel;
}

export interface CustomRoleRecord {
  id: string;
  name: string;
  transactions: Record<string, CustomRoleTransactionPerm>;
  navigation: string[];
  reports: string[];
  advanced: Record<string, boolean>;
}

export interface SyncedUserRecord {
  id: string;
  name: string;
  userId: string;
  password: string;
  phone: string;
  email: string;
  otpVia?: 'sms' | 'email';
  roleId: string;
  roleName: string;
  allowedBizMode?: 'all' | 'specific';
  allowedBizIds?: string[];
  firmMode?: 'all' | 'specific';
  allowedFirmIds?: string[];
  businessMode?: 'all' | 'specific';
  allowedBusinessUnits?: BusinessUnitTag[];
  godownMode?: 'all' | 'specific';
  godown: string;
  godowns?: string[];
  licenseAttached?: 'none' | 'desktop' | 'mobile';
  active: boolean;
  createdAt: string;
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface DeviceSessionRecord extends SyncableRecord {
  id: string;
  label: string;
  browser: string;
  os: string;
  deviceType: 'desktop' | 'mobile';
  status: 'active' | 'signed_out';
  email?: string;
  location?: string;
  timezone?: string;
  lat?: number;
  lng?: number;
  signedInAt: number;
  lastActiveAt: number;
  signedOutAt?: number;
  updatedAt?: number;
  deleted?: boolean;
  deletedAt?: number;
}

export interface StaffLinkRecord {
  id: string;
  linkId: string;
  mainOwnerUid: string;
  mainOwnerEmail: string;
  mainBusinessName: string;
  bizId: string;
  staffName: string;
  staffEmail: string;
  userId: string;
  phone: string;
  roleId: string;
  roleName: string;
  firmMode: 'all' | 'specific';
  allowedFirmIdsCsv: string;
  businessMode: 'all' | 'specific';
  allowedBusinessUnitsCsv: string;
  allowedBizMode: 'all' | 'specific';
  allowedBizIdsCsv: string;
  godownMode: 'all' | 'specific';
  godownsCsv: string;
  active: boolean;
}

export interface StaffSyncEventRecord {
  id: string;
  eventId: string;
  mainOwnerUid: string;
  staffUid: string;
  staffEmail: string;
  staffUserId: string;
  staffName: string;
  bizId: string;
  kind: 'biz_delta';
  payloadJson: string;
  status: 'pending' | 'applied';
  clientCreatedAt: number;
}

export interface SyncShareSettings {
  cloudSyncEnabled: boolean;
  mode: 'Cloud' | 'Local';
  syncCode: string;
  accountEmail: string;
}

export interface GodownRecord {
  id: string;
  name: string;
  isMain?: boolean;
  godownType: string;
  firmId?: string;
  firmName?: string;
  sharedAcrossBranches?: boolean;
  phone?: string;
  email?: string;
  vatin?: string;
  address?: string;
  pincode?: string;
  createdAt?: string;
}

export interface StockTransferLine {
  itemId: string;
  itemCode?: string;
  itemName: string;
  unit: string;
  secUnit?: string;
  convRate?: number;
  availableSourceQty: number;
  primaryQty: number;
  secondaryQty: number;
}

export interface StockTransferRecord {
  id: string;
  date: string;
  fromGodown: string;
  toGodown: string;
  description?: string;
  lines: StockTransferLine[];
  totalQty: number;
  createdAt?: string;
}

export type TravelServiceCategory =
  | 'Travel Package'
  | 'Hotel'
  | 'Airline Ticket'
  | 'Bus Ticket'
  | 'Transport'
  | 'Visa Consultancy'
  | 'Combined';

export interface TravelPaxRecord {
  id: string;
  fullName: string;
  paxType: 'Adult' | 'Child' | 'Infant';
  passportOrCnic: string;
  nationality?: string;
  passportExpiry?: string;
  ticketNo?: string;
  pnr?: string;
  seatNo?: string;
  visaNo?: string;
  notes?: string;
}

export type TravelZiyaratType = 'None' | 'Makkah Ziyarat' | 'Madinah Ziyarat' | 'Both';

export type TravelSupplierCategory = 'visa' | 'bus' | 'hotel' | 'ziyarat';

export interface TravelAirlinePortal {
  id: string;
  portalName: string;
  provider?: string;
  currency: string;
  balance: number;
  commissionType?: 'none' | 'percent' | 'fixed';
  commissionValue?: number;
  notes?: string;
  createdAt: string;
}

export type TravelTicketChangeType =
  | 'Date Change'
  | 'Extra Baggage'
  | 'Route / Sector Change'
  | 'Name Correction'
  | 'Seat / Meal'
  | 'Other';

export interface TravelPortalTransaction {
  id: string;
  portalId: string;
  portalName: string;
  date: string;
  kind: 'topup' | 'ticket_issue' | 'ticket_change' | 'cancellation' | 'refund';
  currency: string;
  amount: number;
  commissionAmount?: number;
  netCostAfterCommission?: number;
  paymentMethod?: string;
  referenceNo?: string;
  airlineName?: string;
  pnrCode?: string;
  ticketNumber?: string;
  flightDate?: string;
  sector?: string;
  partyName?: string;
  salePrice?: number;
  invoiceAmountBiz?: number;
  invoiceCurrency?: string;
  serviceCharge?: number;
  customerCharge?: number;
  changeType?: TravelTicketChangeType;
  linkedTicketTxnId?: string;
  isNonRefundable?: boolean;
  originalTicketCost?: number;
  cancellationFee?: number;
  refundAmount?: number;
  ticketStatus?: 'Issued' | 'Modified' | 'Cancelled';
  balanceAfter: number;
  notes?: string;
  createdAt: string;
}

export interface TravelSupplierBill {
  id: string;
  category: TravelSupplierCategory;
  supplierName: string;
  hotelName?: string;
  invoiceNo: string;
  date: string;
  currency: string;
  qtyCount?: number;
  nightsCount?: number;
  totalCost: number;
  paidAmount: number;
  packageId?: string;
  packageName?: string;
  notes?: string;
  createdAt: string;
}

export interface TravelPackageBusLeg {
  id: string;
  busCompanyName: string;
  invoiceNo?: string;
  totalSeats?: number;
  sector: string;
  travelDate: string;
  returnDate: string;
  currency: string;
  costPrice: number;
  paidAmount?: number;
  salePrice: number;
}

export interface TravelPackageHotel {
  id: string;
  companyName?: string;
  invoiceNo?: string;
  hotelName: string;
  city: string;
  roomType: string;
  totalRooms?: number;
  checkIn: string;
  checkOut: string;
  totalNights: number;
  currency?: string;
  costPerNight: number;
  paidAmount?: number;
  salePrice: number;
}

export interface TravelPackageRecord {
  id: string;
  packageName: string;
  mode: 'by_bus' | 'by_air';
  // Bus details (when mode === 'by_bus') - supports multiple legs via + Add Bus Detail
  busLegs?: TravelPackageBusLeg[];
  busCompanyName?: string;
  busSectorFrom?: string;
  busSectorTo?: string;
  travelDateFrom?: string;
  travelDateTo?: string;
  busCostPrice?: number;
  busSalePrice?: number;
  // Airline details (when mode === 'by_air')
  airlinePortalId?: string;
  airlinePortalName?: string;
  airlineInvoiceNo?: string;
  airlineName?: string;
  pnrCode?: string;
  sector1?: string;
  sector2?: string;
  sector1From?: string;
  sector1To?: string;
  sector2From?: string;
  sector2To?: string;
  airlineCurrency?: string;
  ticketCostPrice?: number;
  airlinePaidAmount?: number;
  ticketSalePrice?: number;
  adultCount?: number;
  childCount?: number;
  infantCount?: number;
  totalPax?: number;
  // Visa details
  visaStatus: 'already_have' | 'new_apply';
  visaCompanyName?: string;
  visaInvoiceNo?: string;
  totalVisas?: number;
  visaType: string;
  applyVisaByUs: boolean;
  visaCurrency?: string;
  visaCostPrice: number;
  visaPaidAmount?: number;
  visaSalePrice: number;
  // Multiple Hotels
  hotels: TravelPackageHotel[];
  // Other Service: Ziyarat
  ziyaratType: TravelZiyaratType;
  ziyaratCompanyName?: string;
  ziyaratInvoiceNo?: string;
  ziyaratCurrency?: string;
  ziyaratCostPrice: number;
  ziyaratPaidAmount?: number;
  ziyaratSalePrice: number;
  // Aggregates (Cost is internal only; never shown on customer invoices)
  displayCurrency?: string;
  totalCostPrice: number;
  totalPaidToSuppliers?: number;
  totalSalePrice: number;
  notes?: string;
  firmId?: string;
  firmName?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface TravelBookingDetails {
  serviceCategory: TravelServiceCategory;
  packageId?: string;
  packageMode?: 'by_bus' | 'by_air';
  packageName?: string;
  origin?: string;
  destination?: string;
  departureDate?: string;
  returnDate?: string;
  nights?: number;
  supplierName?: string;
  // Visa
  visaStatus?: 'already_have' | 'new_apply';
  visaCompanyName?: string;
  visaInvoiceNo?: string;
  totalVisas?: number;
  visaType?: string;
  applyVisaByUs?: boolean;
  // Single primary hotel (legacy / quick view) + multiple hotels array
  hotelName?: string;
  hotelCity?: string;
  roomType?: string;
  mealPlan?: string;
  checkInDate?: string;
  checkOutDate?: string;
  roomsCount?: number;
  hotelVoucherNo?: string;
  hotels?: {
    id: string;
    companyName?: string;
    hotelName: string;
    city: string;
    roomType: string;
    totalRooms?: number;
    checkIn: string;
    checkOut: string;
    totalNights: number;
  }[];
  // Ziyarat
  ziyaratType?: TravelZiyaratType;
  ziyaratCompanyName?: string;
  // Airline
  airlinePortalId?: string;
  airlinePortalName?: string;
  airlineName?: string;
  flightNo?: string;
  flightSector?: string;
  sector2?: string;
  flightDate?: string;
  flightTime?: string;
  pnrCode?: string;
  ticketNumber?: string;
  cabinClass?: 'Economy' | 'Premium Economy' | 'Business' | 'First';
  baggage?: string;
  adultCount?: number;
  childCount?: number;
  infantCount?: number;
  totalPax?: number;
  // Bus / Transport
  busOperator?: string;
  busRoute?: string;
  busSeatNo?: string;
  busDate?: string;
  busLegs?: {
    id: string;
    busCompanyName: string;
    sector: string;
    travelDate: string;
    returnDate: string;
    totalSeats?: number;
  }[];
  transportType?: string;
  pickupPoint?: string;
  dropoffPoint?: string;
  vehicleDetails?: string;
  driverContact?: string;
  paxList: TravelPaxRecord[];
  notes?: string;
}

export interface TravelRecordEntry {
  id: string;
  bookingNo: string;
  date: string;
  partyId?: string;
  partyName: string;
  phone?: string;
  linkedInvoiceId?: string;
  linkedInvNo?: string;
  firmId?: string;
  firmName?: string;
  totalAmount: number;
  costAmount?: number;
  supplierPaidAmount?: number;
  paidAmount?: number;
  status: 'Confirmed' | 'Ticketed' | 'Completed' | 'Cancelled';
  booking: TravelBookingDetails;
  createdAt?: string;
}

export type TravelVisaStatus =
  | 'Documents Pending'
  | 'Submitted to Embassy'
  | 'Under Process'
  | 'Approved / Stamped'
  | 'Delivered'
  | 'Rejected';

export interface TravelVisaDocsChecklist {
  passportCopy: boolean;
  photos: boolean;
  cnicOrResidenceId: boolean;
  bankStatement: boolean;
  policeClearance: boolean;
  medicalReport: boolean;
  ticketReservation: boolean;
  hotelBooking: boolean;
  invitationOrOfferLetter: boolean;
}

export interface TravelVisaApplication {
  id: string;
  applicationNo: string;
  date: string;
  firmId?: string;
  firmName?: string;
  partyId?: string;
  partyName: string;
  phone?: string;
  paxName: string;
  paxType: 'Adult' | 'Child' | 'Infant';
  paxNationality: string;
  passportNo: string;
  passportIssueDate?: string;
  passportExpiry?: string;
  cnicOrId?: string;
  extraPax?: TravelPaxRecord[];
  destinationCountry: string;
  visaCategory: string;
  visaDuration: string;
  entryType: 'Single Entry' | 'Multiple Entry';
  visaNumber?: string;
  embassyOrSupplierName?: string;
  supplierInvoiceNo?: string;
  submissionDate?: string;
  biometricDate?: string;
  approvalDate?: string;
  visaExpiryDate?: string;
  applicationStatus: TravelVisaStatus;
  docsChecklist: TravelVisaDocsChecklist;
  currency: string;
  visaQty: number;
  embassyFeeCost: number;
  vendorServiceCost: number;
  totalCost: number;
  supplierPaidAmount: number;
  salePrice: number;
  paidAmount: number;
  paymentMethod?: string;
  linkedInvoiceId?: string;
  linkedInvNo?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export type RestaurantOrderType = 'Dine-In' | 'Takeaway' | 'Delivery';
export type RestaurantTableStatus = 'available' | 'occupied' | 'reserved' | 'billing';

export interface RestaurantConfig {
  floorZones: string[];
  kitchenStations: string[];
  cooks?: string[];
  serviceChargePct: number;
  packagingCharge: number;
  defaultDeliveryFee: number;
  taxPct: number;
  kotPrefix: string;
  billPrefix: string;
  kotAutoPrint: boolean;
  allowSplitBill: boolean;
  showKitchenNotes: boolean;
  soundAlerts?: boolean;
  defaultOrderType: RestaurantOrderType;
  defaultPurchaseGodown?: string;
  defaultPurchaseStation?: string;
  defaultPurchasePayMode?: 'cash' | 'credit';
  autoTagPurchasedItemsToKitchen?: boolean;
  filterPurchaseItemsToKitchen?: boolean;
}

export interface RestaurantTable {
  id: string;
  name: string;
  zone: string;
  capacity: number;
  shape: 'square' | 'round' | 'booth';
  status: RestaurantTableStatus;
  activeOrderId?: string;
  guestCount?: number;
  reservationName?: string;
  reservationPhone?: string;
  reservationTime?: string;
}

export interface RestaurantMenuVariant {
  id: string;
  name: string;
  price: number;
}

export interface RestaurantRecipeIngredient {
  itemId: string;
  name: string;
  unit: string;
  qtyPerDish: number;
}

export interface RestaurantMenuItem {
  id: string;
  name: string;
  code?: string;
  category: string;
  kitchenStation: string;
  price: number;
  costPrice: number;
  taxRate?: number;
  prepMinutes?: number;
  available: boolean;
  variants?: RestaurantMenuVariant[];
  linkedItemId?: string;
  ingredients?: RestaurantRecipeIngredient[];
}

export interface RestaurantOrderItem {
  id: string;
  menuItemId: string;
  linkedItemId?: string;
  name: string;
  variantName?: string;
  kitchenStation: string;
  qty: number;
  price: number;
  costPrice: number;
  note?: string;
  kotSentQty: number;
  status: 'pending' | 'preparing' | 'ready' | 'served';
}

export interface RestaurantKotTicket {
  id: string;
  kotNo: string;
  kotBatchNo?: string;
  orderId: string;
  orderNo: string;
  tableName: string;
  orderType: RestaurantOrderType;
  waiterName?: string;
  kitchenStation: string;
  priority?: 'Normal' | 'Rush';
  cookName?: string;
  createdAt: string;
  createdTimestamp?: number;
  startedAt?: string;
  readyAt?: string;
  servedAt?: string;
  counterAcknowledged?: boolean;
  counterAckAt?: string;
  status: 'pending' | 'preparing' | 'ready' | 'served';
  items: {
    orderItemId?: string;
    name: string;
    variantName?: string;
    station?: string;
    qty: number;
    prepMinutes?: number;
    note?: string;
    isAddon?: boolean;
    done?: boolean;
  }[];
}

export interface RestaurantOrder {
  id: string;
  orderNo: string;
  date: string;
  createdAt: string;
  orderType: RestaurantOrderType;
  tableId?: string;
  tableName?: string;
  guestCount?: number;
  waiterName?: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  deliveryAddress?: string;
  deliveryRider?: string;
  status: 'open' | 'kot_sent' | 'preparing' | 'ready' | 'billed' | 'cancelled';
  items: RestaurantOrderItem[];
  subtotal: number;
  discountPct: number;
  discountAmt: number;
  serviceChargeAmt: number;
  packagingAmt: number;
  deliveryFeeAmt: number;
  taxAmt: number;
  grandTotal: number;
  paidAmount: number;
  payMode: 'cash' | 'credit';
  paymentSplits?: PaymentSplit[];
  linkedInvoiceId?: string;
  linkedInvNo?: string;
  notes?: string;
}

export interface KdsActionPayload {
  seq?: number;
  id: string;
  type: 'kot_status' | 'kot_item_done' | 'kitchen_message';
  kotId?: string;
  status?: 'pending' | 'preparing' | 'ready' | 'served';
  cookName?: string;
  itemIndex?: number;
  done?: boolean;
  station?: string;
  tableName?: string;
  kotNo?: string;
  message?: string;
  createdAt: string;
  timestamp: number;
}

export interface KitchenCallAlert {
  id: string;
  kotId?: string;
  kotNo?: string;
  tableName?: string;
  station?: string;
  cookName?: string;
  message: string;
  createdAt: string;
  timestamp: number;
}

export type PrintingCategory =
  | 'Graphic Design'
  | 'Offset Printing'
  | 'Digital & Laser'
  | 'Large Format & Flex'
  | 'Packaging & Boxes'
  | 'Signage & Branding'
  | 'Merchandise & Sublimation'
  | 'Binding & Finishing';

export type PrintingPricingUnit = 'per_piece' | 'per_sqft' | 'per_pack' | 'flat_fee';

export type PrintingJobStage =
  | 'design_pending'
  | 'proof_sent'
  | 'proof_approved'
  | 'printing'
  | 'finishing'
  | 'ready'
  | 'delivered'
  | 'cancelled';

export interface PrintingConfig {
  jobPrefix: string;
  defaultDesignFee: number;
  defaultTurnaroundDays: number;
  taxPct: number;
  designers: string[];
  pressOperators: string[];
  machines: string[];
  paperStocks: string[];
  finishingOptions: string[];
}

export interface PrintingServiceItem {
  id: string;
  name: string;
  code?: string;
  category: PrintingCategory;
  pricingUnit: PrintingPricingUnit;
  defaultSize?: string;
  defaultPaper?: string;
  unitPrice: number;
  costPrice: number;
  defaultDesignFee?: number;
  estDays?: number;
  active: boolean;
  description?: string;
}

export interface PrintingJobOrder {
  id: string;
  jobNo: string;
  date: string;
  dueDate: string;
  createdAt: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  serviceId?: string;
  serviceName: string;
  category: PrintingCategory;
  pricingUnit: PrintingPricingUnit;
  priority: 'Normal' | 'Urgent';
  stage: PrintingJobStage;
  proofStatus: 'Not Started' | 'Proof Sent' | 'Revision Needed' | 'Approved';
  designerName?: string;
  operatorName?: string;
  machineName?: string;
  sizeSpec: string;
  dimensionUnit?: 'ft' | 'in' | 'm' | 'cm';
  widthFt?: number;
  heightFt?: number;
  totalSqFt?: number;
  qty: number;
  paperMedia: string;
  paperGsm?: string;
  printSides: 'Single Side (4+0)' | 'Both Sides (4+4)' | 'Black & White' | 'Design / Softcopy Only';
  finishingList: string[];
  artworkNotes?: string;
  unitRate: number;
  designFee: number;
  finishingFee: number;
  discountAmt: number;
  taxPct: number;
  taxAmt: number;
  grandTotal: number;
  materialCost: number;
  advancePaid: number;
  linkedInvoiceId?: string;
  linkedInvNo?: string;
}

export type PizzaSizeCode = 'Small' | 'Medium' | 'Large' | 'Jumbo' | 'Single';
export type PizzaOrderType = 'Dine-In' | 'Takeaway' | 'Delivery' | 'Pickup';
export type PizzaOvenStage =
  | 'prep'
  | 'oven'
  | 'boxed'
  | 'ready'
  | 'out_for_delivery'
  | 'completed'
  | 'cancelled';

export interface PizzaConfig {
  orderPrefix: string;
  defaultOvenMinutes: number;
  defaultDeliveryFee: number;
  taxPct: number;
  crustTypes: { name: string; extraPrice: number }[];
  toppingOptions: { name: string; extraPrice: number }[];
  deliveryZones: string[];
  defaultPurchaseGodown?: string;
  defaultPurchasePayMode?: 'cash' | 'credit';
  autoTagPurchasedItemsToKitchen?: boolean;
  filterPurchaseItemsToPizza?: boolean;
}

export interface PizzaMenuItem {
  id: string;
  name: string;
  code?: string;
  category:
    | 'Classic Pizzas'
    | 'Signature & Stuffed Pizzas'
    | 'Pizza Combo Deals'
    | 'Pasta & Calzones'
    | 'Burgers & Wraps'
    | 'Wings, Fries & Sides'
    | 'Drinks, Shakes & Dips';
  isCustomizablePizza: boolean;
  sizePrices: {
    Small?: number;
    Medium?: number;
    Large?: number;
    Jumbo?: number;
    Single?: number;
  };
  costPrice: number;
  ovenMinutes: number;
  active: boolean;
  description?: string;
}

export interface PizzaOrderItem {
  id: string;
  menuItemId: string;
  name: string;
  category: string;
  size: PizzaSizeCode;
  crust?: string;
  halfAndHalfFlavor?: string;
  toppings: string[];
  qty: number;
  unitPrice: number;
  costPrice: number;
  note?: string;
}

export interface PizzaRider {
  id: string;
  name: string;
  phone: string;
  bikeNo?: string;
  active: boolean;
}

export interface PizzaOrder {
  id: string;
  orderNo: string;
  date: string;
  createdAt: string;
  createdTimestamp: number;
  ovenStartedAt?: string;
  readyAt?: string;
  orderType: PizzaOrderType;
  tableOrCounter?: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  deliveryZone?: string;
  deliveryAddress?: string;
  riderId?: string;
  riderName?: string;
  stage: PizzaOvenStage;
  items: PizzaOrderItem[];
  subtotal: number;
  discountAmt: number;
  deliveryFee: number;
  taxPct: number;
  taxAmt: number;
  grandTotal: number;
  paidAmount: number;
  payMode: 'cash' | 'bank' | 'credit' | 'cod';
  linkedInvoiceId?: string;
  linkedInvNo?: string;
  notes?: string;
}

export type PharmacyCategory =
  | 'Tablets & Capsules'
  | 'Syrups & Suspensions'
  | 'Antibiotics (Rx)'
  | 'Injections & IV'
  | 'Vitamins & Supplements'
  | 'Ointments & Drops'
  | 'Baby Care & Nutrition'
  | 'Surgical & First Aid'
  | 'Personal Care';

export type PharmacySchedule = 'OTC' | 'Rx Prescription' | 'Controlled / Narcotic';

export interface PharmacyConfig {
  billPrefix: string;
  drugLicenseNo: string;
  pharmacistName: string;
  expiryAlertDays: number;
  taxPct: number;
  allowLooseUnitSale: boolean;
  blockExpiredSale: boolean;
  requireDoctorForRx: boolean;
}

export interface PharmacyMedicineItem {
  id: string;
  brandName: string;
  genericFormula: string;
  manufacturer: string;
  barcode?: string;
  category: PharmacyCategory;
  schedule: PharmacySchedule;
  rackLocation: string;
  packUnitLabel: string;
  looseUnitLabel: string;
  unitsPerPack: number;
  minStockUnits: number;
  active: boolean;
}

export interface PharmacyBatchRecord {
  id: string;
  medicineId: string;
  batchNo: string;
  expiryDate: string; // YYYY-MM or YYYY-MM-DD
  supplierName?: string;
  purchasePricePerPack: number;
  salePricePerPack: number;
  stockUnits: number; // total loose units (e.g. tablets/bottles)
  createdAt: string;
}

export interface PharmacySaleLine {
  medicineId: string;
  batchId: string;
  batchNo: string;
  expiryDate: string;
  brandName: string;
  genericFormula: string;
  schedule: PharmacySchedule;
  soldAs: 'pack' | 'loose';
  qtyEntered: number;
  unitsDeducted: number;
  unitPrice: number;
  costPerUnit: number;
  lineTotal: number;
  dosageNote?: string;
}

export interface PharmacySaleRecord {
  id: string;
  billNo: string;
  date: string;
  createdAt: string;
  customerId?: string;
  patientName: string;
  patientPhone?: string;
  doctorName?: string;
  rxNumber?: string;
  lines: PharmacySaleLine[];
  subtotal: number;
  discountAmt: number;
  taxAmt: number;
  grandTotal: number;
  paidAmount: number;
  payMode: 'cash' | 'bank' | 'credit';
  linkedInvoiceId?: string;
  linkedInvNo?: string;
}

export interface AppDatabase {
  auth: AuthConfig;
  activeBizId: string;
  businesses: BusinessProfile[];
}
