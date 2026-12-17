export type Lang = "bn" | "en";
const dict = {
  title: { bn: "আমার প্রেসক্রিপশন", en: "My prescriptions" },
  phone: { bn: "মোবাইল নম্বর", en: "Mobile number" },
  sendCode: { bn: "কোড পাঠান", en: "Send code" },
  code: { bn: "SMS-এ আসা ৬ সংখ্যার কোড", en: "6-digit code from SMS" },
  login: { bn: "লগইন", en: "Log in" },
  loginHint: { bn: "যে নম্বর ডাক্তারকে দিয়েছেন সেই নম্বর দিন। সব ডাক্তারের প্রেসক্রিপশন এক জায়গায় দেখবেন।", en: "Use the number you gave your doctor. See every doctor's prescriptions in one place." },
  identity: { bn: "নিরাপত্তার জন্য রোগীর নাম ও জন্মসাল দিন", en: "For safety, enter the patient's name and birth year" },
  name: { bn: "নাম", en: "Name" },
  birthYear: { bn: "জন্মসাল", en: "Birth year" },
  dob: { bn: "জন্ম তারিখ", en: "Date of birth" },
  logout: { bn: "লগআউট", en: "Log out" },
  allergy: { bn: "এই ওষুধে অ্যালার্জি", en: "Allergic to" },
  noRx: { bn: "এখনো কোনো প্রেসক্রিপশন নেই", en: "No prescriptions yet" },
  showQr: { bn: "ডাক্তারকে দেখান (QR)", en: "Show to doctor (QR)" },
  qrHint: { bn: "নতুন ডাক্তার এই QR স্ক্যান করলে আপনার আগের সব প্রেসক্রিপশন দেখতে পারবেন। ৫ মিনিট পর বদলে যায়।", en: "A new doctor can scan this to see your past prescriptions. It changes every 5 minutes." },
  close: { bn: "বন্ধ করুন", en: "Close" },
  log: { bn: "কে আমার রেকর্ড দেখেছে", en: "Who viewed my records" },
  addMember: { bn: "+ পরিবারের সদস্য", en: "+ Family member" },
  save: { bn: "সেভ", en: "Save" },
  gender: { bn: "লিঙ্গ", en: "Gender" },
  male: { bn: "পুরুষ", en: "Male" }, female: { bn: "মহিলা", en: "Female" }, other: { bn: "অন্যান্য", en: "Other" },
  complaints: { bn: "সমস্যা", en: "Complaints" }, diagnosis: { bn: "রোগ নির্ণয়", en: "Diagnosis" },
  advice: { bn: "পরামর্শ", en: "Advice" }, tests: { bn: "পরীক্ষা", en: "Tests" }, followUp: { bn: "আবার দেখা করবেন", en: "Follow-up" },
  medicines: { bn: "ওষুধ", en: "Medicines" },
} as const;
export type Key = keyof typeof dict;
export const tr = (lang: Lang) => (k: Key) => dict[k][lang];
