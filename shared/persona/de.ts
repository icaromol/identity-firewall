// Germany. Real towns with their postcode and region, common street names and a
// random house number: the address is credible but never tied to the made-up name.
// Adapted from Aliasfill's data/de.js (MIT).

import type { CountrySheet } from './sheet';

export const germany: CountrySheet = {
  country: 'Deutschland',
  names: {
    female: [
      'Emma',
      'Mia',
      'Hannah',
      'Sofia',
      'Lea',
      'Lena',
      'Anna',
      'Laura',
      'Julia',
      'Marie',
      'Lina',
      'Clara',
    ],
    male: [
      'Noah',
      'Ben',
      'Paul',
      'Leon',
      'Finn',
      'Elias',
      'Jonas',
      'Felix',
      'Lukas',
      'Maximilian',
      'Tim',
      'Jan',
    ],
    last: [
      'Müller',
      'Schmidt',
      'Schneider',
      'Fischer',
      'Weber',
      'Meyer',
      'Wagner',
      'Becker',
      'Schulz',
      'Hoffmann',
      'Koch',
      'Richter',
      'Bauer',
      'Klein',
      'Wolf',
      'Schröder',
      'Neumann',
      'Schwarz',
      'Zimmermann',
      'Yılmaz',
    ],
  },
  companySuffixes: ['GmbH', 'KG', '& Partner', 'UG'],
  streets: [
    'Hauptstraße',
    'Schulstraße',
    'Gartenstraße',
    'Bahnhofstraße',
    'Dorfstraße',
    'Bergstraße',
    'Birkenweg',
    'Lindenstraße',
    'Kirchstraße',
    'Waldstraße',
    'Ringstraße',
    'Am Markt',
  ],
  places: [
    {
      city: 'Freiburg im Breisgau',
      region: 'Baden-Württemberg',
      postcodes: ['79098', '79102', '79104'],
    },
    { city: 'Regensburg', region: 'Bayern', postcodes: ['93047', '93049', '93053'] },
    { city: 'Potsdam', region: 'Brandenburg', postcodes: ['14467', '14469', '14471'] },
    { city: 'Kassel', region: 'Hessen', postcodes: ['34117', '34119', '34121'] },
    { city: 'Lübeck', region: 'Schleswig-Holstein', postcodes: ['23552', '23554', '23558'] },
    { city: 'Münster', region: 'Nordrhein-Westfalen', postcodes: ['48143', '48145', '48147'] },
    { city: 'Leipzig', region: 'Sachsen', postcodes: ['04109', '04103', '04107'] },
    { city: 'Mainz', region: 'Rheinland-Pfalz', postcodes: ['55116', '55118', '55122'] },
    { city: 'Rostock', region: 'Mecklenburg-Vorpommern', postcodes: ['18055', '18057', '18059'] },
    { city: 'Hannover', region: 'Niedersachsen', postcodes: ['30159', '30161', '30163'] },
  ],
  maxHouseNumber: 150,
  phone: {
    reserved: true,
    // Bundesnetzagentur "Drama Numbers" (Rufnummern für Medienproduktionen), mobile
    // blocks made available by the network operators: 0171 39200 00 to 99 and
    // 0176 040690 00 to 99.
    source:
      'https://www.bundesnetzagentur.de/DE/Fachthemen/Telekommunikation/Nummerierung/DramaNumbers/artikel.html',
    generate(rand) {
      const national = rand.pick(['017139200', '0176040690']) + rand.digits(2);
      return `+49 ${national.slice(1, 4)} ${national.slice(4)}`;
    },
  },
};
