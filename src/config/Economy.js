/**
 * Single source of truth for COSTA BAY Indonesian Rupiah economy.
 * All UI prices, food boosts, repair fees, garage vehicles, and mission rewards read from here.
 */
export const STARTING_CASH = 250000;

export function formatRp(amount) {
  const n = Math.round(Number(amount) || 0);
  return `Rp${n.toLocaleString('id-ID')}`;
}

export const FOOD_ITEMS = {
  kopi: {
    id: 'kopi',
    name: 'Kopi Tubruk',
    price: 5000,
    hp: 10,
    stamina: 100,
    speedBoostSec: 60,
    desc: 'Stamina penuh + lari cepat 60 detik',
  },
  es_kelapa: {
    id: 'es_kelapa',
    name: 'Es Kelapa Muda',
    price: 10000,
    hp: 25,
    stamina: 70,
    speedBoostSec: 25,
    desc: 'Segar di pantai · +25 HP & stamina',
  },
  bakso: {
    id: 'bakso',
    name: 'Bakso Hangat',
    price: 18000,
    hp: 45,
    stamina: 60,
    speedBoostSec: 0,
    desc: '+45 HP & stamina',
  },
  pecel_lele: {
    id: 'pecel_lele',
    name: 'Pecel Lele Bu Sri',
    price: 20000,
    hp: 65,
    stamina: 85,
    speedBoostSec: 0,
    desc: 'Andalan Alun-Alun · +65 HP & +85 stamina',
  },
  sate: {
    id: 'sate',
    name: 'Sate Ayam',
    price: 22000,
    hp: 55,
    stamina: 75,
    speedBoostSec: 0,
    desc: '+55 HP & +75 stamina',
  },
  nasgor: {
    id: 'nasgor',
    name: 'Nasi Goreng Tek-Tek',
    price: 22000,
    hp: 60,
    stamina: 80,
    speedBoostSec: 0,
    desc: '+60 HP & +80 stamina',
  },
  martabak: {
    id: 'martabak',
    name: 'Martabak Manis',
    price: 25000,
    hp: 80,
    stamina: 100,
    speedBoostSec: 0,
    desc: 'Penuh energi · +80 HP & stamina penuh',
  },
};

export const REPAIR_PRICE = 25000;
export const FUEL_PRICE = 15000;

export const GARAGE_VEHICLES = [
  {
    id: 'skutik_160',
    modelKey: 'maxi_scooter_sport',
    name: 'Skutik 160',
    price: 3000000,
    desc: 'Motor harian gesit, irit, dan lincah menyalip macet.',
  },
  {
    id: 'mpv_nusantara',
    modelKey: 'luxury_mpv',
    name: 'MPV Nusantara',
    price: 15000000,
    desc: 'Mobil keluarga nyaman dan tangguh keliling Costa Bay.',
  },
];

export const MISSION_REWARDS = {
  antar_pecel_lele: 150000,
  ojek_penumpang: 200000,
  narik_angkot: 250000,
  balap_pantai: 400000,
  antar_ikan: 500000,
  patroli_ronda: 180000,
};
