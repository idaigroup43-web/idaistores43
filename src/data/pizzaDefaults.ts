import {
  BusinessProfile,
  PizzaConfig,
  PizzaMenuItem,
  PizzaOvenStage,
  PizzaRider,
} from '../types';

export const PIZZA_CATEGORIES: PizzaMenuItem['category'][] = [
  'Classic Pizzas',
  'Signature & Stuffed Pizzas',
  'Pizza Combo Deals',
  'Pasta & Calzones',
  'Burgers & Wraps',
  'Wings, Fries & Sides',
  'Drinks, Shakes & Dips',
];

export const PIZZA_OVEN_STAGES: {
  id: PizzaOvenStage;
  label: string;
  short: string;
  tone: 'slate' | 'amber' | 'sky' | 'emerald' | 'rose';
}[] = [
  { id: 'prep', label: 'Dough & Topping Prep', short: 'Prep', tone: 'slate' },
  { id: 'oven', label: 'In Pizza Oven', short: 'In Oven', tone: 'amber' },
  { id: 'boxed', label: 'Boxed & Cutting', short: 'Boxed', tone: 'sky' },
  { id: 'ready', label: 'Ready for Pickup', short: 'Ready', tone: 'emerald' },
  { id: 'out_for_delivery', label: 'Out for Delivery', short: 'With Rider', tone: 'sky' },
  { id: 'completed', label: 'Delivered / Completed', short: 'Done', tone: 'emerald' },
  { id: 'cancelled', label: 'Cancelled', short: 'Cancelled', tone: 'rose' },
];

export const PIZZA_QUICK_NOTES = [
  'Extra Crispy',
  'Light Sauce',
  'No Onions',
  'Double Cheese',
  'Cut 8 Slices',
  'Square Cut',
  'Extra Garlic Dip',
];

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

export function getDefaultPizzaConfig(currency = 'PKR'): PizzaConfig {
  return {
    orderPrefix: 'PZ-',
    defaultOvenMinutes: 12,
    defaultDeliveryFee: scaleAmt(150, currency),
    taxPct: 0,
    crustTypes: [
      { name: 'Classic Hand-Tossed', extraPrice: 0 },
      { name: 'Thin & Crispy', extraPrice: 0 },
      { name: 'Deep Pan Crust', extraPrice: scaleAmt(100, currency) },
      { name: 'Cheese Stuffed Crust', extraPrice: scaleAmt(300, currency) },
      { name: 'Kabab / Crown Crust', extraPrice: scaleAmt(350, currency) },
    ],
    toppingOptions: [
      { name: 'Extra Mozzarella Cheese', extraPrice: scaleAmt(200, currency) },
      { name: 'Smoked Chicken Tikka', extraPrice: scaleAmt(220, currency) },
      { name: 'Beef Pepperoni', extraPrice: scaleAmt(250, currency) },
      { name: 'Black Olives & Jalapeños', extraPrice: scaleAmt(120, currency) },
      { name: 'Fresh Mushrooms & Sweet Corn', extraPrice: scaleAmt(130, currency) },
      { name: 'Garlic Mayo Dip Cup', extraPrice: scaleAmt(80, currency) },
    ],
    deliveryZones: [
      'Local Sector (1-3 KM)',
      'City Center (3-6 KM)',
      'Extended Zone (6-10 KM)',
    ],
    defaultPurchaseGodown: 'Pizza Kitchen',
    defaultPurchasePayMode: 'credit',
    autoTagPurchasedItemsToKitchen: true,
    filterPurchaseItemsToPizza: false,
  };
}

export function getPizzaConfig(biz?: BusinessProfile): PizzaConfig {
  const base = getDefaultPizzaConfig(biz?.currency || 'PKR');
  const raw = biz?.pizzaConfig;
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    crustTypes: raw.crustTypes && raw.crustTypes.length > 0 ? raw.crustTypes : base.crustTypes,
    toppingOptions:
      raw.toppingOptions && raw.toppingOptions.length > 0 ? raw.toppingOptions : base.toppingOptions,
    deliveryZones:
      raw.deliveryZones && raw.deliveryZones.length > 0 ? raw.deliveryZones : base.deliveryZones,
  };
}

export function createDefaultPizzaRiders(): PizzaRider[] {
  return [
    { id: 'rdr_1', name: 'Rider Bilal', phone: '0300-5511001', bikeNo: 'PZ-101', active: true },
    { id: 'rdr_2', name: 'Rider Kamran', phone: '0300-5511002', bikeNo: 'PZ-102', active: true },
    { id: 'rdr_3', name: 'Rider Faisal', phone: '0300-5511003', bikeNo: 'PZ-103', active: true },
  ];
}

