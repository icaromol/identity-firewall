// Content scripts share the runtime.onMessage channel with the popup and the
// Dashboard, but their sender URL is the web page's.

import { type Browser, browser } from 'wxt/browser';

export function assertExtensionPage(sender: Browser.runtime.MessageSender): void {
  if (!sender.url?.startsWith(browser.runtime.getURL('/'))) {
    throw new Error('NOT_ALLOWED');
  }
}
