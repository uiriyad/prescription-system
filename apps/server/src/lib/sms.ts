/**
 * SMS sending. Plug a Bangladeshi gateway (e.g. SSL Wireless, Alpha SMS, BulkSMSBD) in `send`.
 * Until one is configured, messages are only logged.
 */
export interface SmsSender { send(phone: string, text: string): Promise<void> }

export const consoleSms: SmsSender = {
  async send(phone, text) { console.log(`[sms] ${phone}: ${text}`); },
};

export let sms: SmsSender = consoleSms;
export function setSmsSender(s: SmsSender) { sms = s; }
