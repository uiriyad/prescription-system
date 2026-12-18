/**
 * SMS sending through a Bangladeshi gateway (BulkSMSBD, SSL Wireless, Alpha SMS... all take an HTTP GET).
 * Set SMS_GATEWAY_URL with placeholders, for example:
 *   https://bulksmsbd.net/api/smsapi?api_key={key}&type=text&number={to}&senderid={sender}&message={text}
 * plus SMS_API_KEY and SMS_SENDER_ID. Until it is set, messages are only logged (the demo works this way).
 */
export interface SmsSender { send(phone: string, text: string): Promise<{ sent: boolean; detail?: string }> }

export const consoleSms: SmsSender = {
  async send(phone, text) { console.log(`[sms] ${phone}: ${text}`); return { sent: false, detail: "No SMS gateway set: logged only" }; },
};

export function httpGateway(urlTemplate: string, key: string, sender: string): SmsSender {
  return {
    async send(phone, text) {
      const to = phone.replace(/^\+/, "");
      const url = urlTemplate.replace("{key}", encodeURIComponent(key)).replace("{sender}", encodeURIComponent(sender))
        .replace("{to}", encodeURIComponent(to)).replace("{text}", encodeURIComponent(text));
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
        return { sent: res.ok, detail: res.ok ? undefined : `Gateway answered ${res.status}` };
      } catch (e) {
        return { sent: false, detail: `Gateway not reachable: ${(e as Error).message}` };
      }
    },
  };
}

export let sms: SmsSender = process.env.SMS_GATEWAY_URL
  ? httpGateway(process.env.SMS_GATEWAY_URL, process.env.SMS_API_KEY ?? "", process.env.SMS_SENDER_ID ?? "Pharmus")
  : consoleSms;
export function setSmsSender(s: SmsSender) { sms = s; }
