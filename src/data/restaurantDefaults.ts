import {
  BusinessProfile,
  RestaurantConfig,
  RestaurantMenuItem,
  RestaurantOrder,
  RestaurantOrderItem,
  RestaurantOrderType,
  RestaurantTable,
} from '../types';

export const DEFAULT_RESTAURANT_COOKS = [
  'Chef Salman (Main Kitchen)',
  'Ustad Rashid (BBQ & Grill)',
  'Master Akram (Tandoor)',
  'Bilal (Fast Food & Bar)',
];

export const DEFAULT_QUICK_KITCHEN_NOTES = [
  'Less Spicy',
  'Extra Spicy',
  'No Onion',
  'Well Done',
  'Pack Separate',
  'Urgent / Jaldi',
];

export const STARTER_KITCHEN_ITEMS: {
  name: string;
  unit: string;
  buyPrice: number;
  sellPrice: number;
  minStock: number;
}[] = [
  { name: 'Fresh Chicken Meat', unit: 'KG', buyPrice: 680, sellPrice: 0, minStock: 10 },
  { name: 'Boneless Beef', unit: 'KG', buyPrice: 1250, sellPrice: 0, minStock: 8 },
  { name: 'Fresh Mutton', unit: 'KG', buyPrice: 2100, sellPrice: 0, minStock: 5 },
  { name: 'Sabzi (Onion, Tomato & Ginger)', unit: 'KG', buyPrice: 180, sellPrice: 0, minStock: 10 },
  { name: 'Seekh Kabab Raw Skewers', unit: 'PCS', buyPrice: 110, sellPrice: 0, minStock: 30 },
  { name: 'Cooking Oil / Ghee', unit: 'LTR', buyPrice: 540, sellPrice: 0, minStock: 10 },
  { name: 'Basmati Rice (Sella)', unit: 'KG', buyPrice: 360, sellPrice: 0, minStock: 15 },
  { name: 'Tandoor Fine Flour (Maida)', unit: 'KG', buyPrice: 165, sellPrice: 0, minStock: 20 },
  { name: 'Masala & Spices Mix', unit: 'KG', buyPrice: 950, sellPrice: 0, minStock: 3 },
  { name: 'Cold Drink 1.5L Bottle', unit: 'BTL', buyPrice: 170, sellPrice: 260, minStock: 24 },
  { name: 'Mineral Water 500ml', unit: 'BTL', buyPrice: 40, sellPrice: 80, minStock: 48 },
];

export const DEFAULT_RESTAURANT_CONFIG: RestaurantConfig = {
  floorZones: ['Main Hall', 'Family Hall', 'VIP Lounge', 'Outdoor'],
  kitchenStations: ['Main Kitchen', 'BBQ & Grill', 'Fast Food', 'Beverages & Bar', 'Tandoor'],
  cooks: [...DEFAULT_RESTAURANT_COOKS],
  serviceChargePct: 0,
  packagingCharge: 0,
  defaultDeliveryFee: 0,
  taxPct: 0,
  kotPrefix: 'KOT-',
  billPrefix: 'RES-',
  kotAutoPrint: true,
  allowSplitBill: true,
  showKitchenNotes: true,
  soundAlerts: true,
  defaultOrderType: 'Dine-In',
};

export const DEFAULT_RESTAURANT_WAITERS = [
  'Usman (Steward)',
  'Bilal (Steward)',
  'Kamran (Captain)',
  'Counter Self-Service',
];

export function getRestaurantConfig(biz: BusinessProfile): RestaurantConfig {
  const c = biz.restaurantConfig;
  return {
    ...DEFAULT_RESTAURANT_CONFIG,
    ...(c || {}),
    floorZones:
      c?.floorZones && c.floorZones.length > 0
        ? c.floorZones
        : [...DEFAULT_RESTAURANT_CONFIG.floorZones],
    kitchenStations:
      c?.kitchenStations && c.kitchenStations.length > 0
        ? c.kitchenStations
        : [...DEFAULT_RESTAURANT_CONFIG.kitchenStations],
    cooks:
      c?.cooks && c.cooks.length > 0
        ? c.cooks
        : [...DEFAULT_RESTAURANT_COOKS],
    soundAlerts: c?.soundAlerts !== false,
  };
}