export function createDefaultPizzaMenu(currency = 'PKR'): PizzaMenuItem[] {
  const s = (n: number) => scaleAmt(n, currency);
  return [
    {
      id: 'pzm_tikka',
      code: 'PZ-01',
      name: 'Chicken Tikka Pizza',
      category: 'Classic Pizzas',
      isCustomizablePizza: true,
      sizePrices: { Small: s(590), Medium: s(1090), Large: s(1590), Jumbo: s(2190) },
      costPrice: s(520),
      ovenMinutes: 12,
      active: true,
      description: 'Chargrilled chicken tikka chunks, onions, signature tomato sauce & mozzarella.',
    },
    {
      id: 'pzm_fajita',
      code: 'PZ-02',
      name: 'Chicken Fajita Pizza',
      category: 'Classic Pizzas',
      isCustomizablePizza: true,
      sizePrices: { Small: s(590), Medium: s(1090), Large: s(1590), Jumbo: s(2190) },
      costPrice: s(520),
      ovenMinutes: 12,
      active: true,
      description: 'Spiced fajita chicken, bell peppers, onions, oregano & melted cheddar/mozzarella.',
    },
    {
      id: 'pzm_pepperoni',
      code: 'PZ-03',
      name: 'Classic Beef Pepperoni',
      category: 'Classic Pizzas',
      isCustomizablePizza: true,
      sizePrices: { Small: s(650), Medium: s(1190), Large: s(1690), Jumbo: s(2290) },
      costPrice: s(600),
      ovenMinutes: 11,
      active: true,
      description: 'Double layer crispy beef pepperoni slices with rich Italian marinara & cheese.',
    },
    {
      id: 'pzm_malai',
      code: 'PZ-04',
      name: 'Malai Boti Creamy Pizza',
      category: 'Signature & Stuffed Pizzas',
      isCustomizablePizza: true,
      sizePrices: { Small: s(690), Medium: s(1290), Large: s(1790), Jumbo: s(2390) },
      costPrice: s(640),
      ovenMinutes: 13,
      active: true,
      description: 'Rich creamy garlic mayo base, tender malai chicken boti, jalapeños & olives.',
    },
    {
      id: 'pzm_crown',
      code: 'PZ-05',
      name: 'Royal Crown / Behari Kabab Crust',
      category: 'Signature & Stuffed Pizzas',
      isCustomizablePizza: true,
      sizePrices: { Medium: s(1450), Large: s(1990), Jumbo: s(2590) },
      costPrice: s(780),
      ovenMinutes: 15,
      active: true,
      description: 'Cheesy kabab-stuffed edge bites, peri-peri chicken & smoked BBQ drizzle.',
    },
    {
      id: 'pzm_super_supreme',
      code: 'PZ-06',
      name: 'Super Supreme Loaded',
      category: 'Signature & Stuffed Pizzas',
      isCustomizablePizza: true,
      sizePrices: { Small: s(690), Medium: s(1290), Large: s(1850), Jumbo: s(2450) },
      costPrice: s(680),
      ovenMinutes: 14,
      active: true,
      description: 'Pepperoni, smoked chicken, mushrooms, olives, capsicum, onions & extra cheese.',
    },
    {
      id: 'pzm_deal1',
      code: 'DL-01',
      name: 'Family Deal (2 Large Pizzas + 1.5L Drink)',
      category: 'Pizza Combo Deals',
      isCustomizablePizza: false,
      sizePrices: { Single: s(2990) },
      costPrice: s(1480),
      ovenMinutes: 16,
      active: true,
      description: 'Any 2 Classic/Signature Large 13" Pizzas with 1.5L chilled soft drink.',
    },
    {
      id: 'pzm_deal2',
      code: 'DL-02',
      name: 'Student Combo (1 Medium Pizza + Fries + 2 Drinks)',
      category: 'Pizza Combo Deals',
      isCustomizablePizza: false,
      sizePrices: { Single: s(1490) },
      costPrice: s(720),
      ovenMinutes: 12,
      active: true,
      description: 'Any Classic Medium Pizza with crispy masala fries & 2 regular drinks.',
    },
    {
      id: 'pzm_pasta',
      code: 'PS-01',
      name: 'Creamy Alfredo Baked Pasta',
      category: 'Pasta & Calzones',
      isCustomizablePizza: false,
      sizePrices: { Single: s(890) },
      costPrice: s(380),
      ovenMinutes: 14,
      active: true,
      description: 'Oven-baked penne pasta in parmesan cream sauce topped with mozzarella crust.',
    },
    {
      id: 'pzm_calzone',
      code: 'PS-02',
      name: 'Stuffed Chicken Calzone Pocket',
      category: 'Pasta & Calzones',
      isCustomizablePizza: false,
      sizePrices: { Single: s(790) },
      costPrice: s(340),
      ovenMinutes: 14,
      active: true,
      description: 'Folded golden pizza dough stuffed with chicken, jalapeño & molten cheese.',
    },
    {
      id: 'pzm_zinger',
      code: 'BG-01',
      name: 'Crispy Zinger Burger & Fries',
      category: 'Burgers & Wraps',
      isCustomizablePizza: false,
      sizePrices: { Single: s(590) },
      costPrice: s(270),
      ovenMinutes: 10,
      active: true,
      description: 'Crunchy boneless fillet, iceberg lettuce, cheese slice & house burger sauce.',
    },
    {
      id: 'pzm_wings',
      code: 'SD-01',
      name: 'Oven Baked BBQ / Peri Wings (6 Pcs)',
      category: 'Wings, Fries & Sides',
      isCustomizablePizza: false,
      sizePrices: { Single: s(550) },
      costPrice: s(250),
      ovenMinutes: 10,
      active: true,
      description: '6 glazed hot wings served with garlic ranch dip.',
    },
    {
      id: 'pzm_garlicbread',
      code: 'SD-02',
      name: 'Cheesy Garlic Bread (4 Pcs)',
      category: 'Wings, Fries & Sides',
      isCustomizablePizza: false,
      sizePrices: { Single: s(390) },
      costPrice: s(150),
      ovenMinutes: 8,
      active: true,
      description: 'Toasted herb butter baguette slices with melted mozzarella.',
    },
    {
      id: 'pzm_loadedfries',
      code: 'SD-03',
      name: 'Pizza Loaded Cheese Fries',
      category: 'Wings, Fries & Sides',
      isCustomizablePizza: false,
      sizePrices: { Single: s(520) },
      costPrice: s(210),
      ovenMinutes: 9,
      active: true,
      description: 'Crispy fries baked with jalapenos, olives, chicken chunks & cheese.',
    },
    {
      id: 'pzm_drink15',
      code: 'DR-01',
      name: 'Cold Drink 1.5 Liter Bottle',
      category: 'Drinks, Shakes & Dips',
      isCustomizablePizza: false,
      sizePrices: { Single: s(260) },
      costPrice: s(190),
      ovenMinutes: 1,
      active: true,
      description: 'Chilled family soft drink bottle.',
    },
    {
      id: 'pzm_shake',
      code: 'DR-02',
      name: 'Oreo / Chocolate Thick Shake',
      category: 'Drinks, Shakes & Dips',
      isCustomizablePizza: false,
      sizePrices: { Single: s(420) },
      costPrice: s(160),
      ovenMinutes: 3,
      active: true,
      description: 'Creamy ice cream blended thick shake.',
    },
  ];
}

