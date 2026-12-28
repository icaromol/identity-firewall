// Popup-side Pinia store for Phase 5 M1 -- the Personal Data screen.
// Unlike firewall.store.ts/privacyLedger.store.ts, this store has no
// active-tab/origin dependency at all: PersonalData is one single
// vault-wide blob (shared/vault-schema.ts), not scoped per site. Mirrors
// privacyLedger.store.ts's fetch-on-mount shape otherwise.
//
// GET_PERSONAL_DATA/SET_PERSONAL_DATA have both existed, fully working,
// since Phase 2 M6 -- this store is the first thing that ever calls them
// from the popup. Before this, "Real" had no data to ever return, since
// there was no UI to populate PersonalData at all.

import { defineStore } from 'pinia';
import { browser } from 'wxt/browser';
import type {
  CreatePersonaMessage,
  DeleteCustomFieldMessage,
  DeletePersonaMessage,
  GetPersonalDataMessage,
  GetPersonalDataResponse,
  MessageResponse,
  PersonaResponse,
  RegeneratePersonaMessage,
  RenamePersonaMessage,
  SaveCustomFieldMessage,
  SaveCustomFieldResponse,
  SetDefaultPersonaMessage,
  SetPersonalDataMessage,
  SetPersonalDataResponse,
} from '../shared/messages';
import type {
  CustomField,
  PersonaCountry,
  PersonalData,
  PersonalDataPatch,
} from '../shared/vault-schema';

export interface PersonalDataStoreState {
  data: PersonalData;
  status: 'idle' | 'loading' | 'loaded' | 'error';
  error: string | null;
  saving: boolean;
  saveError: string | null;
  // Confirms a save actually happened (a real M7 manual-verification
  // finding -- the form had no success feedback at all before this,
  // leaving "did that work?" as the only signal a click gave). Cleared at
  // the START of the next save attempt, not on a timer -- the next
  // attempt's own result (success or saveError) is what should replace it.
  justSaved: boolean;
  customFieldError: string | null;
  personaError: string | null;
}

export const usePersonalDataStore = defineStore('personalData', {
  state: (): PersonalDataStoreState => ({
    data: {},
    status: 'idle',
    error: null,
    saving: false,
    saveError: null,
    justSaved: false,
    customFieldError: null,
    personaError: null,
  }),
  actions: {
    async fetchPersonalData(): Promise<void> {
      this.status = 'loading';
      this.error = null;

      try {
        const message: GetPersonalDataMessage = { type: 'GET_PERSONAL_DATA', payload: {} };
        const response: MessageResponse<GetPersonalDataResponse> =
          await browser.runtime.sendMessage(message);

        if (response.ok) {
          this.data = response.data;
          this.status = 'loaded';
        } else {
          // Most commonly VAULT_LOCKED (readPersonalDataBlob's own guard) --
          // shown as a plain error string, same convention firewall.store.ts
          // already established for the identical underlying cause.
          this.error = response.error;
          this.status = 'error';
        }
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        this.status = 'error';
      }
    },

    // patch: only the fields actually changed -- SET_PERSONAL_DATA is
    // already patch-style server-side (a key omitted here leaves the
    // stored value untouched), so the caller can pass just what changed.
    async savePersonalData(patch: PersonalDataPatch): Promise<void> {
      this.saving = true;
      this.saveError = null;
      this.justSaved = false;

      try {
        const message: SetPersonalDataMessage = { type: 'SET_PERSONAL_DATA', payload: patch };
        const response: MessageResponse<SetPersonalDataResponse> =
          await browser.runtime.sendMessage(message);

        if (response.ok) {
          this.data = response.data;
          this.justSaved = true;
        } else {
          this.saveError = response.error;
        }
      } catch (err) {
        this.saveError = err instanceof Error ? err.message : String(err);
      } finally {
        this.saving = false;
      }
    },

    // Without an id, a new custom field is created. Returns whether it was saved.
    async saveCustomField(field: Omit<CustomField, 'id'> & { id?: string }): Promise<boolean> {
      const message: SaveCustomFieldMessage = { type: 'SAVE_CUSTOM_FIELD', payload: field };
      return this.changeCustomFields(message);
    },

    async deleteCustomField(id: string): Promise<boolean> {
      const message: DeleteCustomFieldMessage = { type: 'DELETE_CUSTOM_FIELD', payload: { id } };
      return this.changeCustomFields(message);
    },

    async changeCustomFields(
      message: SaveCustomFieldMessage | DeleteCustomFieldMessage,
    ): Promise<boolean> {
      this.customFieldError = null;
      try {
        const response: MessageResponse<SaveCustomFieldResponse> =
          await browser.runtime.sendMessage(message);
        if (response.ok) {
          this.data = response.data;
          return true;
        }
        this.customFieldError = response.error;
      } catch (err) {
        this.customFieldError = err instanceof Error ? err.message : String(err);
      }
      return false;
    },

    createPersona(name: string, country: PersonaCountry): Promise<boolean> {
      const message: CreatePersonaMessage = { type: 'CREATE_PERSONA', payload: { name, country } };
      return this.changePersonas(message);
    },

    renamePersona(id: string, name: string): Promise<boolean> {
      const message: RenamePersonaMessage = { type: 'RENAME_PERSONA', payload: { id, name } };
      return this.changePersonas(message);
    },

    regeneratePersona(id: string): Promise<boolean> {
      const message: RegeneratePersonaMessage = { type: 'REGENERATE_PERSONA', payload: { id } };
      return this.changePersonas(message);
    },

    deletePersona(id: string): Promise<boolean> {
      const message: DeletePersonaMessage = { type: 'DELETE_PERSONA', payload: { id } };
      return this.changePersonas(message);
    },

    // A null id: always ask which identity.
    setDefaultPersona(id: string | null): Promise<boolean> {
      const message: SetDefaultPersonaMessage = { type: 'SET_DEFAULT_PERSONA', payload: { id } };
      return this.changePersonas(message);
    },

    async changePersonas(
      message:
        | CreatePersonaMessage
        | RenamePersonaMessage
        | RegeneratePersonaMessage
        | DeletePersonaMessage
        | SetDefaultPersonaMessage,
    ): Promise<boolean> {
      this.personaError = null;
      try {
        const response: MessageResponse<PersonaResponse> =
          await browser.runtime.sendMessage(message);
        if (response.ok) {
          this.data = response.data;
          return true;
        }
        this.personaError = response.error;
      } catch (err) {
        this.personaError = err instanceof Error ? err.message : String(err);
      }
      return false;
    },
  },
});
