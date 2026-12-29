// France. Real towns with their postcode and region, common street names and a random
// house number: the address is credible but never tied to the made-up name. Adapted
// from Aliasfill's data/fr.js (MIT).

import type { CountrySheet } from './sheet';

export const france: CountrySheet = {
  country: 'France',
  names: {
    female: [
      'Camille',
      'Léa',
      'Manon',
      'Chloé',
      'Inès',
      'Jade',
      'Louise',
      'Zoé',
      'Amina',
      'Juliette',
      'Emma',
      'Sarah',
    ],
    male: [
      'Lucas',
      'Hugo',
      'Théo',
      'Nathan',
      'Louis',
      'Gabriel',
      'Arthur',
      'Jules',
      'Yanis',
      'Sofiane',
      'Clément',
      'Antoine',
    ],
    last: [
      'Martin',
      'Bernard',
      'Dubois',
      'Thomas',
      'Robert',
      'Richard',
      'Petit',
      'Durand',
      'Leroy',
      'Moreau',
      'Simon',
      'Laurent',
      'Lefebvre',
      'Michel',
      'Garcia',
      'Fournier',
      'Girard',
      'Bonnet',
      'Mercier',
      'Benali',
    ],
  },
  companySuffixes: ['SARL', 'SAS', '& Associés', 'Conseil'],
  streets: [
    'rue des Tilleuls',
    'rue de la Fontaine',
    'avenue des Acacias',
    'rue du Moulin',
    'chemin des Vignes',
    'rue Victor-Hugo',
    'allée des Peupliers',
    'rue de l’Église',
    'boulevard Pasteur',
    'impasse des Lilas',
    'rue des Écoles',
    'place du Marché',
  ],
  places: [
    { city: 'Amiens', region: 'Hauts-de-France', postcodes: ['80000'] },
    { city: 'Albi', region: 'Occitanie', postcodes: ['81000'] },
    { city: 'Niort', region: 'Nouvelle-Aquitaine', postcodes: ['79000'] },
    { city: 'Auxerre', region: 'Bourgogne-Franche-Comté', postcodes: ['89000'] },
    { city: 'Quimper', region: 'Bretagne', postcodes: ['29000'] },
    { city: 'Orléans', region: 'Centre-Val de Loire', postcodes: ['45000'] },
    { city: 'Grenoble', region: 'Auvergne-Rhône-Alpes', postcodes: ['38000'] },
    { city: 'Versailles', region: 'Île-de-France', postcodes: ['78000'] },
    { city: 'Toulon', region: 'Provence-Alpes-Côte d’Azur', postcodes: ['83000'] },
    { city: 'Metz', region: 'Grand Est', postcodes: ['57000'] },
  ],
  maxHouseNumber: 150,
  phone: {
    reserved: true,
    // ARCEP decision 2025-2215, §2.5.12: the audiovisual block 06 39 98 00 00 to
    // 06 39 98 99 99.
    source: 'ARCEP decision 2025-2215, §2.5.12',
    generate(rand) {
      const digits = rand.digits(4);
      return `+33 6 39 98 ${digits.slice(0, 2)} ${digits.slice(2)}`;
    },
  },
};