export interface StarterPizzaItem {
  name: string;
  unit: string;
  buyPrice: number;
  sellPrice: number;
  minStock: number;
}

export const STARTER_PIZZA_ITEMS: StarterPizzaItem[] = [
  { name: 'Pizza Dough Flour (Fine Maida)', unit: 'KG', buyPrice: 175, sellPrice: 0, minStock: 25 },
  { name: 'Mozzarella Cheese Block', unit: 'KG', buyPrice: 1650, sellPrice: 0, minStock: 10 },
  { name: 'Cheddar Shredded Cheese', unit: 'KG', buyPrice: 1720, sellPrice: 0, minStock: 5 },
  { name: 'Italian Pizza Marinara Sauce', unit: 'KG', buyPrice: 540, sellPrice: 0, minStock: 8 },
  { name: 'Chicken Tikka Boneless Cubes', unit: 'KG', buyPrice: 920, sellPrice: 0, minStock: 10 },
  { name: 'Fajita Spiced Chicken Strips', unit: 'KG', buyPrice: 940, sellPrice: 0, minStock: 8 },
  { name: 'Beef Pepperoni Slices', unit: 'KG', buyPrice: 2150, sellPrice: 0, minStock: 4 },
  { name: 'Black Olives & Jalapenos Tin', unit: 'TIN', buyPrice: 480, sellPrice: 0, minStock: 6 },
  { name: 'Mushrooms & Sweet Corn Pack', unit: 'PKT', buyPrice: 420, sellPrice: 0, minStock: 6 },
  { name: 'Pizza Box 10" Medium Printed', unit: 'PCS', buyPrice: 38, sellPrice: 0, minStock: 100 },
  { name: 'Pizza Box 13" Large Printed', unit: 'PCS', buyPrice: 54, sellPrice: 0, minStock: 100 },
  { name: 'Pizza Cooking Oil & Oregano', unit: 'LTR', buyPrice: 540, sellPrice: 0, minStock: 10 },
  { name: 'Garlic Mayo Dip Cups (Pack 50)', unit: 'PKT', buyPrice: 350, sellPrice: 0, minStock: 10 },
  { name: 'Cold Drink 1.5 Liter Bottles', unit: 'BTL', buyPrice: 190, sellPrice: 260, minStock: 24 },
];