export function createDefaultRestaurantTables(): RestaurantTable[] {
  return [
    { id: 'rt-1', name: 'Table 1', zone: 'Main Hall', capacity: 4, shape: 'square', status: 'available' },
    { id: 'rt-2', name: 'Table 2', zone: 'Main Hall', capacity: 4, shape: 'square', status: 'available' },
    { id: 'rt-3', name: 'Table 3', zone: 'Main Hall', capacity: 2, shape: 'round', status: 'available' },
    { id: 'rt-4', name: 'Table 4', zone: 'Main Hall', capacity: 4, shape: 'square', status: 'available' },
    { id: 'rt-5', name: 'Table 5', zone: 'Main Hall', capacity: 6, shape: 'square', status: 'available' },
    { id: 'rt-6', name: 'Family 1', zone: 'Family Hall', capacity: 6, shape: 'booth', status: 'available' },
    { id: 'rt-7', name: 'Family 2', zone: 'Family Hall', capacity: 8, shape: 'booth', status: 'available' },
    { id: 'rt-8', name: 'VIP Lounge 1', zone: 'VIP Lounge', capacity: 10, shape: 'booth', status: 'available' },
    { id: 'rt-9', name: 'Patio 1', zone: 'Outdoor', capacity: 4, shape: 'round', status: 'available' },
    { id: 'rt-10', name: 'Patio 2', zone: 'Outdoor', capacity: 4, shape: 'round', status: 'available' },
  ];
}

export function createDefaultRestaurantMenu(currency = 'PKR'): RestaurantMenuItem[] {
  const isGulf = ['OMR', 'BHD', 'KWD'].includes(currency.toUpperCase());
  const isMid = ['AED', 'SAR', 'QAR', 'USD', 'GBP', 'EUR'].includes(currency.toUpperCase());
  const mult = isGulf ? 0.004 : isMid ? 0.04 : 1;
  const roundPrice = (p: number) =>
    isGulf ? Number((p * mult).toFixed(3)) : isMid ? Number((p * mult).toFixed(2)) : Math.round(p);

  return [
    {
      id: 'rm-1',
      name: 'Chicken Karahi',
      code: '101',
      category: 'Karahi & Handi',
      kitchenStation: 'Main Kitchen',
      price: roundPrice(1650),
      costPrice: roundPrice(950),
      prepMinutes: 22,
      available: true,
      variants: [
        { id: 'v-half', name: 'Half (500g)', price: roundPrice(1050) },
        { id: 'v-full', name: 'Full (1kg)', price: roundPrice(1850) },
      ],
    },
    {
      id: 'rm-2',
      name: 'Mutton Makhni Handi',
      code: '102',
      category: 'Karahi & Handi',
      kitchenStation: 'Main Kitchen',
      price: roundPrice(2450),
      costPrice: roundPrice(1450),
      prepMinutes: 25,
      available: true,
      variants: [
        { id: 'v-half', name: 'Half', price: roundPrice(1450) },
        { id: 'v-full', name: 'Full', price: roundPrice(2450) },
      ],
    },
    {
      id: 'rm-3',
      name: 'Chicken Seekh Kabab (4 pcs)',
      code: '201',
      category: 'BBQ & Grill',
      kitchenStation: 'BBQ & Grill',
      price: roundPrice(780),
      costPrice: roundPrice(420),
      prepMinutes: 15,
      available: true,
    },
    {
      id: 'rm-4',
      name: 'Chicken Malai Boti',
      code: '202',
      category: 'BBQ & Grill',
      kitchenStation: 'BBQ & Grill',
      price: roundPrice(920),
      costPrice: roundPrice(490),
      prepMinutes: 18,
      available: true,
    },
    {
      id: 'rm-5',
      name: 'Special Chicken Biryani',
      code: '301',
      category: 'Biryani & Rice',
      kitchenStation: 'Main Kitchen',
      price: roundPrice(580),
      costPrice: roundPrice(290),
      prepMinutes: 10,
      available: true,
      variants: [
        { id: 'v-single', name: 'Single', price: roundPrice(580) },
        { id: 'v-double', name: 'Double', price: roundPrice(980) },
      ],
    },
    {
      id: 'rm-6',
      name: 'Zinger Crunch Burger + Fries',
      code: '401',
      category: 'Fast Food',
      kitchenStation: 'Fast Food',
      price: roundPrice(690),
      costPrice: roundPrice(340),
      prepMinutes: 12,
      available: true,
    },
    {
      id: 'rm-7',
      name: 'Garlic Naan',
      code: '501',
      category: 'Breads & Tandoor',
      kitchenStation: 'Tandoor',
      price: roundPrice(120),
      costPrice: roundPrice(45),
      prepMinutes: 5,
      available: true,
    },
    {
      id: 'rm-8',
      name: 'Roghani Naan',
      code: '502',
      category: 'Breads & Tandoor',
      kitchenStation: 'Tandoor',
      price: roundPrice(90),
      costPrice: roundPrice(35),
      prepMinutes: 5,
      available: true,
    },
    {
      id: 'rm-9',
      name: 'Mint Margarita',
      code: '601',
      category: 'Beverages',
      kitchenStation: 'Beverages & Bar',
      price: roundPrice(320),
      costPrice: roundPrice(110),
      prepMinutes: 5,
      available: true,
    },
    {
      id: 'rm-10',
      name: 'Soft Drink 1.5L',
      code: '602',
      category: 'Beverages',
      kitchenStation: 'Beverages & Bar',
      price: roundPrice(250),
      costPrice: roundPrice(165),
      prepMinutes: 2,
      available: true,
    },
  ];
}

