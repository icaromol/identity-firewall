// United Kingdom. Real towns with real full postcodes (postcodes.io, ONS Postcode
// Directory, fetched 2026-11-07) and their county, common street names and a random
// house number: the address is credible but never tied to the made-up name. Adapted
// from Aliasfill's data/gb.js (MIT).

import type { CountrySheet } from './sheet';

export const unitedKingdom: CountrySheet = {
  country: 'United Kingdom',
  names: {
    female: [
      'Olivia',
      'Amelia',
      'Isla',
      'Ava',
      'Freya',
      'Lily',
      'Grace',
      'Poppy',
      'Priya',
      'Aisha',
      'Emily',
      'Sophie',
    ],
    male: [
      'Oliver',
      'George',
      'Harry',
      'Noah',
      'Jack',
      'Leo',
      'Arthur',
      'Oscar',
      'Alfie',
      'Freddie',
      'Thomas',
      'Mohammed',
    ],
    last: [
      'Smith',
      'Jones',
      'Taylor',
      'Brown',
      'Williams',
      'Wilson',
      'Johnson',
      'Davies',
      'Patel',
      'Wright',
      'Robinson',
      'Thompson',
      'Evans',
      'Walker',
      'White',
      'Roberts',
      'Green',
      'Hall',
      'Wood',
      'Khan',
    ],
  },
  companySuffixes: ['Ltd', '& Co', 'Consulting Ltd', 'Group'],
  streets: [
    'High Street',
    'Station Road',
    'Church Lane',
    'Victoria Road',
    'Mill Lane',
    'Park Avenue',
    'The Crescent',
    "Queen's Road",
    'Manor Close',
    'Orchard Way',
    'Green Lane',
    'Kingsway',
  ],
  places: [
    {
      city: 'York',
      region: 'North Yorkshire',
      postcodes: ['YO1 6BZ', 'YO1 6HB', 'YO1 6JH', 'YO1 7LP', 'YO1 8AZ', 'YO1 9WZ'],
    },
    {
      city: 'Norwich',
      region: 'Norfolk',
      postcodes: ['NR1 2JX', 'NR1 2UF', 'NR1 3AD', 'NR1 4AU', 'NR1 4DD', 'NR1 4JR'],
    },
    {
      city: 'Exeter',
      region: 'Devon',
      postcodes: ['EX1 2TT', 'EX1 3DN', 'EX1 3FN', 'EX1 3NA', 'EX1 3NR', 'EX1 9SJ'],
    },
    {
      city: 'Carlisle',
      region: 'Cumbria',
      postcodes: ['CA1 2JN', 'CA1 3AT', 'CA1 3AZ', 'CA1 3BU', 'CA1 3EB', 'CA1 3HD'],
    },
    {
      city: 'Preston',
      region: 'Lancashire',
      postcodes: ['PR1 1QJ', 'PR1 4PQ', 'PR1 5LX', 'PR1 5NZ', 'PR1 5YS', 'PR1 7PX'],
    },
    {
      city: 'Maidstone',
      region: 'Kent',
      postcodes: ['ME14 1GY', 'ME14 3HS', 'ME14 3JN', 'ME14 4DP', 'ME14 4QD', 'ME14 5RH'],
    },
    {
      city: 'Swindon',
      region: 'Wiltshire',
      postcodes: ['SN1 2EU', 'SN1 3DF', 'SN1 3FJ', 'SN1 3LH', 'SN1 3RT', 'SN1 7BX'],
    },
    {
      city: 'Hexham',
      region: 'Northumberland',
      postcodes: ['NE46 1BS', 'NE46 1DE', 'NE46 1UG', 'NE46 2HA', 'NE46 3JB', 'NE46 4HJ'],
    },
    {
      city: 'Perth',
      region: 'Perth and Kinross',
      postcodes: ['PH1 1EX', 'PH1 1QT', 'PH1 1SG', 'PH1 3UX', 'PH1 3ZZ', 'PH1 5NA'],
    },
    {
      city: 'Bangor',
      region: 'Gwynedd',
      postcodes: ['LL57 1HE', 'LL57 2AL', 'LL57 2DW', 'LL57 2LH', 'LL57 2PH', 'LL57 4SA'],
    },
  ],
  maxHouseNumber: 150,
  phone: {
    reserved: true,
    // Ofcom, numbers reserved for drama purposes: 07700 900000 to 07700 900999.
    source: 'https://www.ofcom.org.uk/phones-and-broadband/phone-numbers/numbers-for-drama',
    generate(rand) {
      return `+44 7700 900${rand.digits(3)}`;
    },
  },
};
