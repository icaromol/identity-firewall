import type { Browser } from 'wxt/browser';
import type {
  CreatePersonaMessage,
  DeleteCustomFieldMessage,
  DeleteCustomFieldResponse,
  DeletePersonaMessage,
  GetPersonalDataMessage,
  GetPersonalDataResponse,
  PersonaResponse,
  RegeneratePersonaMessage,
  RenamePersonaMessage,
  SaveCustomFieldMessage,
  SaveCustomFieldResponse,
  SetDefaultPersonaMessage,
  SetPersonalDataMessage,
  SetPersonalDataResponse,
} from '../../../shared/messages';
import { assertExtensionPage } from '../../extensionPageGuard';
import {
  createPersona,
  deletePersona,
  regeneratePersona,
  renamePersona,
  setDefaultPersona,
} from './personas';
import { deleteCustomField, getPersonalData, saveCustomField, setPersonalData } from './storage';

type Ctx = { sender: Browser.runtime.MessageSender };

export async function handleGetPersonalData(
  _message: GetPersonalDataMessage,
): Promise<GetPersonalDataResponse> {
  return getPersonalData();
}

export async function handleSetPersonalData(
  message: SetPersonalDataMessage,
): Promise<SetPersonalDataResponse> {
  return setPersonalData(message.payload);
}

export async function handleSaveCustomField(
  message: SaveCustomFieldMessage,
  ctx: { sender: Browser.runtime.MessageSender },
): Promise<SaveCustomFieldResponse> {
  assertExtensionPage(ctx.sender);
  return saveCustomField(message.payload);
}

export async function handleDeleteCustomField(
  message: DeleteCustomFieldMessage,
  ctx: { sender: Browser.runtime.MessageSender },
): Promise<DeleteCustomFieldResponse> {
  assertExtensionPage(ctx.sender);
  return deleteCustomField(message.payload.id);
}

export async function handleCreatePersona(
  message: CreatePersonaMessage,
  ctx: Ctx,
): Promise<PersonaResponse> {
  assertExtensionPage(ctx.sender);
  return createPersona(message.payload.name, message.payload.country);
}

export async function handleRenamePersona(
  message: RenamePersonaMessage,
  ctx: Ctx,
): Promise<PersonaResponse> {
  assertExtensionPage(ctx.sender);
  return renamePersona(message.payload.id, message.payload.name);
}

export async function handleRegeneratePersona(
  message: RegeneratePersonaMessage,
  ctx: Ctx,
): Promise<PersonaResponse> {
  assertExtensionPage(ctx.sender);
  return regeneratePersona(message.payload.id);
}

export async function handleDeletePersona(
  message: DeletePersonaMessage,
  ctx: Ctx,
): Promise<PersonaResponse> {
  assertExtensionPage(ctx.sender);
  return deletePersona(message.payload.id);
}

export async function handleSetDefaultPersona(
  message: SetDefaultPersonaMessage,
  ctx: Ctx,
): Promise<PersonaResponse> {
  assertExtensionPage(ctx.sender);
  return setDefaultPersona(message.payload.id);
}
