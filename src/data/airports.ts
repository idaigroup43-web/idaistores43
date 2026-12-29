export interface AirportOption {
  code: string;
  name: string;
  city: string;
  country: string;
}

export const INTERNATIONAL_AIRPORTS: AirportOption[] = [
  // Oman & GCC / Middle East
  { code: 'MCT', name: 'Muscat International Airport', city: 'Muscat', country: 'Oman' },
  { code: 'SLL', name: 'Salalah International Airport', city: 'Salalah', country: 'Oman' },
  { code: 'OHS', name: 'Sohar Airport', city: 'Sohar', country: 'Oman' },
  { code: 'DQM', name: 'Duqm Airport', city: 'Duqm', country: 'Oman' },
  { code: 'JED', name: 'King Abdulaziz International Airport', city: 'Jeddah', country: 'Saudi Arabia' },
  { code: 'MED', name: 'Prince Mohammad Bin Abdulaziz Intl', city: 'Madinah', country: 'Saudi Arabia' },
  { code: 'RUH', name: 'King Khalid International Airport', city: 'Riyadh', country: 'Saudi Arabia' },
  { code: 'DMM', name: 'King Fahd International Airport', city: 'Dammam', country: 'Saudi Arabia' },
  { code: 'TIF', name: 'Taif International Airport', city: 'Taif', country: 'Saudi Arabia' },
  { code: 'ELQ', name: 'Prince Nayef Bin Abdulaziz Intl', city: 'Gassim', country: 'Saudi Arabia' },
  { code: 'AHB', name: 'Abha International Airport', city: 'Abha', country: 'Saudi Arabia' },
  { code: 'DXB', name: 'Dubai International Airport', city: 'Dubai', country: 'UAE' },
  { code: 'DWC', name: 'Al Maktoum International Airport', city: 'Dubai', country: 'UAE' },
  { code: 'AUH', name: 'Zayed International Airport', city: 'Abu Dhabi', country: 'UAE' },
  { code: 'SHJ', name: 'Sharjah International Airport', city: 'Sharjah', country: 'UAE' },
  { code: 'RKT', name: 'Ras Al Khaimah International Airport', city: 'Ras Al Khaimah', country: 'UAE' },
  { code: 'DOH', name: 'Hamad International Airport', city: 'Doha', country: 'Qatar' },
  { code: 'KWI', name: 'Kuwait International Airport', city: 'Kuwait City', country: 'Kuwait' },
  { code: 'BAH', name: 'Bahrain International Airport', city: 'Manama', country: 'Bahrain' },
  { code: 'AMM', name: 'Queen Alia International Airport', city: 'Amman', country: 'Jordan' },
  { code: 'CAI', name: 'Cairo International Airport', city: 'Cairo', country: 'Egypt' },
  { code: 'HRG', name: 'Hurghada International Airport', city: 'Hurghada', country: 'Egypt' },
  { code: 'SSH', name: 'Sharm El Sheikh International Airport', city: 'Sharm El Sheikh', country: 'Egypt' },
  { code: 'BGW', name: 'Baghdad International Airport', city: 'Baghdad', country: 'Iraq' },
  { code: 'NJF', name: 'Al Najaf International Airport', city: 'Najaf', country: 'Iraq' },
  { code: 'BSR', name: 'Basra International Airport', city: 'Basra', country: 'Iraq' },
  { code: 'EBL', name: 'Erbil International Airport', city: 'Erbil', country: 'Iraq' },
  { code: 'BEY', name: 'Rafic Hariri International Airport', city: 'Beirut', country: 'Lebanon' },
  { code: 'IKA', name: 'Imam Khomeini International Airport', city: 'Tehran', country: 'Iran' },
  { code: 'MHD', name: 'Mashhad International Airport', city: 'Mashhad', country: 'Iran' },

  // Pakistan
  { code: 'KHI', name: 'Jinnah International Airport', city: 'Karachi', country: 'Pakistan' },
  { code: 'LHE', name: 'Allama Iqbal International Airport', city: 'Lahore', country: 'Pakistan' },
  { code: 'ISB', name: 'Islamabad International Airport', city: 'Islamabad', country: 'Pakistan' },
  { code: 'PEW', name: 'Bacha Khan International Airport', city: 'Peshawar', country: 'Pakistan' },
  { code: 'MUX', name: 'Multan International Airport', city: 'Multan', country: 'Pakistan' },
  { code: 'SKT', name: 'Sialkot International Airport', city: 'Sialkot', country: 'Pakistan' },
  { code: 'LYP', name: 'Faisalabad International Airport', city: 'Faisalabad', country: 'Pakistan' },
  { code: 'UET', name: 'Quetta International Airport', city: 'Quetta', country: 'Pakistan' },
  { code: 'GWD', name: 'New Gwadar International Airport', city: 'Gwadar', country: 'Pakistan' },
  { code: 'RYK', name: 'Shaikh Zayed International Airport', city: 'Rahim Yar Khan', country: 'Pakistan' },
  { code: 'TUK', name: 'Turbat International Airport', city: 'Turbat', country: 'Pakistan' },
  { code: 'SKZ', name: 'Sukkur Airport', city: 'Sukkur', country: 'Pakistan' },

  // South Asia
  { code: 'DEL', name: 'Indira Gandhi International Airport', city: 'New Delhi', country: 'India' },
  { code: 'BOM', name: 'Chhatrapati Shivaji Maharaj Intl', city: 'Mumbai', country: 'India' },
  { code: 'BLR', name: 'Kempegowda International Airport', city: 'Bengaluru', country: 'India' },
  { code: 'HYD', name: 'Rajiv Gandhi International Airport', city: 'Hyderabad', country: 'India' },
  { code: 'MAA', name: 'Chennai International Airport', city: 'Chennai', country: 'India' },
  { code: 'COK', name: 'Cochin International Airport', city: 'Kochi', country: 'India' },
  { code: 'CCJ', name: 'Calicut International Airport', city: 'Kozhikode', country: 'India' },
  { code: 'TRV', name: 'Thiruvananthapuram International Airport', city: 'Trivandrum', country: 'India' },
  { code: 'AMD', name: 'Sardar Vallabhbhai Patel Intl', city: 'Ahmedabad', country: 'India' },
  { code: 'CCU', name: 'Netaji Subhas Chandra Bose Intl', city: 'Kolkata', country: 'India' },
  { code: 'DAC', name: 'Hazrat Shahjalal International Airport', city: 'Dhaka', country: 'Bangladesh' },
  { code: 'CGP', name: 'Shah Amanat International Airport', city: 'Chittagong', country: 'Bangladesh' },
  { code: 'ZYL', name: 'Osmani International Airport', city: 'Sylhet', country: 'Bangladesh' },
  { code: 'CMB', name: 'Bandaranaike International Airport', city: 'Colombo', country: 'Sri Lanka' },
  { code: 'KTM', name: 'Tribhuvan International Airport', city: 'Kathmandu', country: 'Nepal' },
  { code: 'MLE', name: 'Velana International Airport', city: 'Male', country: 'Maldives' },
  { code: 'KBL', name: 'Hamid Karzai International Airport', city: 'Kabul', country: 'Afghanistan' },

  // Turkey, UK & Europe
  { code: 'IST', name: 'Istanbul Airport', city: 'Istanbul', country: 'Turkey' },
  { code: 'SAW', name: 'Sabiha Gokcen International Airport', city: 'Istanbul', country: 'Turkey' },
  { code: 'ESB', name: 'Ankara Esenboga Airport', city: 'Ankara', country: 'Turkey' },
  { code: 'AYT', name: 'Antalya Airport', city: 'Antalya', country: 'Turkey' },
  { code: 'LHR', name: 'London Heathrow Airport', city: 'London', country: 'United Kingdom' },
  { code: 'LGW', name: 'London Gatwick Airport', city: 'London', country: 'United Kingdom' },
  { code: 'STN', name: 'London Stansted Airport', city: 'London', country: 'United Kingdom' },
  { code: 'MAN', name: 'Manchester Airport', city: 'Manchester', country: 'United Kingdom' },
  { code: 'BHX', name: 'Birmingham Airport', city: 'Birmingham', country: 'United Kingdom' },
  { code: 'EDI', name: 'Edinburgh Airport', city: 'Edinburgh', country: 'United Kingdom' },
  { code: 'DUB', name: 'Dublin Airport', city: 'Dublin', country: 'Ireland' },
  { code: 'CDG', name: 'Charles de Gaulle Airport', city: 'Paris', country: 'France' },
  { code: 'ORY', name: 'Paris Orly Airport', city: 'Paris', country: 'France' },
  { code: 'FRA', name: 'Frankfurt Airport', city: 'Frankfurt', country: 'Germany' },
  { code: 'MUC', name: 'Munich Airport', city: 'Munich', country: 'Germany' },
  { code: 'BER', name: 'Berlin Brandenburg Airport', city: 'Berlin', country: 'Germany' },
  { code: 'AMS', name: 'Amsterdam Airport Schiphol', city: 'Amsterdam', country: 'Netherlands' },
  { code: 'BRU', name: 'Brussels Airport', city: 'Brussels', country: 'Belgium' },
  { code: 'ZRH', name: 'Zurich Airport', city: 'Zurich', country: 'Switzerland' },
  { code: 'GVA', name: 'Geneva Airport', city: 'Geneva', country: 'Switzerland' },
  { code: 'MAD', name: 'Adolfo Suarez Madrid-Barajas Airport', city: 'Madrid', country: 'Spain' },
  { code: 'BCN', name: 'Barcelona-El Prat Airport', city: 'Barcelona', country: 'Spain' },
  { code: 'FCO', name: 'Leonardo da Vinci-Fiumicino Airport', city: 'Rome', country: 'Italy' },
  { code: 'MXP', name: 'Milan Malpensa Airport', city: 'Milan', country: 'Italy' },
  { code: 'VIE', name: 'Vienna International Airport', city: 'Vienna', country: 'Austria' },
  { code: 'ATH', name: 'Athens International Airport', city: 'Athens', country: 'Greece' },
  { code: 'LIS', name: 'Humberto Delgado Airport', city: 'Lisbon', country: 'Portugal' },
  { code: 'CPH', name: 'Copenhagen Airport', city: 'Copenhagen', country: 'Denmark' },
  { code: 'OSL', name: 'Oslo Airport', city: 'Oslo', country: 'Norway' },
  { code: 'ARN', name: 'Stockholm Arlanda Airport', city: 'Stockholm', country: 'Sweden' },
  { code: 'SVO', name: 'Sheremetyevo International Airport', city: 'Moscow', country: 'Russia' },

  // Asia-Pacific & Central Asia
  { code: 'KUL', name: 'Kuala Lumpur International Airport', city: 'Kuala Lumpur', country: 'Malaysia' },
  { code: 'SIN', name: 'Singapore Changi Airport', city: 'Singapore', country: 'Singapore' },
  { code: 'BKK', name: 'Suvarnabhumi Airport', city: 'Bangkok', country: 'Thailand' },
  { code: 'DMK', name: 'Don Mueang International Airport', city: 'Bangkok', country: 'Thailand' },
  { code: 'HKT', name: 'Phuket International Airport', city: 'Phuket', country: 'Thailand' },
  { code: 'CGK', name: 'Soekarno-Hatta International Airport', city: 'Jakarta', country: 'Indonesia' },
  { code: 'DPS', name: 'Ngurah Rai International Airport', city: 'Bali', country: 'Indonesia' },
  { code: 'SUB', name: 'Juanda International Airport', city: 'Surabaya', country: 'Indonesia' },
  { code: 'MNL', name: 'Ninoy Aquino International Airport', city: 'Manila', country: 'Philippines' },
  { code: 'CEB', name: 'Mactan-Cebu International Airport', city: 'Cebu', country: 'Philippines' },
  { code: 'HKG', name: 'Hong Kong International Airport', city: 'Hong Kong', country: 'China' },
  { code: 'PEK', name: 'Beijing Capital International Airport', city: 'Beijing', country: 'China' },
  { code: 'PVG', name: 'Shanghai Pudong International Airport', city: 'Shanghai', country: 'China' },
  { code: 'CAN', name: 'Guangzhou Baiyun International Airport', city: 'Guangzhou', country: 'China' },
  { code: 'ICN', name: 'Incheon International Airport', city: 'Seoul', country: 'South Korea' },
  { code: 'HND', name: 'Tokyo Haneda Airport', city: 'Tokyo', country: 'Japan' },
  { code: 'NRT', name: 'Narita International Airport', city: 'Tokyo', country: 'Japan' },
  { code: 'SGN', name: 'Tan Son Nhat International Airport', city: 'Ho Chi Minh City', country: 'Vietnam' },
  { code: 'HAN', name: 'Noi Bai International Airport', city: 'Hanoi', country: 'Vietnam' },
  { code: 'TAS', name: 'Tashkent International Airport', city: 'Tashkent', country: 'Uzbekistan' },
  { code: 'ALA', name: 'Almaty International Airport', city: 'Almaty', country: 'Kazakhstan' },
  { code: 'GYD', name: 'Heydar Aliyev International Airport', city: 'Baku', country: 'Azerbaijan' },
  { code: 'TBS', name: 'Tbilisi International Airport', city: 'Tbilisi', country: 'Georgia' },

  // Americas, Africa & Oceania
  { code: 'JFK', name: 'John F. Kennedy International Airport', city: 'New York', country: 'USA' },
  { code: 'EWR', name: 'Newark Liberty International Airport', city: 'Newark', country: 'USA' },
  { code: 'IAD', name: 'Washington Dulles International Airport', city: 'Washington DC', country: 'USA' },
  { code: 'ORD', name: "O'Hare International Airport", city: 'Chicago', country: 'USA' },
  { code: 'LAX', name: 'Los Angeles International Airport', city: 'Los Angeles', country: 'USA' },
  { code: 'SFO', name: 'San Francisco International Airport', city: 'San Francisco', country: 'USA' },
  { code: 'DFW', name: 'Dallas/Fort Worth International Airport', city: 'Dallas', country: 'USA' },
  { code: 'ATL', name: 'Hartsfield-Jackson Atlanta Intl', city: 'Atlanta', country: 'USA' },
  { code: 'MIA', name: 'Miami International Airport', city: 'Miami', country: 'USA' },
  { code: 'IAH', name: 'George Bush Intercontinental Airport', city: 'Houston', country: 'USA' },
  { code: 'YYZ', name: 'Toronto Pearson International Airport', city: 'Toronto', country: 'Canada' },
  { code: 'YVR', name: 'Vancouver International Airport', city: 'Vancouver', country: 'Canada' },
  { code: 'YUL', name: 'Montreal-Trudeau International Airport', city: 'Montreal', country: 'Canada' },
  { code: 'GRU', name: 'Sao Paulo/Guarulhos Intl Airport', city: 'Sao Paulo', country: 'Brazil' },
  { code: 'MEX', name: 'Mexico City International Airport', city: 'Mexico City', country: 'Mexico' },
  { code: 'ADD', name: 'Addis Ababa Bole International Airport', city: 'Addis Ababa', country: 'Ethiopia' },
  { code: 'NBO', name: 'Jomo Kenyatta International Airport', city: 'Nairobi', country: 'Kenya' },
  { code: 'JNB', name: 'O. R. Tambo International Airport', city: 'Johannesburg', country: 'South Africa' },
  { code: 'CPT', name: 'Cape Town International Airport', city: 'Cape Town', country: 'South Africa' },
  { code: 'CMN', name: 'Mohammed V International Airport', city: 'Casablanca', country: 'Morocco' },
  { code: 'TUN', name: 'Tunis-Carthage International Airport', city: 'Tunis', country: 'Tunisia' },
  { code: 'ALG', name: 'Houari Boumediene Airport', city: 'Algiers', country: 'Algeria' },
  { code: 'LOS', name: 'Murtala Muhammed International Airport', city: 'Lagos', country: 'Nigeria' },
  { code: 'KRT', name: 'Khartoum International Airport', city: 'Khartoum', country: 'Sudan' },
  { code: 'DAR', name: 'Julius Nyerere International Airport', city: 'Dar es Salaam', country: 'Tanzania' },
  { code: 'EBB', name: 'Entebbe International Airport', city: 'Entebbe', country: 'Uganda' },
  { code: 'SYD', name: 'Sydney Kingsford Smith Airport', city: 'Sydney', country: 'Australia' },
  { code: 'MEL', name: 'Melbourne Airport', city: 'Melbourne', country: 'Australia' },
  { code: 'BNE', name: 'Brisbane Airport', city: 'Brisbane', country: 'Australia' },
  { code: 'PER', name: 'Perth Airport', city: 'Perth', country: 'Australia' },
  { code: 'AKL', name: 'Auckland Airport', city: 'Auckland', country: 'New Zealand' },
];

export function findAirportByCode(code: string | undefined): AirportOption | undefined {
  if (!code) return undefined;
  const clean = code.trim().toUpperCase();
  return INTERNATIONAL_AIRPORTS.find((a) => a.code === clean);
}

/**
 * Splits a flight sector string such as "MCT-JED" or "MCT → JED" into [dep, arr],
 * preserving empty slots (e.g. "-JED" -> ["", "JED"], "MCT-" -> ["MCT", ""]).
 */
export function splitAirSector(sector: string | undefined): [string, string] {
  if (!sector) return ['', ''];
  const parts = sector.split(/[-→>/]/).map((s) => s.trim().toUpperCase());
  return [parts[0] || '', parts[1] || ''];
}

export function cleanAirSector(dep: string, arr: string): string {
  const d = (dep || '').trim().toUpperCase();
  const a = (arr || '').trim().toUpperCase();
  if (!d && !a) return '';
  return `${d}-${a}`;
}

export function formatAirSectorDisplay(sector: string | undefined): string {
  if (!sector) return '';
  return sector.replace(/^-+|-+$/g, '').trim();
}
