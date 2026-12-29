// The format of a country sheet for identities (personas): the made-up data one
// country's identities are drawn from. Adapted from the country sheets of Aliasfill
// (MIT, see THIRD_PARTY_NOTICES.md). A new country is a new sheet, listed in
// generator.ts.

/** Secure randomness handed to a sheet: crypto.getRandomValues only. */
export interface Rand {
  /** 0 to max - 1, every value equally likely. */
  integer(max: number): number;
  pick<T>(items: readonly T[]): T;
  digits(count: number): string;
}

export interface Place {
  city: string;
  region: string;
  /** Postcodes that really belong to the town. */
  postcodes: readonly string[];
  /** The telephone area code of the town, where numbers are drawn per area. */
  areaCode?: string;
  /** Where the street and the postcode belong together, the street comes from here. */
  street?: string;
  neighbourhood?: string;
}

export interface CountrySheet {
  /** The value filled into a country field. */
  country: string;
  /** Common given names and surnames, not tied to anyone in particular. */
  names: { female: readonly string[]; male: readonly string[]; last: readonly string[] };
  companySuffixes: readonly string[];
  streets: readonly string[];
  places: readonly Place[];
  /** House numbers are drawn from 1 to this. */
  maxHouseNumber: number;
  /** A national ID number that passes the country's check, for countries that have one. */
  nationalId?: (rand: Rand) => string;
  phone: {
    /** True when the numbers come from a range reserved for fiction. */
    reserved: boolean;
    /** Where the range is published. */
    source: string;
    generate(rand: Rand, place: Place): string;
  };
}
