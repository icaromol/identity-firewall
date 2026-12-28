// Popup-side Pinia store for Phase 3 M4/M5 -- the Identity Firewall's
// approval UI. Mirrors session.store.ts/vault.store.ts's established
// conventions: Options-API defineStore, explicit message construction,
// MessageResponse<T> handling, refetch-on-mount rather than persisting
// across popup opens (a popup is destroyed and recreated every time, see
// session.store.ts's own header comment).
//
// This is the first store to need the ACTIVE TAB's origin rather than a
// session-wide list -- browser.tabs.query({active:true, currentWindow:true})
// is a new capability for the popup, used both to know which origin's
// pending request to show and which tab to relay AUTOFILL_FIELDS to.
//
// Decisions are keyed by getPendingKey (shared/fieldKey.ts) rather than fieldKey alone -- two different
// forms on the same page could otherwise both have, say, an "email" field
// and silently share one decision. The formIndex prefix is stripped again
// before a single form's decisions are sent in SUBMIT_FIELD_DECISIONS,
// which is already scoped to one formIndex per call.

import { defineStore } from 'pinia';
import { browser } from 'wxt/browser';
import { getFieldKey, getPendingKey } from '../shared/fieldKey';
import type {
  ClassifiedField,
  ClassifiedForm,
  FilledField,
  GetPendingRequestMessage,
  MessageResponse,
  PendingRequest,
  SetHighTrustOriginMessage,
  SetHighTrustOriginResponse,
  SubmitFieldDecisionsMessage,
  SubmitFieldDecisionsResponse,
} from '../shared/messages';
import { NO_PERSONA } from '../shared/messages';
import type { PersonaRef, PolicyAction, ResponseType } from '../shared/vault-schema';
import { resolveActiveTab } from './shared/activeTab';

// Inputs nobody types into, so there is nothing to fill by hand.
const NOT_TYPED_IN = new Set(['hidden', 'submit', 'button', 'reset', 'image']);

function customFieldIdsByKey(forms: ClassifiedForm[]): Record<string, string> {
  const ids: Record<string, string> = {};
  for (const form of forms) {
    form.fields.forEach((field, index) => {
      const key = getPendingKey(form.formIndex, getFieldKey(field, index));
      if (field.customField) ids[key] = field.customField.id;
    });
  }
  return ids;
}

export interface FirewallStoreState {
  origin: string | null;
  tabId: number | null;
  forms: ClassifiedForm[];
  autoFilled: FilledField[];
  // Keyed by getPendingKey, like resolvedActions and defaultActions.
  availableResponses: Record<string, ResponseType[]>;
  availableCustomResponses: Record<string, ResponseType[]>;
  // Phase 4 -- the Policy Engine's resolved action per field, computed
  // server-side by background/firewall/handler.ts's handleGetPendingRequest
  // using the exact same resolvePolicy logic the automatic path uses.
  resolvedActions: Record<string, PolicyAction>;
  defaultActions: Record<string, PolicyAction>;
  // Phase 4 M6 -- government/financial safe mode for THIS origin.
  isHighTrustOrigin: boolean;
  aliasReady: boolean;
  personas: PersonaRef[];
  // The identity of each field answered with ID, keyed by getPendingKey. The
  // popup shows one per form, so picking it sets every field of the form.
  personaIds: Record<string, string>;
  // Only the identities the user picked, which a refresh keeps.
  chosenPersonaIds: Record<string, string>;
  decisions: Record<string, ResponseType>; // keyed by getPendingKey()
  // Tracks which decisions THIS store auto-filled from resolvedActions,
  // as opposed to ones the user picked by hand -- a /code-review finding:
  // refreshing resolvedActions after an unrelated action (toggling safe
  // mode) must only overwrite what it previously auto-filled, never a
  // manual choice, or the user's own picks silently vanish.
  autoFilledKeys: Set<string>;
  status: 'idle' | 'loading' | 'loaded' | 'error';
  error: string | null;
  submittingFormIndex: number | null;
  // Keyed by formIndex, not a single shared field -- a /code-review
  // finding: a page can have more than one pending form, and a single
  // store-wide submitError would render the same error under every form's
  // card in the template even though only one of them actually failed.
  submitErrors: Record<number, string>;
  togglingHighTrust: boolean;
  highTrustError: string | null;
}

