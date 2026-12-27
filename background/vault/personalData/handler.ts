import type { Browser } from 'wxt/browser';
import type {
  DeleteCustomFieldMessage,
  DeleteCustomFieldResponse,
  GetPersonalDataMessage,
  GetPersonalDataResponse,
  SaveCustomFieldMessage,
  SaveCustomFieldResponse,
  SetPersonalDataMessage,
  SetPersonalDataResponse,
} from '../../../shared/messages';
import { assertExtensionPage } from '../../extensionPageGuard';
import { deleteCustomField, getPersonalData, saveCustomField, setPersonalData } from './storage';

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
