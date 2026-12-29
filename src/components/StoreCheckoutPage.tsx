import React from 'react';
import {
  ArrowLeft,
  Banknote,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  ImagePlus,
  Landmark,
  MapPin,
  MessageCircle,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Store,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { PublicStoreItemSnapshot } from '../services/publicStoreService';
import type { DiscountCouponRecord, OnlineStoreOrder } from '../types';
import { formatWeightKg } from '../utils/deliveryWeight';
import { buildWhatsAppChatUrl } from '../utils/whatsapp';
import { formatCurrency } from '../data/store';

export interface CheckoutCartEntry {
  item: PublicStoreItemSnapshot;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface CheckoutBankOption {
  bankId: string;
  name: string;
  accountOwner?: string;
  accountNumber?: string;
  iban?: string;
  qrUrl?: string;
  notes?: string;
}

interface StoreCheckoutPageProps {
  storeName: string;
  currency: string;
  waNumber: string;
  isUr: boolean;
  cartEntries: CheckoutCartEntry[];
  cartCount: number;
  cartSubtotal: number;
  autoWeightKg: number;
  itemsWithoutWeight: number;
  effectiveWeightKg: number;
  weightEdited: boolean;
  suggestedWeightFee: number;
  deliveryFee: number;
  deliveryChargeEdited: boolean;
  appliedCoupon: DiscountCouponRecord | null;
  couponDiscountAmount: number;
  couponCodeInput: string;
  couponError: string;
  couponApplying: boolean;
  grandTotal: number;
  deliveryType: 'delivery' | 'pickup';
  custName: string;
  custPhone: string;
  custEmail: string;
  custCity: string;
  custAddress: string;
  paymentMethod: 'cod' | 'bank_transfer';
  onlineBanks: CheckoutBankOption[];
  selectedBankId: string;
  paymentRef: string;
  paymentSlip: string;
  paymentSlipName?: string;
  paymentSlipType?: string;
  copiedBankKey: string;
  autoFollowOnOrder: boolean;
  placingOrder: boolean;
  orderError: string;
  placedOrder: OnlineStoreOrder | null;
  paymentSlipInputRef: React.RefObject<HTMLInputElement | null>;
  onBackToShop: () => void;
  onTrackOrder: () => void;
  onResetPlacedOrder: () => void;
  onUpdateCartQty: (itemId: string, delta: number) => void;
  onChangeDeliveryType: (val: 'delivery' | 'pickup') => void;
  onChangeCustName: (val: string) => void;
  onChangeCustPhone: (val: string) => void;
  onChangeCustEmail: (val: string) => void;
  onChangeCustCity: (val: string) => void;
  onChangeCustAddress: (val: string) => void;
  onChangePaymentMethod: (val: 'cod' | 'bank_transfer') => void;
  onChangeSelectedBankId: (val: string) => void;
  onCopyBankAccount: (bk: CheckoutBankOption) => void;
  onChangePaymentRef: (val: string) => void;
  onPaymentSlipFile: (file?: File) => void;
  onClearPaymentSlip: () => void;
  onChangeAutoFollow: (val: boolean) => void;
  onChangeCouponInput: (val: string) => void;
  onApplyCoupon: () => void;
  onRemoveCoupon: () => void;
  onChangeWeightKg: (val: number | null) => void;
  onChangeDeliveryFeeOverride: (val: number | null) => void;
  onSubmitOrder: (e: React.FormEvent) => void;
}

export const StoreCheckoutPage: React.FC<StoreCheckoutPageProps> = ({
  storeName,
  currency,
  waNumber,
  isUr,
  cartEntries,
  cartCount,
  cartSubtotal,
  autoWeightKg,
  deliveryFee,
  appliedCoupon,
  couponDiscountAmount,
  couponCodeInput,
  couponError,
  couponApplying,
  grandTotal,
  deliveryType,
  custName,
  custPhone,
  custEmail,
  custCity,
  custAddress,
  paymentMethod,
  onlineBanks,
  selectedBankId,
  paymentRef,
  paymentSlip,
  paymentSlipName = '',
  paymentSlipType = '',
  copiedBankKey,
  autoFollowOnOrder,
  placingOrder,
  orderError,
  placedOrder,
  paymentSlipInputRef,
  onBackToShop,
  onTrackOrder,
  onResetPlacedOrder,
  onUpdateCartQty,
  onChangeDeliveryType,
  onChangeCustName,
  onChangeCustPhone,
  onChangeCustEmail,
  onChangeCustCity,
  onChangeCustAddress,
  onChangePaymentMethod,
  onChangeSelectedBankId,
  onCopyBankAccount,
  onChangePaymentRef,
  onPaymentSlipFile,
  onClearPaymentSlip,
  onChangeAutoFollow,
  onChangeCouponInput,
  onApplyCoupon,
  onRemoveCoupon,
  onSubmitOrder,
}) => {

  // Order confirmation state
  if (placedOrder) {
    return (
      <section className="max-w-2xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <div className="idai-page-enter rounded-3xl border border-[#6B8E3D]/30 bg-white shadow-lg p-7 sm:p-10 text-center space-y-5">
          <div className="w-16 h-16 rounded-full bg-[#6B8E3D]/12 text-[#5c7b33] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B8E3D]">
              {isUr ? 'آرڈر موصول ہو گیا' : 'Order Confirmed'}
            </div>
            <h1 className="font-['Playfair_Display',Georgia,serif] text-3xl sm:text-4xl font-bold text-[#191d14]">
              {isUr ? 'آپ کے آرڈر کا شکریہ!' : 'Thank you for your order!'}
            </h1>
            <p className="text-sm text-[#54584e] max-w-md mx-auto">
              {isUr
                ? `آپ کا آرڈر براہ راست ${storeName} کے ایڈمن پینل میں محفوظ ہو گیا ہے۔`
                : `Your order has been sent directly to ${storeName}. We will confirm delivery shortly.`}
            </p>
          </div>

          <div className="rounded-2xl bg-[#f7f8f3] border border-[#e3e7d8] p-4 sm:p-5 text-left space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-[#606459]">Order Number</span>
              <span className="font-mono font-extrabold text-[#3f5522]">{placedOrder.orderNo}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#606459]">Customer</span>
              <span className="font-semibold text-[#191d14]">{placedOrder.customerName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#606459]">Delivery Method</span>
              <span className="font-semibold text-[#191d14]">
                {placedOrder.deliveryType === 'pickup' ? 'Store Pickup' : 'Home Delivery'}
              </span>
            </div>
            {Number(placedOrder.totalWeightKg) > 0 && (
              <div className="flex justify-between">
                <span className="text-[#606459]">Parcel Weight</span>
                <span className="font-semibold text-[#191d14]">
                  {formatWeightKg(placedOrder.totalWeightKg)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[#606459]">Subtotal</span>
              <span className="font-semibold text-[#191d14] tabular-nums">
                {formatCurrency(currency, placedOrder.subtotal)}
              </span>
            </div>
            {placedOrder.couponCode && (
              <div className="flex justify-between text-[#5c7b33]">
                <span>Promo ({placedOrder.couponCode})</span>
                <span className="font-semibold">
                  - {formatCurrency(currency, placedOrder.discount)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[#606459]">Delivery Charges</span>
              <span className="font-semibold text-[#191d14] tabular-nums">
                {Number(placedOrder.otherCharges) > 0
                  ? formatCurrency(currency, placedOrder.otherCharges)
                  : isUr
                  ? 'فری'
                  : 'Free'}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#dde2cf] text-base font-extrabold text-[#191d14]">
              <span>Total Payable</span>
              <span className="tabular-nums">{formatCurrency(currency, placedOrder.total)}</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <a
              href={buildWhatsAppChatUrl(
                waNumber,
                `Assalam o Alaikum ${storeName}! I placed order ${placedOrder.orderNo} for ${formatCurrency(currency, placedOrder.total)}. Name: ${placedOrder.customerName}, Phone: ${placedOrder.phone}`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 py-3 px-5 rounded-full bg-[#25D366] hover:bg-[#1fa855] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
            >
              <MessageCircle className="w-4 h-4" />
              Confirm on WhatsApp
            </a>
            <button
              type="button"
              onClick={onTrackOrder}
              className="flex-1 py-3 px-5 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] text-white text-sm font-bold transition-all active:scale-[0.98] cursor-pointer"
            >
              {isUr ? 'آرڈر ٹریک کریں' : 'Track Order'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              onResetPlacedOrder();
              onBackToShop();
            }}
            className="text-sm font-semibold text-[#5c7b33] hover:underline cursor-pointer"
          >
            {isUr ? 'شاپنگ جاری رکھیں' : 'Continue Shopping'}
          </button>
        </div>
      </section>
    );
  }

  // Empty cart fallback
  if (cartEntries.length === 0) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-16 text-center space-y-4">
        <div className="w-16 h-16 rounded-full bg-[#f4f2ec] text-[#8c8a80] flex items-center justify-center mx-auto">
          <ShoppingBag className="w-8 h-8" />
        </div>
        <h1 className="font-['Playfair_Display',Georgia,serif] text-3xl font-bold text-[#191d14]">
          {isUr ? 'آپ کا کارٹ خالی ہے' : 'Your cart is empty'}
        </h1>
        <p className="text-sm text-[#606459]">
          {isUr
            ? 'چیک آؤٹ سے پہلے شاپ سے اپنی پسند کی پروڈکٹس کارٹ میں شامل کریں۔'
            : 'Add your favorite products to your cart before proceeding to checkout.'}
        </p>
        <button
          type="button"
          onClick={onBackToShop}
          className="mt-2 inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] text-white text-sm font-bold shadow-sm transition-all active:scale-[0.98] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {isUr ? 'شاپ پر واپس جائیں' : 'Browse Products'}
        </button>
      </section>
    );
  }

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-10">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-7">
        <div>
          <button
            type="button"
            onClick={onBackToShop}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5c7b33] hover:text-[#3f5522] mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {isUr ? 'شاپ پر واپس جائیں' : 'Back to Shop'}
          </button>
          <h1 className="font-['Playfair_Display',Georgia,serif] text-3xl sm:text-4xl font-bold text-[#191d14]">
            {isUr ? 'چیک آؤٹ' : 'Checkout'}
          </h1>
          <p className="text-sm text-[#606459] mt-1">
            {isUr
              ? 'اپنی تفصیلات درج کریں اور اپنا آرڈر مکمل کریں۔'
              : `Complete your details below to place your order with ${storeName}.`}
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#f4f7ee] border border-[#dce4cb] text-xs font-bold text-[#3f5522] self-start sm:self-auto">
          <ShieldCheck className="w-4 h-4 text-[#6B8E3D]" />
          <span>{cartCount} {cartCount === 1 ? 'item' : 'items'} · {formatCurrency(currency, grandTotal)}</span>
        </div>
      </div>

      <form
        onSubmit={onSubmitOrder}
        className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 items-start"
      >
        {/* LEFT COLUMN: Customer Details, Delivery, Coupon, Payment */}
        <div className="lg:col-span-7 space-y-5">
          {/* Step 1: Delivery or Pickup */}
          <div className="bg-white rounded-2xl border border-[#e7e4da] p-5 sm:p-6 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-[#191d14] flex items-center gap-2">
              <Truck className="w-4.5 h-4.5 text-[#6B8E3D]" />
              <span>{isUr ? 'ڈیلیوری کا طریقہ' : 'Delivery Method'}</span>
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onChangeDeliveryType('delivery')}
                className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                  deliveryType === 'delivery'
                    ? 'border-[#6B8E3D] bg-[#f4f7ee] text-[#2f4219]'
                    : 'border-[#e7e4da] bg-white text-[#54584e] hover:border-[#c9d2b5]'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-sm">
                  <Truck className="w-4 h-4 text-[#6B8E3D]" />
                  {isUr ? 'ہوم ڈیلیوری' : 'Home Delivery'}
                </div>
                <div className="text-[11px] opacity-80 mt-0.5">
                  {isUr ? 'پورے پاکستان میں ترسیل' : 'Delivered to your doorstep'}
                </div>
              </button>
              <button
                type="button"
                onClick={() => onChangeDeliveryType('pickup')}
                className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                  deliveryType === 'pickup'
                    ? 'border-[#6B8E3D] bg-[#f4f7ee] text-[#2f4219]'
                    : 'border-[#e7e4da] bg-white text-[#54584e] hover:border-[#c9d2b5]'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-sm">
                  <Store className="w-4 h-4 text-[#6B8E3D]" />
                  {isUr ? 'اسٹور پک اپ' : 'Store Pickup'}
                </div>
                <div className="text-[11px] opacity-80 mt-0.5">
                  {isUr ? 'بغیر ڈیلیوری چارج کے' : 'Zero delivery charges'}
                </div>
              </button>
            </div>
          </div>

          {/* Step 2: Customer Details & Address */}
          <div className="bg-white rounded-2xl border border-[#e7e4da] p-5 sm:p-6 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-[#191d14] flex items-center gap-2">
              <MapPin className="w-4.5 h-4.5 text-[#6B8E3D]" />
              <span>{isUr ? 'کسٹمر کی معلومات اور پتہ' : 'Customer Details & Address'}</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="chk-name"
                  className="block text-xs font-semibold text-[#3f4438] mb-1.5"
                >
                  Full Name *
                </label>
                <input
                  id="chk-name"
                  type="text"
                  required
                  value={custName}
                  onChange={(e) => onChangeCustName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#dad6c8] bg-[#fdfdfb] text-sm text-[#191d14] placeholder:text-[#98968b] focus:outline-none focus:ring-2 focus:ring-[#6B8E3D]/30 focus:border-[#6B8E3D]"
                />
              </div>
              <div>
                <label
                  htmlFor="chk-phone"
                  className="block text-xs font-semibold text-[#3f4438] mb-1.5"
                >
                  Mobile / WhatsApp Number *
                </label>
                <input
                  id="chk-phone"
                  type="tel"
                  required
                  value={custPhone}
                  onChange={(e) => onChangeCustPhone(e.target.value)}
                  placeholder="03XX XXXXXXX"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#dad6c8] bg-[#fdfdfb] text-sm text-[#191d14] placeholder:text-[#98968b] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#6B8E3D]/30 focus:border-[#6B8E3D]"
                />
              </div>
              <div>
                <label
                  htmlFor="chk-email"
                  className="block text-xs font-semibold text-[#3f4438] mb-1.5"
                >
                  Email Address (optional)
                </label>
                <input
                  id="chk-email"
                  type="email"
                  value={custEmail}
                  onChange={(e) => onChangeCustEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#dad6c8] bg-[#fdfdfb] text-sm text-[#191d14] placeholder:text-[#98968b] focus:outline-none focus:ring-2 focus:ring-[#6B8E3D]/30 focus:border-[#6B8E3D]"
                />
              </div>
              {deliveryType === 'delivery' && (
                <div>
                  <label
                    htmlFor="chk-city"
                    className="block text-xs font-semibold text-[#3f4438] mb-1.5"
                  >
                    City
                  </label>
                  <input
                    id="chk-city"
                    type="text"
                    value={custCity}
                    onChange={(e) => onChangeCustCity(e.target.value)}
                    placeholder="e.g. Daska, Sialkot, Lahore"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#dad6c8] bg-[#fdfdfb] text-sm text-[#191d14] placeholder:text-[#98968b] focus:outline-none focus:ring-2 focus:ring-[#6B8E3D]/30 focus:border-[#6B8E3D]"
                  />
                </div>
              )}
            </div>
            {deliveryType === 'delivery' && (
              <div>
                <label
                  htmlFor="chk-address"
                  className="block text-xs font-semibold text-[#3f4438] mb-1.5"
                >
                  Complete Delivery Address *
                </label>
                <textarea
                  id="chk-address"
                  rows={2}
                  required
                  value={custAddress}
                  onChange={(e) => onChangeCustAddress(e.target.value)}
                  placeholder="House/Shop no., Street, Sector/Area, Nearest landmark"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#dad6c8] bg-[#fdfdfb] text-sm text-[#191d14] placeholder:text-[#98968b] focus:outline-none focus:ring-2 focus:ring-[#6B8E3D]/30 focus:border-[#6B8E3D]"
                />
              </div>
            )}
          </div>

          {/* Step 3: Payment Method (Delivery weight & charges are auto-calculated from CMS product weights) */}

          {/* Step 4: Payment Method */}
          <div className="bg-white rounded-2xl border border-[#e7e4da] p-5 sm:p-6 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-[#191d14] flex items-center gap-2">
              <Banknote className="w-4.5 h-4.5 text-[#6B8E3D]" />
              <span>{isUr ? 'ادائیگی کا طریقہ' : 'Payment Method'}</span>
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onChangePaymentMethod('cod')}
                className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                  paymentMethod === 'cod'
                    ? 'border-[#6B8E3D] bg-[#f4f7ee] text-[#2f4219]'
                    : 'border-[#e7e4da] bg-white text-[#54584e] hover:border-[#c9d2b5]'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-sm">
                  <Banknote className="w-4 h-4 text-[#6B8E3D]" />
                  Cash on Delivery
                </div>
                <div className="text-[11px] opacity-80 mt-0.5">Pay when you receive</div>
              </button>
              <button
                type="button"
                onClick={() => onChangePaymentMethod('bank_transfer')}
                className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                  paymentMethod === 'bank_transfer'
                    ? 'border-[#6B8E3D] bg-[#f4f7ee] text-[#2f4219]'
                    : 'border-[#e7e4da] bg-white text-[#54584e] hover:border-[#c9d2b5]'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-sm">
                  <Landmark className="w-4 h-4 text-[#6B8E3D]" />
                  Bank Transfer
                </div>
                <div className="text-[11px] opacity-80 mt-0.5">Direct online transfer</div>
              </button>
            </div>

            {paymentMethod === 'bank_transfer' && (
              <div className="rounded-xl border border-[#dfd8c8] bg-[#faf9f6] p-4 space-y-3.5">
                {onlineBanks.length === 0 ? (
                  <div className="text-xs text-[#606459]">
                    {isUr
                      ? 'ابھی بینک اکاؤنٹ درج نہیں ہے۔ براہ کرم کیش آن ڈیلیوری منتخب کریں یا واٹس ایپ پر رابطہ کریں۔'
                      : 'Bank account details are being updated. Please choose Cash on Delivery or message us on WhatsApp.'}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {onlineBanks.map((bk) => (
                      <label
                        key={bk.bankId}
                        className={`block p-3.5 rounded-xl border-2 cursor-pointer transition-colors ${
                          selectedBankId === bk.bankId || onlineBanks.length === 1
                            ? 'border-[#6B8E3D] bg-white shadow-2xs'
                            : 'border-[#e6e2d6] bg-white/70 hover:bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <input
                              type="radio"
                              checked={selectedBankId === bk.bankId || onlineBanks.length === 1}
                              onChange={() => onChangeSelectedBankId(bk.bankId)}
                              className="mt-1 accent-[#6B8E3D]"
                            />
                            <div className="min-w-0 space-y-0.5">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-[#6B8E3D]">
                                Bank Name
                              </div>
                              <div className="text-sm font-extrabold text-[#191d14]">{bk.name}</div>
                              {bk.accountOwner && (
                                <div className="text-xs text-[#4f5448]">
                                  <span className="font-semibold">Account Title:</span> {bk.accountOwner}
                                </div>
                              )}
                              {bk.accountNumber && (
                                <div className="pt-1">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#606459] block">
                                    Account Number
                                  </span>
                                  <span className="font-mono text-sm font-extrabold text-[#1f2419] select-all">
                                    {bk.accountNumber}
                                  </span>
                                </div>
                              )}
                              {bk.iban && (
                                <div className="font-mono text-[11px] text-[#606459] pt-0.5">
                                  IBAN: {bk.iban}
                                </div>
                              )}
                              {bk.notes && (
                                <div className="text-[11px] text-[#555a4e] pt-1.5 leading-relaxed border-t border-[#efece3] mt-1.5">
                                  {bk.notes}
                                </div>
                              )}
                            </div>
                          </div>
                          {(bk.accountNumber || bk.iban) && (
                            <button
                              type="button"
                              onClick={() => onCopyBankAccount(bk)}
                              className="px-2.5 py-1.5 text-[#5c7b33] bg-[#f4f7ee] hover:bg-[#e7efdb] rounded-lg text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                              title="Copy account number"
                            >
                              {copiedBankKey === bk.bankId ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </label>
                    ))}
                  </div>
                )}

                {/* Screenshot / File Attachment Upload (Always visible for Bank Transfer) */}
                <div className="space-y-2 pt-1">
                  <label className="block text-xs font-bold text-[#2c3125]">
                    {isUr
                      ? 'پیمنٹ اسکرین شاٹ / رسید اٹیچ کریں'
                      : 'Attach Payment Screenshot / Receipt'}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => paymentSlipInputRef.current?.click()}
                      className="px-4 py-2.5 rounded-xl border-2 border-dashed border-[#6B8E3D]/60 bg-white hover:bg-[#f4f7ee] text-[#496426] text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <ImagePlus className="w-4 h-4" />
                      <span>
                        {paymentSlip
                          ? isUr
                            ? 'اسکرین شاٹ تبدیل کریں'
                            : 'Change Screenshot / File'
                          : isUr
                            ? 'اسکرین شاٹ یا فائل اپلوڈ کریں'
                            : 'Attach Screenshot / File'}
                      </span>
                    </button>
                    {paymentSlip && (
                      <button
                        type="button"
                        onClick={onClearPaymentSlip}
                        className="text-xs font-semibold text-rose-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    )}
                    <input
                      ref={paymentSlipInputRef}
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={(e) => {
                        onPaymentSlipFile(e.target.files?.[0]);
                        e.currentTarget.value = '';
                      }}
                    />
                  </div>
                  {paymentSlip && (
                    <div className="p-2.5 rounded-xl border border-[#dcd8c9] bg-white flex items-center gap-3">
                      {paymentSlip.startsWith('data:image/') || paymentSlipType.startsWith('image/') ? (
                        <img
                          src={paymentSlip}
                          alt="Payment screenshot preview"
                          className="w-14 h-14 rounded-lg object-cover border border-[#e7e4da] shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-[#f4f7ee] flex items-center justify-center shrink-0">
                          <FileText className="w-6 h-6 text-[#6B8E3D]" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-[#191d14] truncate">
                          {paymentSlipName || 'Payment screenshot attached'}
                        </div>
                        <div className="text-[11px] text-[#5c7b33] font-semibold">
                          Ready — will be linked to your order number
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Payment Note Field */}
                <div>
                  <label
                    htmlFor="chk-payment-ref"
                    className="block text-xs font-bold text-[#2c3125] mb-1"
                  >
                    {isUr
                      ? 'پیمنٹ نوٹ / ٹرانزیکشن آئی ڈی (اختیاری)'
                      : 'Payment Note / Transaction ID (optional)'}
                  </label>
                  <textarea
                    id="chk-payment-ref"
                    rows={2}
                    value={paymentRef}
                    onChange={(e) => onChangePaymentRef(e.target.value)}
                    placeholder="e.g. TRX-882910 — Paid from Meezan Bank / sender name..."
                    className="w-full px-3 py-2 rounded-xl border border-[#dad6c8] bg-white text-sm text-[#191d14] placeholder:text-[#98968b] focus:outline-none focus:ring-2 focus:ring-[#6B8E3D]/30 focus:border-[#6B8E3D] resize-y"
                  />
                </div>
              </div>
            )}

            <label className="flex items-center gap-2.5 text-xs text-[#54584e] pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={autoFollowOnOrder}
                onChange={(e) => onChangeAutoFollow(e.target.checked)}
                className="w-4 h-4 rounded accent-[#6B8E3D]"
              />
              <span>Notify me about new arrivals, restocks &amp; special discounts</span>
            </label>
          </div>
        </div>

        {/* RIGHT COLUMN: Order Summary + Discount Coupon + Submit */}
        <aside className="lg:col-span-5 lg:sticky lg:top-28 space-y-4">
          <div className="bg-white rounded-2xl border border-[#e7e4da] p-5 sm:p-6 shadow-sm space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-['Playfair_Display',Georgia,serif] text-xl font-bold text-[#191d14]">
                {isUr ? 'آرڈر کا خلاصہ' : 'Order Summary'}
              </h2>
              <span className="text-xs font-bold text-[#5c7b33] bg-[#f4f7ee] px-2.5 py-1 rounded-full tabular-nums">
                {cartCount} {cartCount === 1 ? 'item' : 'items'}
              </span>
            </div>

            {/* Synced Items List */}
            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
              {cartEntries.map(({ item, qty, unitPrice, lineTotal }) => {
                const thumb = item.images?.[0] || item.image || '';
                return (
                  <div
                    key={item.itemId}
                    className="flex items-center gap-3 p-2.5 rounded-xl border border-[#efece3] bg-[#fcfcf9]"
                  >
                    <div className="w-14 h-14 rounded-lg bg-[#f4f2ec] overflow-hidden shrink-0 flex items-center justify-center">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={item.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package className="w-5 h-5 text-[#9aa08f]" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-[#191d14] truncate">{item.name}</div>
                      <div className="text-[11px] text-[#606459] tabular-nums">
                        {formatCurrency(currency, unitPrice)} × {qty}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1.5">
                        <button
                          type="button"
                          onClick={() => onUpdateCartQty(item.itemId, -1)}
                          aria-label="Decrease quantity"
                          className="w-6 h-6 rounded-md border border-[#dcd8c9] bg-white hover:bg-[#f4f7ee] flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-xs font-bold min-w-[20px] text-center tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateCartQty(item.itemId, 1)}
                          aria-label="Increase quantity"
                          className="w-6 h-6 rounded-md border border-[#dcd8c9] bg-white hover:bg-[#f4f7ee] flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-extrabold text-[#191d14] tabular-nums">
                        {formatCurrency(currency, lineTotal)}
                      </div>
                      <button
                        type="button"
                        onClick={() => onUpdateCartQty(item.itemId, -qty)}
                        aria-label="Remove item"
                        className="text-[#969386] hover:text-rose-500 mt-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Discount / Promo Code Box */}
            <div className="pt-4 border-t border-[#efece3] space-y-2">
              <label
                htmlFor="chk-coupon"
                className="flex items-center gap-1.5 text-xs font-bold text-[#191d14]"
              >
                <Tag className="w-3.5 h-3.5 text-[#6B8E3D]" />
                <span>{isUr ? 'ڈسکاؤنٹ کوپن کوڈ' : 'Discount / Promo Code'}</span>
              </label>
              {appliedCoupon ? (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#f4f7ee] border border-[#6B8E3D]/35">
                  <div>
                    <div className="text-xs font-extrabold font-mono text-[#3f5522]">
                      {appliedCoupon.code} · {appliedCoupon.discountPct}% OFF
                    </div>
                    <div className="text-[11px] text-[#5c7b33]">
                      You save {formatCurrency(currency, couponDiscountAmount)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onRemoveCoupon}
                    className="p-1 rounded-lg text-[#5c7b33] hover:bg-white cursor-pointer"
                    title="Remove coupon"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <input
                    id="chk-coupon"
                    type="text"
                    value={couponCodeInput}
                    onChange={(e) =>
                      onChangeCouponInput(
                        e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '')
                      )
                    }
                    placeholder="Enter promo code"
                    className="flex-1 px-3 py-2 rounded-xl border border-[#dad6c8] bg-[#fdfdfb] text-sm font-mono font-semibold uppercase focus:outline-none focus:ring-2 focus:ring-[#6B8E3D]/30 focus:border-[#6B8E3D]"
                  />
                  <button
                    type="button"
                    disabled={couponApplying || !couponCodeInput.trim()}
                    onClick={onApplyCoupon}
                    className="px-4 py-2 rounded-xl bg-[#191d14] hover:bg-[#2c3324] disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    {couponApplying ? '...' : 'Apply'}
                  </button>
                </div>
              )}
              {couponError && (
                <p className="text-[11px] font-medium text-rose-600">{couponError}</p>
              )}
            </div>

            {/* Totals Breakdown */}
            <div className="pt-4 border-t border-[#efece3] space-y-2 text-sm">
              <div className="flex justify-between text-[#54584e]">
                <span>Subtotal ({cartCount} {cartCount === 1 ? 'item' : 'items'})</span>
                <span className="font-semibold text-[#191d14] tabular-nums">
                  {formatCurrency(currency, cartSubtotal)}
                </span>
              </div>
              {appliedCoupon && couponDiscountAmount > 0 && (
                <div className="flex justify-between text-[#5c7b33]">
                  <span>Discount ({appliedCoupon.code} · {appliedCoupon.discountPct}%)</span>
                  <span className="font-bold tabular-nums">
                    - {formatCurrency(currency, couponDiscountAmount)}
                  </span>
                </div>
              )}
              {deliveryType === 'delivery' && autoWeightKg > 0 && (
                <div className="flex justify-between text-[#54584e] text-xs">
                  <span>{isUr ? 'کل وزن (آٹو)' : 'Total Parcel Weight (auto)'}</span>
                  <span className="font-semibold tabular-nums">{formatWeightKg(autoWeightKg)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#54584e]">
                <span>{isUr ? 'ڈیلیوری چارجز' : 'Delivery Charges'}</span>
                <span className="font-semibold text-[#191d14] tabular-nums">
                  {deliveryFee === 0 ? (isUr ? 'فری' : 'Free') : formatCurrency(currency, deliveryFee)}
                </span>
              </div>
              {deliveryType === 'delivery' && (
                <p className="text-[11px] text-[#7a786e] leading-snug">
                  {isUr
                    ? 'ڈیلیوری چارجز آپ کے کارٹ کی اشیاء کے کل وزن کے مطابق خود بخود حساب کیے گئے ہیں۔'
                    : 'Delivery charges are calculated automatically based on your cart items weight.'}
                </p>
              )}
              <div className="flex justify-between items-center pt-3 border-t border-[#e3e7d8] text-lg font-extrabold text-[#191d14]">
                <span>Grand Total</span>
                <span className="tabular-nums text-[#3f5522]">
                  {formatCurrency(currency, grandTotal)}
                </span>
              </div>
            </div>

            {orderError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {orderError}
              </div>
            )}

            <button
              type="submit"
              disabled={placingOrder}
              className="w-full py-3.5 rounded-full bg-[#6B8E3D] hover:bg-[#5c7b33] disabled:opacity-60 text-white text-sm font-bold shadow-md transition-all active:scale-[0.98] cursor-pointer"
            >
              {placingOrder
                ? isUr
                  ? 'آرڈر محفوظ ہو رہا ہے...'
                  : 'Placing Order...'
                : isUr
                ? `آرڈر کنفرم کریں · ${formatCurrency(currency, grandTotal)}`
                : `Place Order · ${formatCurrency(currency, grandTotal)}`}
            </button>
          </div>
        </aside>
      </form>
    </section>
  );
};