export const useFirewallStore = defineStore('firewall', {
  state: (): FirewallStoreState => ({
    origin: null,
    tabId: null,
    forms: [],
    autoFilled: [],
    availableResponses: {},
    availableCustomResponses: {},
    resolvedActions: {},
    defaultActions: {},
    isHighTrustOrigin: false,
    aliasReady: false,
    personas: [],
    personaIds: {},
    chosenPersonaIds: {},
    decisions: {},
    autoFilledKeys: new Set(),
    status: 'idle',
    error: null,
    submittingFormIndex: null,
    submitErrors: {},
    togglingHighTrust: false,
    highTrustError: null,
  }),
  actions: {
    // Applies a fresh GET_PENDING_REQUEST response to state. Only clears
    // decisions this store itself auto-filled last time it ran (tracked
    // in autoFilledKeys) before re-populating from the new
    // resolvedActions -- any decision the user picked by hand survives a
    // refresh triggered by something unrelated (e.g. toggling safe mode).
    applyPendingRequestData(data: PendingRequest): void {
      // A choice made for one custom field never carries over to another.
      const before = customFieldIdsByKey(this.forms);
      const after = customFieldIdsByKey(data.forms ?? []);
      for (const key of Object.keys(this.decisions)) {
        if (before[key] !== after[key]) delete this.decisions[key];
      }

      // `?? {}`/`?? false` defend against a response missing a field the
      // TS type promises is always present -- the message channel itself
      // is untyped JSON and the response side isn't Zod-validated the way
      // requests are (see stores/session.store.ts's own comment on this),
      // so a version-skew or malformed response degrades gracefully here
      // instead of throwing partway through and landing in the generic
      // catch-block error state.
      this.forms = data.forms ?? [];
      this.autoFilled = data.autoFilled ?? [];
      this.availableResponses = data.availableResponses ?? {};
      this.availableCustomResponses = data.availableCustomResponses ?? {};
      this.resolvedActions = data.resolvedActions ?? {};
      this.defaultActions = data.defaultActions ?? {};
      this.isHighTrustOrigin = data.isHighTrustOrigin ?? false;
      this.aliasReady = data.aliasReady ?? false;
      this.personas = data.personas ?? [];
      // An identity the user picked survives a refresh, while it still exists.
      for (const [key, id] of Object.entries(this.chosenPersonaIds)) {
        if (!this.personas.some((p) => p.id === id)) delete this.chosenPersonaIds[key];
      }
      this.personaIds = { ...(data.personaIds ?? {}), ...this.chosenPersonaIds };

      for (const key of this.autoFilledKeys) delete this.decisions[key];
      this.autoFilledKeys = new Set();

      // Pre-fill every field whose Policy Engine resolution is anything
      // but 'ask' -- "only asks what falls outside the rules"
      // (privacy-model.md).
      //
      // A field left at 'ask' starts on the default behaviour's answer
      // (ADR-027), which for a required field is never 'deny'. An optional
      // one with no answer still gets a starting selection rather than
      // a blank "Choose…" picker: 'deny' is the most privacy-preserving
      // response and is unconditionally present in every
      // responseAvailability.ts outcome, so defaulting to it here never
      // silently discloses anything -- the user still sees the picker and
      // must still click Submit, and can change the selection to anything
      // else availableResponses allows before doing so. This is a
      // presentational default only, not a Policy Engine decision: an
      // 'ask' field never auto-submits the way a resolved one effectively
      // does once every field on a form has a decision.
      //
      // Only applied when the field has no decision yet (`undefined`) --
      // a manual choice the user already made for a field that's STILL
      // 'ask' after a refresh (e.g. toggling safe mode) must survive
      // exactly like an auto-filled one does above, not get silently
      // reset back to 'deny'. setDecision() removes a key from
      // autoFilledKeys the moment the user picks anything by hand, so the
      // clearing loop above never wipes a manual choice out from under
      // this check.
      for (const form of this.forms) {
        form.fields.forEach((field, index) => {
          const key = getPendingKey(form.formIndex, getFieldKey(field, index));
          if (field.customField) {
            // Never resolved by a rule: it starts at Deny until the user
            // picks, or blank when the form requires it.
            if (this.decisions[key] === undefined && !field.apparentlyRequired) {
              this.decisions[key] = 'deny';
              this.autoFilledKeys.add(key);
            }
            return;
          }
          if (!field.fieldType) return;
          const resolved = this.resolvedActions[key];

          if (resolved && resolved !== 'ask') {
            this.decisions[key] = resolved;
            this.autoFilledKeys.add(key);
            return;
          }

          if (this.decisions[key] === undefined) {
            // The default behaviour only preselects; 'ask' leaves the picker blank.
            const preselected = this.defaultActions[key];
            if (preselected === 'ask') return;
            const options = this.availableResponses[key] ?? [];
            const choice = preselected && options.includes(preselected) ? preselected : 'deny';
            if (options.includes(choice)) {
              this.decisions[key] = choice;
              this.autoFilledKeys.add(key);
            }
          }
        });
      }
    },

    async fetchPendingRequest(): Promise<void> {
      this.status = 'loading';
      this.error = null;
      // A fresh mount (or a genuinely new active tab) has no manual
      // decisions worth preserving from a different origin's session --
      // cleared explicitly here, unlike applyPendingRequestData's own
      // narrower auto-filled-only clearing used for same-origin refreshes.
      this.decisions = {};
      this.personaIds = {};
      this.chosenPersonaIds = {};
      this.autoFilledKeys = new Set();

      try {
        const { tabId, origin } = await resolveActiveTab();
        this.tabId = tabId;
        this.origin = origin;

        const message: GetPendingRequestMessage = {
          type: 'GET_PENDING_REQUEST',
          payload: { origin: this.origin },
        };
        const response: MessageResponse<PendingRequest> =
          await browser.runtime.sendMessage(message);

        if (response.ok) {
          this.applyPendingRequestData(response.data);
          this.status = 'loaded';
        } else {
          this.error = response.error;
          this.status = 'error';
        }
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        this.status = 'error';
      }
    },

    // Government/financial safe mode (Phase 4 M6) -- marks/unmarks THIS
    // origin high-trust, then refreshes resolvedActions/decisions so the
    // effect (every field forced back to 'ask', overriding any stored
    // policy -- see resolvePolicy's own safe-mode-first ordering) is
    // visible immediately, without discarding any decision the user
    // already made by hand (applyPendingRequestData's own guarantee) or
    // re-querying the active tab a second time (tabId/origin don't change
    // just because safe mode toggled).
    async toggleHighTrust(): Promise<void> {
      if (this.origin === null || this.tabId === null || this.togglingHighTrust) return;

      this.togglingHighTrust = true;
      this.highTrustError = null;

      try {
        const setMessage: SetHighTrustOriginMessage = {
          type: 'SET_HIGH_TRUST_ORIGIN',
          payload: {
            origin: this.origin,
            tabId: this.tabId,
            isHighTrust: !this.isHighTrustOrigin,
          },
        };
        const setResponse: MessageResponse<SetHighTrustOriginResponse> =
          await browser.runtime.sendMessage(setMessage);
        if (!setResponse.ok) {
          this.highTrustError = setResponse.error;
          return;
        }

        const getMessage: GetPendingRequestMessage = {
          type: 'GET_PENDING_REQUEST',
          payload: { origin: this.origin },
        };
        const getResponse: MessageResponse<PendingRequest> =
          await browser.runtime.sendMessage(getMessage);
        if (getResponse.ok) {
          this.applyPendingRequestData(getResponse.data);
        } else {
          this.highTrustError = getResponse.error;
        }
      } catch (err) {
        this.highTrustError = err instanceof Error ? err.message : String(err);
      } finally {
        this.togglingHighTrust = false;
      }
    },

    // What the picker of one field offers; nothing for an unrecognised one.
    responsesFor(formIndex: number, field: ClassifiedField, index: number): ResponseType[] {
      const key = getPendingKey(formIndex, getFieldKey(field, index));
      if (field.customField) return this.availableCustomResponses[key] ?? [];
      return this.availableResponses[key] ?? [];
    },

    // The labels of the required fields Submit can never fill: ones not
    // recognised, and ones with nothing but Deny to answer with. A radio
    // group is listed once.
    fillByHand(form: ClassifiedForm): string[] {
      const radioGroups = new Set<string>();
      return form.fields.flatMap((field, index) => {
        if (!field.apparentlyRequired || (field.type && NOT_TYPED_IN.has(field.type))) return [];
        if (field.type === 'radio') {
          const group = field.name ?? field.label ?? String(index);
          if (radioGroups.has(group)) return [];
          radioGroups.add(group);
        }
        const options = this.responsesFor(form.formIndex, field, index);
        if (options.some((response) => response !== 'deny')) return [];
        return [field.label || field.name || field.id || '(no label)'];
      });
    },

    getDecision(formIndex: number, fieldKey: string): ResponseType | undefined {
      return this.decisions[getPendingKey(formIndex, fieldKey)];
    },

    // The identity of the form's fields answered with ID; '' while one has none
    // or they differ, so the user picks.
    formPersonaId(form: ClassifiedForm): string {
      const ids = new Set<string>();
      for (const [index, field] of form.fields.entries()) {
        const key = getPendingKey(form.formIndex, getFieldKey(field, index));
        if (this.decisions[key] === 'persona') ids.add(this.personaIds[key] ?? '');
      }
      const [only = ''] = ids;
      return ids.size === 1 ? only : '';
    },

    setFormPersona(form: ClassifiedForm, personaId: string): void {
      form.fields.forEach((field, index) => {
        const key = getPendingKey(form.formIndex, getFieldKey(field, index));
        this.personaIds[key] = personaId;
        this.chosenPersonaIds[key] = personaId;
      });
    },

    setDecision(formIndex: number, fieldKey: string, responseType: ResponseType): void {
      const key = getPendingKey(formIndex, fieldKey);
      const form = this.forms.find((f) => f.formIndex === formIndex);
      // One identity per form: a field switched to ID takes the form's.
      const formPersona = responseType === 'persona' && form ? this.formPersonaId(form) : '';
      if (formPersona) this.personaIds[key] = formPersona;
      this.decisions[key] = responseType;
      // A manual choice (including re-picking the same value a default
      // already selected) is no longer this store's own default -- without
      // this, a later refresh's autoFilledKeys-clearing loop in
      // applyPendingRequestData would wipe it out again, since it has no
      // way to tell "the user chose this" apart from "this store defaulted
      // it" once both are sitting in the same `decisions` map.
      this.autoFilledKeys.delete(key);
    },

    // A manual quick-action for the fields the Policy Engine itself left
    // as 'ask' -- most apparently-optional fields never reach here at all
    // (resolvePolicy already defaults an optional field with no explicit
    // rule to 'deny'), but an explicit stored rule can still leave one at
    // 'ask' on purpose, and this lets the user clear those in one click
    // rather than one at a time. Leaves required fields exactly as they
    // are -- only touches fields apparentlyRequired === false.
    // Returns how many fields it actually CHANGED, not how many it merely
    // iterated over -- a /code-review finding caught a first version that
    // counted every eligible field regardless of its existing value,
    // which would fire the popup's own confirming toast a second time on
    // a redundant re-click that changed nothing (every eligible field is
    // already 'deny' from the first click). Comparing against the
    // existing decision first is also why this doesn't just delegate to
    // setDecision() unconditionally.
    applyDenyOptional(): number {
      let count = 0;
      for (const form of this.forms) {
        form.fields.forEach((field, index) => {
          if ((!field.fieldType && !field.customField) || field.apparentlyRequired) return;
          const key = getPendingKey(form.formIndex, getFieldKey(field, index));
          if (this.decisions[key] !== 'deny') {
            this.setDecision(form.formIndex, getFieldKey(field, index), 'deny');
            count++;
          }
        });
      }
      return count;
    },

    // Returns whether it actually attempted the submission -- false for
    // the same reason applyDenyOptional() above now reports a count
    // rather than void: the early-return guard below (a stale formIndex,
    // e.g. after this.forms was reassigned by an unrelated refresh
    // in-flight at the same time) previously left submitErrors untouched,
    // which the popup's own toast wrapper read as "no error, so it must
    // have succeeded" for a call that never even ran (a /code-review
    // finding).
    async submitForm(formIndex: number): Promise<boolean> {
      const form = this.forms.find((f) => f.formIndex === formIndex);
      if (!form || this.origin === null || this.tabId === null) return false;

      delete this.submitErrors[formIndex];
      const formPersona = this.formPersonaId(form);
      const needsPersona = form.fields.some(
        (field, index) => this.getDecision(formIndex, getFieldKey(field, index)) === 'persona',
      );
      if (needsPersona && !formPersona) {
        this.submitErrors[formIndex] = NO_PERSONA;
        return false;
      }
      this.submittingFormIndex = formIndex;

      const decisions: Record<string, ResponseType> = {};
      const customFieldIds: Record<string, string> = {};
      const personaIds: Record<string, string> = {};
      form.fields.forEach((field, index) => {
        const key = getFieldKey(field, index);
        if (field.customField) customFieldIds[key] = field.customField.id;
        const decision = this.getDecision(formIndex, key);
        if (decision) decisions[key] = decision;
        if (decision === 'persona') personaIds[key] = formPersona;
      });

      const message: SubmitFieldDecisionsMessage = {
        type: 'SUBMIT_FIELD_DECISIONS',
        payload: {
          origin: this.origin,
          tabId: this.tabId,
          formIndex,
          decisions,
          customFieldIds,
          personaIds,
        },
      };

      try {
        const response: MessageResponse<SubmitFieldDecisionsResponse> =
          await browser.runtime.sendMessage(message);
        if (!response.ok) {
          this.submitErrors[formIndex] = response.error;
          return false;
        }
        const { aliasError, resolvedValues, changed } = response.data;
        if (changed) {
          const reload: MessageResponse<PendingRequest> = await browser.runtime.sendMessage({
            type: 'GET_PENDING_REQUEST',
            payload: { origin: this.origin },
          });
          if (reload.ok) this.applyPendingRequestData(reload.data);
          this.submitErrors[formIndex] =
            'A custom field changed since you chose. Nothing was filled: check the form and choose again.';
          return false;
        }
        const approved = Object.values(decisions).filter((decision) => decision !== 'deny');
        // The page wrote none of what was approved: success would be a lie.
        if (approved.length > 0 && Object.keys(resolvedValues).length === 0) {
          const othersApproved = approved.some((decision) => decision !== 'alias');
          let reason = 'Nothing was filled.';
          if (!aliasError || othersApproved) {
            reason =
              'Nothing was filled: the fields are hidden or covered, or the page changed. Reload the page and try again.';
          }
          this.submitErrors[formIndex] = aliasError ? `${aliasError} ${reason}` : reason;
          return false;
        }
        if (aliasError) {
          this.submitErrors[formIndex] = `${aliasError} The e-mail field was not filled.`;
        }
        return !aliasError;
      } catch (err) {
        this.submitErrors[formIndex] = err instanceof Error ? err.message : String(err);
        return false;
      } finally {
        this.submittingFormIndex = null;
      }
    },
  },
});
