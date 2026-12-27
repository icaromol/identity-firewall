// One icon per kind of profile field, shared by the popup and the Dashboard.
import {
  Briefcase,
  Building,
  Building2,
  Cake,
  Flag,
  Globe,
  Hash,
  IdCard,
  Mail,
  Map as MapIcon,
  MapPin,
  Phone,
  Tag,
  User,
  VenusAndMars,
} from '@lucide/vue';
import type { Component } from 'vue';
import type { PersonalDataFieldName } from '../../shared/vault-schema';

export const FIELD_ICONS: Record<PersonalDataFieldName, Component> = {
  firstName: User,
  lastName: User,
  birthDate: Cake,
  nationalId: IdCard,
  gender: VenusAndMars,
  email: Mail,
  phone: Phone,
  website: Globe,
  street: MapPin,
  number: Hash,
  complement: MapPin,
  city: Building2,
  state: MapIcon,
  postalCode: MapPin,
  country: Flag,
  company: Building,
  jobTitle: Briefcase,
};

export const CUSTOM_FIELD_ICON: Component = Tag;