export function computeRestaurantOrderTotals(params: {
  items: RestaurantOrderItem[];
  orderType: RestaurantOrderType;
  discountPct: number;
  discountAmtOverride?: number;
  config: RestaurantConfig;
}): Pick<
  RestaurantOrder,
  | 'subtotal'
  | 'discountAmt'
  | 'serviceChargeAmt'
  | 'packagingAmt'
  | 'deliveryFeeAmt'
  | 'taxAmt'
  | 'grandTotal'
> {
  const subtotal = params.items.reduce((sum, it) => sum + it.qty * it.price, 0);
  const pctDisc = params.discountPct > 0 ? (subtotal * params.discountPct) / 100 : 0;
  const discountAmt = Math.min(
    subtotal,
    params.discountAmtOverride !== undefined && params.discountPct <= 0
      ? Math.max(0, params.discountAmtOverride)
      : pctDisc
  );
  const netAfterDisc = Math.max(0, subtotal - discountAmt);
  const serviceChargeAmt =
    params.orderType === 'Dine-In' && params.config.serviceChargePct > 0
      ? (netAfterDisc * params.config.serviceChargePct) / 100
      : 0;
  const packagingAmt =
    (params.orderType === 'Takeaway' || params.orderType === 'Delivery') &&
    params.config.packagingCharge > 0
      ? params.config.packagingCharge
      : 0;
  const deliveryFeeAmt =
    params.orderType === 'Delivery' && params.config.defaultDeliveryFee > 0
      ? params.config.defaultDeliveryFee
      : 0;
  const taxableBase = netAfterDisc + serviceChargeAmt;
  const taxAmt =
    params.config.taxPct > 0 ? (taxableBase * params.config.taxPct) / 100 : 0;
  const grandTotal = Math.max(
    0,
    netAfterDisc + serviceChargeAmt + packagingAmt + deliveryFeeAmt + taxAmt
  );

  return {
    subtotal,
    discountAmt,
    serviceChargeAmt,
    packagingAmt,
    deliveryFeeAmt,
    taxAmt,
    grandTotal,
  };
}
