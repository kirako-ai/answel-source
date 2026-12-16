import type { DemoLanguage } from "./appleDemoCatalog";

/** Fictional customers of the Apple Support demo desk (#417). Addresses use reserved domains. */
export type DemoContact = {
  key: string;
  name: string;
  email: string;
  language: DemoLanguage;
  city: string;
  country: string;
  countryCode: string;
  browser: string;
  os: string;
  device: string;
  mainDevice: string;
  osVersion: string;
  icloudPlan: string;
  applecare: boolean;
  customerSinceDays: number;
  lastSeenDays: number;
};

function emailLocalPart(key: string, name: string): string {
  const latin = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z ]/g, "")
    .trim();
  return /^[a-z]+( [a-z]+)+$/.test(latin) ? latin.replace(/ /g, ".") : key;
}

const c = (
  key: string,
  name: string,
  language: DemoLanguage,
  city: string,
  country: string,
  countryCode: string,
  mainDevice: string,
  icloudPlan: string,
  applecare: boolean,
  customerSinceDays: number,
  lastSeenDays: number,
  os = "iOS",
  osVersion = "iOS 26"
): DemoContact => ({
  key,
  name,
  email: `${emailLocalPart(key, name)}@example.${["com", "org", "net"][key.length % 3]}`,
  language,
  city,
  country,
  countryCode,
  browser: os === "macOS" ? "Safari" : "Mobile Safari",
  os,
  device: os === "macOS" ? "desktop" : "mobile",
  mainDevice,
  osVersion: os === "macOS" ? "macOS Tahoe" : osVersion,
  icloudPlan,
  applecare,
  customerSinceDays,
  lastSeenDays,
});

export const DEMO_CONTACTS: DemoContact[] = [
  c("emma", "Emma Clarke", "en", "London", "United Kingdom", "GB", "iPhone 16", "200 GB", true, 640, 1),
  c("jake", "Jake Morales", "en", "Austin", "United States", "US", "MacBook Air", "50 GB", false, 410, 2, "macOS"),
  c("priya", "Priya Nair", "en", "Toronto", "Canada", "CA", "iPad Air", "2 TB", true, 900, 0),
  c("liam", "Liam O'Connor", "en", "Dublin", "Ireland", "IE", "iPhone 15", "50 GB", false, 300, 3),
  c("olivia", "Olivia Brooks", "en", "Sydney", "Australia", "AU", "iPhone 16 Pro", "200 GB", true, 520, 4),
  c("noah", "Noah Kim", "en", "Seattle", "United States", "US", "MacBook Pro 14-inch", "2 TB", true, 780, 5, "macOS"),
  c("sophie", "Sophie Turner", "en", "Manchester", "United Kingdom", "GB", "iPhone 15 Pro", "5 GB", false, 200, 6),
  c("david", "David Chen", "en", "San Francisco", "United States", "US", "iPhone 17", "200 GB", true, 95, 1),
  c("aisha", "Aisha Rahman", "en", "Singapore", "Singapore", "SG", "iPad", "200 GB", false, 360, 7),
  c("mark", "Mark Evans", "en", "Chicago", "United States", "US", "iMac", "50 GB", false, 1100, 8, "macOS"),
  c("grace", "Grace Okafor", "en", "London", "United Kingdom", "GB", "iPhone 14", "50 GB", false, 700, 9),
  c("tom", "Tom Hughes", "en", "Leeds", "United Kingdom", "GB", "MacBook Air", "200 GB", false, 430, 0, "macOS"),
  c("maria", "Maria Santos", "en", "Lisbon", "Portugal", "PT", "iPhone 15", "50 GB", false, 250, 11),
  c("camille", "Camille Laurent", "fr", "Lyon", "France", "FR", "iPhone 16", "50 GB", true, 480, 0),
  c("thomas", "Thomas Bernard", "fr", "Paris", "France", "FR", "MacBook Air", "2 TB", true, 820, 4, "macOS"),
  c("lea", "Léa Moreau", "fr", "Bordeaux", "France", "FR", "Apple Watch Series 10", "200 GB", false, 150, 7),
  c("nicolas", "Nicolas Girard", "fr", "Montréal", "Canada", "CA", "MacBook Air", "200 GB", true, 560, 10, "macOS"),
  c("manon", "Manon Petit", "fr", "Bruxelles", "Belgium", "BE", "iPhone 14", "5 GB", false, 330, 15),
  c("carlos", "Carlos Fernández", "es", "Madrid", "Spain", "ES", "iPhone 15 Pro", "200 GB", true, 610, 0),
  c("lucia", "Lucía Romero", "es", "Barcelona", "Spain", "ES", "iPhone 16", "50 GB", false, 270, 9),
  c("diego", "Diego Herrera", "es", "Ciudad de México", "Mexico", "MX", "iPhone 13", "50 GB", false, 880, 13),
  c("valentina", "Valentina Rossi", "es", "Buenos Aires", "Argentina", "AR", "MacBook Pro 16-inch", "2 TB", true, 450, 19, "macOS"),
  c("jonas", "Jonas Weber", "de", "Berlin", "Germany", "DE", "iPhone 17 Pro", "200 GB", true, 120, 1),
  c("lena", "Lena Hoffmann", "de", "München", "Germany", "DE", "iPhone 14", "50 GB", false, 740, 6),
  c("felix", "Felix Becker", "de", "Wien", "Austria", "AT", "iPad Air", "5 GB", false, 390, 12),
  c("anna", "Anna Keller", "de", "Zürich", "Switzerland", "CH", "MacBook Air", "2 TB", true, 500, 17, "macOS"),
  c("yuki", "田中 結衣", "ja", "Tokyo", "Japan", "JP", "iPhone 16", "200 GB", true, 350, 1),
  c("kenji", "渡辺 健二", "ja", "Osaka", "Japan", "JP", "iPhone 15 Pro", "2 TB", true, 970, 0),
  c("haruka", "佐藤 遥", "ja", "Nagoya", "Japan", "JP", "iPad", "50 GB", false, 210, 8),
  c("ren", "伊藤 蓮", "ja", "Fukuoka", "Japan", "JP", "AirPods Pro", "5 GB", false, 180, 14),
];

export type DemoMessage = {
  /** v visitor, a team member, b AI agent */
  f: "v" | "a" | "b";
  /** Visitor and AI: in the conversation language. Team: in English, the team language. */
  t: string;
  /** Visitor: English version. Team: version sent to the visitor, when not English. */
  x?: string;
  /** AI: article keys used as sources */
  src?: string[];
  /** AI: the message hands the conversation to a human */
  handoff?: boolean;
};

export type DemoConversation = {
  id: string;
  contact: string;
  daysAgo: number;
  hour: number;
  channel?: "chat" | "email";
  subject?: string;
  status: "open" | "closed" | "snoozed";
  flow: "ai" | "handoff" | "human";
  handoffReason?: string;
  tags: string[];
  csat?: [number, string?];
  feedback?: "helpful" | "not_helpful";
  note?: string;
  messages: DemoMessage[];
};

const v = (t: string, x?: string): DemoMessage => ({ f: "v", t, x });
const a = (t: string, x?: string): DemoMessage => ({ f: "a", t, x });
const b = (t: string, src?: string[], handoff?: boolean): DemoMessage => ({
  f: "b",
  t,
  src,
  handoff,
});

export const DEMO_CONVERSATIONS: DemoConversation[] = [
  // ── English ──────────────────────────────────────────────────────────
  {
    id: "e1",
    contact: "emma",
    daysAgo: 1,
    hour: 9.2,
    status: "closed",
    flow: "ai",
    tags: ["iPhone", "iCloud"],
    csat: [5, "Fast and helpful"],
    feedback: "helpful",
    messages: [
      v("My iPhone says the storage is almost full but I only have a few apps. What can I do?"),
      b(
        "A good place to start is Settings > General > iPhone Storage. It shows what takes the most space and suggests quick wins, like offloading unused apps. Also check Recently Deleted in Photos: deleted photos stay there for 30 days and still count against your storage.",
        ["free-storage"]
      ),
      v("Recently Deleted was the problem, there were 14 GB in there. Thanks!"),
      b("Great, glad that freed the space. Is there anything else I can help with?"),
    ],
  },
  {
    id: "e2",
    contact: "jake",
    daysAgo: 2,
    hour: 14.4,
    status: "closed",
    flow: "ai",
    tags: ["Mac"],
    csat: [5],
    feedback: "helpful",
    messages: [
      v("How do I move everything from my old MacBook to the new one?"),
      b(
        "Use Migration Assistant. On the new Mac, open it from Utilities (it also opens during first setup), choose to transfer from a Mac, then pick your old MacBook and select what to copy. Keep both Macs plugged in and awake until it finishes.",
        ["migration-assistant"]
      ),
      v("Do I need a cable between them?"),
      b(
        "No, the same Wi-Fi network works. A cable is faster for a large library, so use one if you have a lot of photos and videos.",
        ["migration-assistant"]
      ),
    ],
  },
  {
    id: "e3",
    contact: "priya",
    daysAgo: 0,
    hour: 9.6,
    status: "open",
    flow: "handoff",
    handoffReason: "sensitive topic detected",
    tags: ["Billing", "iCloud", "Escalated"],
    note: "Duplicate charge confirmed in the billing tool: the first payment was retried after a failure. Refund submitted, waiting for the bank. @{owner} can you double check before I close it?",
    messages: [
      v("I was charged twice for iCloud+ 2 TB this month. I need a refund for one of them."),
      b(
        "Billing questions are best handled by a person, so I'm connecting you with our team. They will reply here shortly.",
        undefined,
        true
      ),
      a(
        "Hi Priya, I checked your account. The first payment failed and was retried, which created a second charge. I've submitted a refund for the duplicate, you will get an email with the decision within 48 hours."
      ),
      v("Thank you. How long until I see it on my card?"),
    ],
  },
  {
    id: "e4",
    contact: "liam",
    daysAgo: 3,
    hour: 11,
    status: "closed",
    flow: "human",
    tags: ["AirPods", "Repair"],
    csat: [4, "Replacement took a few days but all good"],
    messages: [
      v("The left AirPod Pro is much quieter than the right one since last week."),
      a(
        "Sorry about that, Liam. Let's start with a reset: put both AirPods in the case, close the lid for 30 seconds, forget them in Bluetooth settings, then hold the button on the back of the case for about 15 seconds until the light flashes amber then white."
      ),
      v("Did that, and I cleaned the mesh too. Still quiet."),
      a(
        "Thanks for trying. Could you send me the serial number so I can check your coverage? You can find it in Settings > Bluetooth, next to your AirPods."
      ),
      v("It's GX7K2LMN0C. Hope that works!"),
      a(
        "You are covered. I've booked a replacement of the left AirPod, it will ship to you with a prepaid return label. You will get a tracking number by email."
      ),
    ],
  },
  {
    id: "e5",
    contact: "olivia",
    daysAgo: 4,
    hour: 7.5,
    status: "closed",
    flow: "ai",
    tags: ["Apple Watch", "iPhone"],
    csat: [5, "Exactly what I needed"],
    feedback: "helpful",
    messages: [
      v("I'm getting a new iPhone. Can I pair my Apple Watch with it without losing my activity data?"),
      b(
        "Yes. Before you switch, make sure your watch is paired with your current iPhone and let it back up. Then set up the new iPhone, and when asked to restore the watch, choose the latest backup. Your activity data is restored with it.",
        ["apple-watch-pair"]
      ),
    ],
  },
  {
    id: "e6",
    contact: "noah",
    daysAgo: 5,
    hour: 15.1,
    status: "closed",
    flow: "human",
    tags: ["Mac", "Repair"],
    csat: [5, "Booked a repair the same day"],
    note: "Battery capacity at 76 percent in the diagnostic, so it is covered. @{owner} that is the third battery case this week, maybe worth a short help center article?",
    messages: [
      v("My MacBook Pro keeps shutting down at around 30 percent battery."),
      a("That sounds like a battery issue. How old is the Mac, and have you dropped it recently?"),
      v("About two years, no drops. I have AppleCare+ I think."),
      a(
        "I can confirm it: your AppleCare+ is active and covers battery service when the capacity is below 80 percent. I booked a diagnostic for tomorrow at 10:30 at the nearest store, please back up your Mac before you come."
      ),
      v("Perfect, thank you."),
    ],
  },
  {
    id: "e7",
    contact: "sophie",
    daysAgo: 6,
    hour: 18.3,
    status: "closed",
    flow: "ai",
    tags: ["Apple Account"],
    csat: [3, "Slow but I understand it's for security"],
    feedback: "helpful",
    messages: [
      v("I forgot my Apple Account password and I don't have my old phone anymore."),
      b(
        "If you have no trusted device, you can start account recovery. We verify that it is you, which can take a few days, and we will message you when it is ready. In the meantime, you can try Settings > your name > Sign-In & Security on any device that is still signed in.",
        ["reset-password", "two-factor"]
      ),
      v("Recovery says it will take 3 days. Is that normal?"),
      b(
        "Yes, that waiting period protects your account from someone else trying to take it over. You will receive a message on the phone number you gave when it is done.",
        ["reset-password"]
      ),
    ],
  },
  {
    id: "e8",
    contact: "david",
    daysAgo: 1,
    hour: 16.2,
    status: "closed",
    flow: "human",
    tags: ["iPhone", "Repair"],
    csat: [5, "Got a same-day appointment"],
    messages: [
      v("I dropped my iPhone 17 and the screen is cracked. Is that covered?"),
      a("Sorry to hear that, David. Do you have AppleCare+? I can check with your serial number."),
      v("Yes I bought it with the phone. Serial is DQ4X9H2PLM."),
      a(
        "Confirmed. Accidental damage is covered with a service fee for the screen. I booked you at the store near you tomorrow at 10:30. Please back up, turn off Find My and bring a photo ID."
      ),
      v("Great, thanks for the quick help!"),
    ],
  },
  {
    id: "e9",
    contact: "aisha",
    daysAgo: 7,
    hour: 12.5,
    status: "snoozed",
    flow: "human",
    tags: ["Apple Account"],
    messages: [
      v("My son cannot download apps with Family Sharing. It says he needs approval."),
      a(
        "That is Ask to Buy. As the family organizer, you get a notification on your device each time he requests an app. Could you check whether you received one in Settings > your name > Family Sharing?"
      ),
      v("I'm not sure, I'll look this evening and tell you."),
      a("No problem, I'll snooze this conversation until Thursday and come back to you then."),
    ],
  },
  {
    id: "e10",
    contact: "mark",
    daysAgo: 8,
    hour: 10.3,
    status: "closed",
    flow: "handoff",
    handoffReason: "customer requested human agent",
    tags: ["Mac", "Repair"],
    csat: [4],
    messages: [
      v("My iMac won't turn on at all. The screen stays black."),
      b(
        "Let's try the basics. Connect the power cable firmly, wait 10 minutes, and disconnect every accessory. Then hold the power button for 10 seconds and try again.",
        ["mac-wont-start"]
      ),
      v("Nothing after holding for 10 seconds. I'd like to speak to a person please."),
      b("Of course. I'm connecting you with a member of our team.", undefined, true),
      a(
        "Hi Mark, I'm sorry about the trouble. Since the basic steps did not help, I'd like to book a diagnosis. Is Saturday morning OK for you?"
      ),
      v("Yes, Saturday works."),
      a("Booked for Saturday at 10:00. Please back up first if the Mac ever starts. See you then."),
    ],
  },
  {
    id: "e11",
    contact: "grace",
    daysAgo: 9,
    hour: 20.1,
    status: "closed",
    flow: "ai",
    tags: ["Billing"],
    csat: [5],
    feedback: "helpful",
    messages: [
      v("How do I cancel my Apple TV+ subscription?"),
      b(
        "Open Settings, tap your name, then Subscriptions. Choose Apple TV+ and tap Cancel Subscription. You keep access until the end of the current billing period.",
        ["manage-subscriptions"]
      ),
    ],
  },
  {
    id: "e12",
    contact: "tom",
    daysAgo: 10,
    hour: 13.4,
    status: "closed",
    flow: "handoff",
    handoffReason: "low confidence",
    tags: ["Apple Account", "Feature request"],
    note: "Business question about federated sign-in. @{owner} can you forward this to the enterprise team?",
    messages: [
      v("Can we use Managed Apple Accounts with our own identity provider for our company devices?"),
      b(
        "I'm not sure I can answer this accurately. I'm bringing in someone from the team.",
        undefined,
        true
      ),
      a(
        "Hi Tom, yes, organizations can connect their identity provider to Managed Apple Accounts. I'm passing your request to our business team, who will email you with the steps for your setup."
      ),
    ],
  },
  {
    id: "e13",
    contact: "maria",
    daysAgo: 11,
    hour: 17.8,
    status: "closed",
    flow: "human",
    tags: ["Billing"],
    csat: [5, "Refunded within a day"],
    messages: [
      v("I bought an app by mistake last night. Can I get a refund?"),
      a(
        "Yes, you can ask for one from the Report a Problem page. To save you time, I've submitted the request for you. Which app was it?"
      ),
      v("It's a photo editor, 4.99."),
      a("Got it, the request is in. You will receive an email with the decision within 48 hours."),
    ],
  },
  {
    id: "e14",
    contact: "emma",
    daysAgo: 12,
    hour: 8.9,
    status: "closed",
    flow: "ai",
    tags: ["iCloud"],
    csat: [5, "Easy"],
    feedback: "helpful",
    messages: [
      v("How do I turn on iCloud Photos?"),
      b(
        "On iPhone or iPad, open Settings > your name > iCloud > Photos and turn on Sync this iPhone. On Mac, open Photos > Settings > iCloud. The first upload can take days if your library is large, so keep the device on Wi-Fi and charging.",
        ["icloud-photos"]
      ),
    ],
  },
  {
    id: "e15",
    contact: "jake",
    daysAgo: 13,
    hour: 19.2,
    channel: "email",
    subject: "Time Machine backup keeps failing",
    status: "closed",
    flow: "human",
    tags: ["Mac"],
    csat: [4],
    messages: [
      v(
        "Hello, my Time Machine backup has failed for three days with the message that the disk could not be mounted. The drive is a 1 TB external one I bought last year. I tried unplugging and plugging it back, no change. Any idea?"
      ),
      a(
        "Hello Jake, thanks for the details. Please open Disk Utility, select the external drive and run First Aid. If it reports errors it cannot repair, the drive may be failing. If First Aid succeeds, go to System Settings > General > Time Machine, remove the disk and add it again. Let us know how it goes and we will take it from there."
      ),
      v("First Aid fixed it and the backup is running again. Thank you!"),
      a("Great news. I'll close this, write back any time if it fails again."),
    ],
  },
  {
    id: "e16",
    contact: "priya",
    daysAgo: 14,
    hour: 11.7,
    status: "closed",
    flow: "ai",
    tags: ["iCloud"],
    csat: [4],
    feedback: "helpful",
    messages: [
      v("We are a family of five. Which iCloud+ plan should we pick?"),
      b(
        "For five people sharing photos and backups, 2 TB is the most common choice. You can use Family Sharing so everyone shares the same plan with private storage. If you mostly store photos, 200 GB may be enough at the start, and you can upgrade at any time.",
        ["icloud-plans", "family-sharing"]
      ),
    ],
  },
  {
    id: "e17",
    contact: "noah",
    daysAgo: 16,
    hour: 10.9,
    status: "closed",
    flow: "human",
    tags: ["iPad"],
    csat: [5],
    messages: [
      v("My iPad Air does not charge anymore. Cable and adapter are the original ones."),
      a("Let's check the port. Can you look inside with a flashlight? Lint is a common cause."),
      v("There is a lot of lint actually!"),
      a(
        "Gently remove it with a clean, dry, soft brush, never a metal tool. Then connect the cable again and give it 30 minutes."
      ),
      v("It's charging again. Thank you so much!"),
    ],
  },
  {
    id: "e18",
    contact: "david",
    daysAgo: 18,
    hour: 21.3,
    status: "closed",
    flow: "ai",
    tags: ["iPhone"],
    csat: [5],
    feedback: "helpful",
    messages: [
      v("I just got my new iPhone. What's the fastest way to set it up from the old one?"),
      b(
        "Turn on the new iPhone and place it near the old one. When Quick Start appears, tap Continue, scan the animation with the new iPhone and enter the old passcode. Choose Transfer from iPhone and keep both devices close and plugged in until it finishes.",
        ["set-up-iphone"]
      ),
    ],
  },
  {
    id: "e19",
    contact: "sophie",
    daysAgo: 20,
    hour: 7.7,
    status: "closed",
    flow: "handoff",
    handoffReason: "sensitive topic detected",
    tags: ["Billing", "Apple Account", "Escalated"],
    csat: [5, "You secured my account quickly, thank you"],
    note: "Three unknown subscriptions from the same seller, bought from a device that isn't hers. Password reset done, sessions signed out. Refund requests submitted for all three.",
    messages: [
      v("Someone used my card for subscriptions I don't recognize. There are three charges."),
      b(
        "I'm sorry to hear that. This needs a person to look at your account right now, so I'm connecting you with our team.",
        undefined,
        true
      ),
      a(
        "Hi Sophie, first let's secure your account. Please change your password in Settings > your name > Sign-In & Security, and confirm that two-factor authentication is on. I'll cancel the three subscriptions from my side and submit refund requests."
      ),
      v("Done, password changed and two-factor was already on."),
      a(
        "Thanks. The three subscriptions are canceled and the refund requests are in. I also signed out the unknown device from your account. You will receive an email for each refund decision."
      ),
    ],
  },
  {
    id: "e20",
    contact: "liam",
    daysAgo: 22,
    hour: 12.1,
    status: "closed",
    flow: "ai",
    tags: ["iPhone"],
    csat: [4],
    feedback: "helpful",
    messages: [
      v("Can Find My locate an iPhone that is switched off?"),
      b(
        "Find My can show the last known location of a device that is off or offline, and in some cases it can still be found when it is close to other devices that join the network. If it is lost, you can mark it as lost so it locks with a message on screen.",
        ["find-my"]
      ),
    ],
  },
  {
    id: "e21",
    contact: "olivia",
    daysAgo: 25,
    hour: 9.4,
    status: "closed",
    flow: "human",
    tags: ["Apple Watch", "Billing"],
    csat: [4],
    messages: [
      v("I sold my Apple Watch. Can I cancel AppleCare+ and get some money back?"),
      a(
        "Yes. AppleCare+ can be canceled at any time, and you get a prorated refund for the unused period. Please make sure the watch is unpaired from your account first."
      ),
      v("Already unpaired."),
      a("Perfect. I've started the cancellation, the refund will go to your original payment method."),
    ],
  },
  {
    id: "e22",
    contact: "mark",
    daysAgo: 27,
    hour: 16.6,
    status: "closed",
    flow: "ai",
    tags: ["iPad"],
    csat: [4],
    feedback: "helpful",
    messages: [
      v("My iPad is full. What can I delete without losing my photos?"),
      b(
        "Open Settings > General > iPad Storage to see what takes space. You can offload unused apps, which keeps their data, and turn on Optimize iPad Storage once your photos are in iCloud. Empty Recently Deleted in Photos to recover that space too.",
        ["free-storage", "icloud-photos"]
      ),
    ],
  },
  {
    id: "e23",
    contact: "tom",
    daysAgo: 0,
    hour: 8.5,
    status: "open",
    flow: "handoff",
    handoffReason: "customer requested human agent",
    tags: ["Mac", "Repair"],
    messages: [
      v("I've been waiting three days for an update on my MacBook repair. Can I speak to someone?"),
      b("Of course. I'm connecting you with a member of our team.", undefined, true),
    ],
  },
  // ── French ───────────────────────────────────────────────────────────
  {
    id: "f1",
    contact: "camille",
    daysAgo: 2,
    hour: 8.8,
    status: "closed",
    flow: "ai",
    tags: ["iPhone"],
    csat: [5, "Merci !"],
    feedback: "helpful",
    messages: [
      v("Mon iPhone ne se recharge plus, que faire ?", "My iPhone no longer charges, what should I do?"),
      b(
        "Essayez d'abord un autre câble et un autre adaptateur, puis regardez dans le port de charge : de la poussière peut s'y accumuler. Retirez-la délicatement avec une brosse douce et sèche, puis forcez le redémarrage de l'iPhone.",
        ["wont-charge"]
      ),
      v("Le câble était en cause, ça recharge. Merci !", "The cable was the problem, it charges. Thanks!"),
    ],
  },
  {
    id: "f2",
    contact: "thomas",
    daysAgo: 4,
    hour: 11.2,
    status: "closed",
    flow: "human",
    tags: ["Billing", "iCloud"],
    csat: [5, "Remboursé rapidement"],
    messages: [
      v(
        "J'ai été débité deux fois pour mon abonnement iCloud+ ce mois-ci.",
        "I was charged twice for my iCloud+ subscription this month."
      ),
      a(
        "Hello Thomas, I see the two charges. One of them is a duplicate. I've submitted a refund request and you will get an email within 48 hours.",
        "Bonjour Thomas, je vois bien les deux prélèvements. L'un d'eux est en double. J'ai envoyé une demande de remboursement, vous recevrez un e-mail sous 48 heures."
      ),
      v("Parfait, merci beaucoup.", "Perfect, thank you very much."),
    ],
  },
  {
    id: "f3",
    contact: "lea",
    daysAgo: 7,
    hour: 14.9,
    status: "closed",
    flow: "ai",
    tags: ["Apple Watch"],
    csat: [5],
    feedback: "helpful",
    messages: [
      v("Comment appairer ma nouvelle Apple Watch ?", "How do I pair my new Apple Watch?"),
      b(
        "Allumez la montre et approchez-la de votre iPhone. Quand l'écran d'appairage apparaît, touchez Continuer et cadrez l'animation de la montre avec l'appareil photo de l'iPhone. Choisissez ensuite de configurer une nouvelle montre ou de restaurer une sauvegarde.",
        ["apple-watch-pair"]
      ),
    ],
  },
  {
    id: "f4",
    contact: "nicolas",
    daysAgo: 10,
    hour: 13.1,
    status: "closed",
    flow: "human",
    tags: ["Mac", "Repair"],
    csat: [4],
    messages: [
      v(
        "Mon MacBook Air est tombé et l'écran est fissuré. C'est couvert par AppleCare+ ?",
        "My MacBook Air fell and the screen is cracked. Is it covered by AppleCare+?"
      ),
      a(
        "Yes, accidental damage is covered with a service fee. I've booked an appointment for you on Thursday at 14:00. Please back up your Mac and bring a photo ID.",
        "Oui, les dommages accidentels sont couverts moyennant des frais de service. Je vous ai réservé un rendez-vous jeudi à 14 h. Pensez à sauvegarder votre Mac et à apporter une pièce d'identité."
      ),
      v("Très bien, merci pour la rapidité.", "Very good, thanks for being so quick."),
    ],
  },
  {
    id: "f5",
    contact: "manon",
    daysAgo: 15,
    hour: 10.4,
    status: "closed",
    flow: "handoff",
    handoffReason: "sensitive topic detected",
    tags: ["Apple Account", "Escalated"],
    csat: [5],
    note: "Deletion request started after the customer confirmed a copy of the data. @{owner} FYI, logged for the privacy report.",
    messages: [
      v(
        "Je voudrais supprimer définitivement mon compte Apple.",
        "I would like to permanently delete my Apple Account."
      ),
      b(
        "C'est une demande sensible qui est irréversible. Je vous mets en relation avec un membre de l'équipe.",
        undefined,
        true
      ),
      a(
        "Hello Manon. Deleting an account is permanent: you lose access to purchases, iCloud data and subscriptions. Before we continue, please download a copy of your data from the privacy page. Do you want me to start the deletion request?",
        "Bonjour Manon. La suppression d'un compte est définitive : vous perdez l'accès à vos achats, à vos données iCloud et à vos abonnements. Avant de continuer, téléchargez une copie de vos données depuis la page de confidentialité. Voulez-vous que je lance la demande de suppression ?"
      ),
      v(
        "Oui, j'ai fait la copie. Lancez la demande, s'il vous plaît.",
        "Yes, I made the copy. Please start the request."
      ),
      a(
        "The request is started. It is processed within a few days and you will receive an email to confirm.",
        "La demande est lancée. Elle est traitée sous quelques jours et vous recevrez un e-mail de confirmation."
      ),
    ],
  },
  {
    id: "f6",
    contact: "camille",
    daysAgo: 0,
    hour: 10,
    status: "open",
    flow: "ai",
    tags: ["AirPods"],
    messages: [
      v("Mes AirPods ne se connectent plus à mon iPhone.", "My AirPods no longer connect to my iPhone."),
      b(
        "Rangez les deux AirPods dans le boîtier, fermez le couvercle pendant 30 secondes, puis rouvrez-le près de l'iPhone. Si l'écran de configuration n'apparaît pas, oubliez-les dans les réglages Bluetooth et maintenez le bouton au dos du boîtier environ 15 secondes.",
        ["reset-airpods", "pair-airpods"]
      ),
      v("J'ai essayé, toujours rien.", "I tried, still nothing."),
    ],
  },
  // ── Spanish ──────────────────────────────────────────────────────────
  {
    id: "s1",
    contact: "carlos",
    daysAgo: 3,
    hour: 9.9,
    status: "closed",
    flow: "ai",
    tags: ["iPhone"],
    csat: [5, "Muy claro, gracias"],
    feedback: "helpful",
    messages: [
      v(
        "¿Cómo configuro mi nuevo iPhone desde el antiguo?",
        "How do I set up my new iPhone from the old one?"
      ),
      b(
        "Enciende el iPhone nuevo y colócalo cerca del antiguo. Cuando aparezca Inicio rápido, toca Continuar, escanea la animación con el iPhone nuevo e introduce el código del antiguo. Elige Transferir desde iPhone y mantén ambos cerca y conectados a la corriente hasta que termine.",
        ["set-up-iphone"]
      ),
    ],
  },
  {
    id: "s2",
    contact: "lucia",
    daysAgo: 9,
    hour: 12.3,
    status: "closed",
    flow: "human",
    tags: ["Billing"],
    csat: [5],
    messages: [
      v(
        "Me han cobrado una suscripción que no reconozco.",
        "I've been charged for a subscription I don't recognize."
      ),
      a(
        "Hi Lucía, I can help you find it. Could you tell me the amount and the date of the charge?",
        "Hola Lucía, te ayudo a encontrarla. ¿Puedes decirme el importe y la fecha del cargo?"
      ),
      v("Son 9,99 euros, el día 3.", "It is 9.99 euros, on the 3rd."),
      a(
        "It is a free trial that turned into a paid subscription. I canceled it and requested a refund. You will get an email with the decision within 48 hours.",
        "Es una prueba gratuita que pasó a ser de pago. La he cancelado y he solicitado el reembolso. Recibirás un correo con la decisión en 48 horas."
      ),
      v("Muchas gracias.", "Thank you very much."),
    ],
  },
  {
    id: "s3",
    contact: "diego",
    daysAgo: 13,
    hour: 18.6,
    status: "closed",
    flow: "ai",
    tags: ["Apple Account"],
    csat: [4],
    feedback: "helpful",
    messages: [
      v(
        "No me llega el código de verificación al iniciar sesión en mi iPad.",
        "The verification code doesn't arrive when I sign in on my iPad."
      ),
      b(
        "El código aparece en tus otros dispositivos de confianza, no llega por mensaje. Mira la pantalla de tu iPhone o Mac. Si no tienes ninguno a mano, elige Recibir código por llamada o por mensaje de texto en la pantalla de inicio de sesión.",
        ["two-factor"]
      ),
    ],
  },
  {
    id: "s4",
    contact: "valentina",
    daysAgo: 19,
    hour: 15.2,
    status: "closed",
    flow: "human",
    tags: ["Mac", "Repair"],
    csat: [4],
    messages: [
      v(
        "Mi Mac no enciende después de una actualización.",
        "My Mac won't turn on after an update."
      ),
      a(
        "Let's try the startup options: hold the power button for about 10 seconds until you see the options screen, then open Disk Utility and run First Aid.",
        "Probemos las opciones de arranque: mantén pulsado el botón de encendido unos 10 segundos hasta ver la pantalla de opciones, abre Utilidad de Discos y ejecuta Primeros auxilios."
      ),
      v("Funcionó, ya arranca. Gracias.", "It worked, it starts now. Thanks."),
      a(
        "Glad to hear it. I recommend a Time Machine backup soon. Write to us if it happens again.",
        "Me alegro. Te recomiendo hacer pronto una copia con Time Machine. Escríbenos si vuelve a ocurrir."
      ),
    ],
  },
  {
    id: "s5",
    contact: "carlos",
    daysAgo: 0,
    hour: 7.8,
    status: "open",
    flow: "handoff",
    handoffReason: "sensitive topic detected",
    tags: ["Apple Account", "Escalated"],
    messages: [
      v(
        "Perdí mi teléfono y no puedo entrar en mi cuenta. ¿Pueden ayudarme a recuperarla?",
        "I lost my phone and can't sign in to my account. Can you help me recover it?"
      ),
      b(
        "Entiendo, esto requiere que lo revise una persona. Te paso con un miembro del equipo.",
        undefined,
        true
      ),
      a(
        "Hi Carlos, sorry about your phone. I can start account recovery now. It takes a few days for security reasons. Meanwhile, I recommend marking the phone as lost from another device with Find My.",
        "Hola Carlos, siento lo de tu teléfono. Puedo iniciar ahora la recuperación de la cuenta. Tarda unos días por motivos de seguridad. Mientras tanto, te recomiendo marcar el teléfono como perdido desde otro dispositivo con Buscar."
      ),
    ],
  },
  // ── German ───────────────────────────────────────────────────────────
  {
    id: "d1",
    contact: "jonas",
    daysAgo: 2,
    hour: 8.1,
    status: "closed",
    flow: "ai",
    tags: ["Apple Account"],
    csat: [5],
    feedback: "helpful",
    messages: [
      v(
        "Wie aktiviere ich die Zwei-Faktor-Authentifizierung?",
        "How do I turn on two-factor authentication?"
      ),
      b(
        "Öffnen Sie Einstellungen, tippen Sie auf Ihren Namen und dann auf Anmeldung und Sicherheit. Tippen Sie auf Zwei-Faktor-Authentifizierung, dann auf Fortfahren, und bestätigen Sie eine vertrauenswürdige Telefonnummer.",
        ["two-factor"]
      ),
    ],
  },
  {
    id: "d2",
    contact: "lena",
    daysAgo: 6,
    hour: 14.2,
    status: "closed",
    flow: "human",
    tags: ["iPhone", "Repair"],
    csat: [3, "Nicht abgedeckt, aber freundlich"],
    messages: [
      v(
        "Mein iPhone ist ins Wasser gefallen und lädt nicht mehr.",
        "My iPhone fell into water and no longer charges."
      ),
      a(
        "Sorry to hear that, Lena. Please unplug the cable and do not try to charge it. Leave it to dry in a ventilated place, not in rice and not with a hair dryer, and try again in a day.",
        "Das tut mir leid, Lena. Bitte ziehen Sie das Kabel ab und laden Sie das Gerät nicht. Lassen Sie es an einem gut belüfteten Ort trocknen, nicht in Reis und nicht mit einem Föhn, und versuchen Sie es in einem Tag erneut."
      ),
      v(
        "Nach einem Tag lädt es immer noch nicht. Ist das ein Garantiefall?",
        "After a day it still doesn't charge. Is it covered by warranty?"
      ),
      a(
        "Unfortunately, liquid damage is not covered by the standard warranty. I can book a diagnosis so we can tell you what a repair would cost.",
        "Leider sind Flüssigkeitsschäden nicht von der Standardgarantie abgedeckt. Ich kann eine Diagnose buchen, damit wir Ihnen die Reparaturkosten nennen können."
      ),
      v("Ja, bitte buchen Sie die Diagnose.", "Yes, please book the diagnosis."),
    ],
  },
  {
    id: "d3",
    contact: "felix",
    daysAgo: 12,
    hour: 19.5,
    status: "closed",
    flow: "ai",
    tags: ["iCloud"],
    csat: [4],
    feedback: "helpful",
    messages: [
      v(
        "Mein iCloud-Speicher ist voll. Wie kann ich mehr Speicher kaufen?",
        "My iCloud storage is full. How can I buy more storage?"
      ),
      b(
        "Öffnen Sie Einstellungen > Ihr Name > iCloud > Accountspeicher verwalten > Speicherplan ändern. Zur Auswahl stehen 50 GB, 200 GB, 2 TB und größere Tarife. Der neue Speicher steht sofort zur Verfügung.",
        ["icloud-plans", "icloud-full"]
      ),
    ],
  },
  {
    id: "d4",
    contact: "anna",
    daysAgo: 17,
    hour: 9.8,
    channel: "email",
    subject: "Rückerstattung für eine App",
    status: "closed",
    flow: "human",
    tags: ["Billing"],
    csat: [5],
    messages: [
      v(
        "Guten Tag, ich habe versehentlich eine App für 12,99 Franken gekauft, die auf meinem Gerät nicht funktioniert. Kann ich das Geld zurückbekommen?",
        "Hello, I accidentally bought an app for 12.99 francs that doesn't work on my device. Can I get my money back?"
      ),
      a(
        "Hello Anna, yes. I've submitted a refund request for this purchase. You will receive an email with the decision within 48 hours, and an approved refund goes back to your original payment method.",
        "Guten Tag Frau Keller, ja. Ich habe eine Rückerstattung für diesen Kauf beantragt. Sie erhalten innerhalb von 48 Stunden eine E-Mail mit der Entscheidung, und eine genehmigte Erstattung geht an Ihre ursprüngliche Zahlungsmethode zurück."
      ),
      v("Vielen Dank für die schnelle Hilfe.", "Thank you for the quick help."),
    ],
  },
  {
    id: "d5",
    contact: "jonas",
    daysAgo: 1,
    hour: 13,
    status: "closed",
    flow: "ai",
    tags: ["Apple Account"],
    csat: [5],
    feedback: "helpful",
    messages: [
      v("Wie richte ich die Familienfreigabe ein?", "How do I set up Family Sharing?"),
      b(
        "Öffnen Sie Einstellungen, tippen Sie auf Ihren Namen und dann auf Familienfreigabe. Tippen Sie auf Familie einrichten und laden Sie Personen per Nachricht oder E-Mail ein. Bis zu sechs Personen können teilnehmen.",
        ["family-sharing"]
      ),
    ],
  },
  // ── Japanese ─────────────────────────────────────────────────────────
  {
    id: "j1",
    contact: "yuki",
    daysAgo: 1,
    hour: 2.5,
    status: "closed",
    flow: "ai",
    tags: ["iPhone"],
    csat: [5, "とても分かりやすかったです"],
    feedback: "helpful",
    messages: [
      v("iPhoneが固まって動きません。どうすればいいですか？", "My iPhone is frozen and doesn't respond. What should I do?"),
      b(
        "強制再起動をお試しください。音量を上げるボタンを押してすぐ離し、次に音量を下げるボタンを押してすぐ離します。その後、Appleロゴが表示されるまでサイドボタンを押し続けてください。データは消去されません。",
        ["force-restart"]
      ),
      v("直りました。ありがとうございます！", "It's fixed. Thank you!"),
    ],
  },
  {
    id: "j2",
    contact: "kenji",
    daysAgo: 5,
    hour: 3.4,
    status: "closed",
    flow: "human",
    tags: ["Repair"],
    csat: [5],
    messages: [
      v("AppleCare+の保証内容を教えてください。", "Please tell me what AppleCare+ covers."),
      a(
        "Of course. AppleCare+ covers hardware defects, battery service when the capacity falls below 80 percent, and accidental damage with a service fee. It also includes priority access to support.",
        "もちろんです。AppleCare+では、ハードウェアの不具合、バッテリー容量が80％を下回った場合のバッテリー交換サービス、そしてサービス料金をお支払いいただくことで偶発的な損傷が対象になります。サポートへの優先アクセスも含まれます。"
      ),
      v("紛失は対象ですか？", "Is loss covered?"),
      a(
        "Loss and theft are covered only by plans that include them. Your plan covers the items I listed. If you would like, I can check the options available for your device.",
        "紛失と盗難は、それらを含むプランの場合のみ対象です。お客様のプランは先ほどお伝えした内容が対象です。ご希望であれば、お使いのデバイスで利用できるオプションを確認します。"
      ),
      v("ありがとうございます、よく分かりました。", "Thank you, I understand."),
    ],
  },
  {
    id: "j3",
    contact: "haruka",
    daysAgo: 8,
    hour: 4.1,
    status: "closed",
    flow: "ai",
    tags: ["iCloud"],
    csat: [4],
    feedback: "helpful",
    messages: [
      v("iCloudのストレージがいっぱいです。", "My iCloud storage is full."),
      b(
        "「設定」>「ユーザ名」>「iCloud」を開くと、写真やバックアップなど、容量を使っている項目を確認できます。使っていない端末のバックアップを削除する、写真アプリの「最近削除した項目」を空にするなどで空き容量を増やせます。容量が足りない場合は、iCloud+プランへのアップグレードもご利用いただけます。",
        ["icloud-full", "icloud-plans"]
      ),
    ],
  },
  {
    id: "j4",
    contact: "ren",
    daysAgo: 14,
    hour: 5.2,
    status: "closed",
    flow: "human",
    tags: ["AirPods", "Repair"],
    csat: [4, "交換に数日かかりましたが問題なしです"],
    messages: [
      v("AirPodsの片方から音が出ません。", "One of my AirPods produces no sound."),
      a(
        "Sorry about that. Please reset your AirPods: close the case for 30 seconds, forget them in Bluetooth settings, then hold the button on the back of the case for about 15 seconds.",
        "ご不便をおかけしています。AirPodsをリセットしてください。ケースを30秒間閉じ、Bluetooth設定で「このデバイスを削除」を選び、ケース背面のボタンを約15秒押し続けてください。"
      ),
      v("試しましたが、やはり音が出ません。", "I tried it, but there is still no sound."),
      a(
        "Thank you. I'll arrange a replacement of the earbud. You will get a shipping notice by email.",
        "ありがとうございます。イヤホン片側の交換を手配します。発送のお知らせはメールでお送りします。"
      ),
    ],
  },
  {
    id: "j5",
    contact: "yuki",
    daysAgo: 21,
    hour: 1.9,
    status: "closed",
    flow: "ai",
    tags: ["Apple Account"],
    csat: [5],
    feedback: "helpful",
    messages: [
      v("Apple Accountのパスワードを忘れました。", "I forgot my Apple Account password."),
      b(
        "信頼できるデバイスで、「設定」>「ユーザ名」>「サインインとセキュリティ」>「パスワードを変更」を開いてください。信頼できるデバイスがない場合は、アカウント復旧を開始できます。セキュリティのため、完了までに数日かかることがあります。",
        ["reset-password"]
      ),
    ],
  },
  {
    id: "j6",
    contact: "kenji",
    daysAgo: 0,
    hour: 6.5,
    status: "open",
    flow: "handoff",
    handoffReason: "sensitive topic detected",
    tags: ["Billing", "Escalated"],
    messages: [
      v("身に覚えのない請求があります。返金を依頼したいのですが。", "I have a charge I don't recognize. I'd like to request a refund."),
      b(
        "ご不安な思いをさせてしまい申し訳ありません。請求に関するご相談は担当者がご対応しますので、チームにおつなぎします。",
        undefined,
        true
      ),
    ],
  },
];

export type DemoTicketComment = {
  by: "a" | "v" | "s";
  internal?: boolean;
  text: string;
  hoursAfter: number;
};

export type DemoTicket = {
  conversation?: string;
  contact: string;
  subject: string;
  description: string;
  status: "submitted" | "in_progress" | "waiting_on_customer" | "resolved";
  priority: "low" | "normal" | "high" | "urgent";
  daysAgo: number;
  assigned: boolean;
  summary?: string;
  form?: { product: string; serial?: string; applecare?: string };
  comments: DemoTicketComment[];
};

export const DEMO_TICKETS: DemoTicket[] = [
  {
    conversation: "e3",
    contact: "priya",
    subject: "Duplicate iCloud+ charge, refund requested",
    description: "Charged twice for iCloud+ 2 TB this month after a failed payment was retried.",
    status: "in_progress",
    priority: "high",
    daysAgo: 0,
    assigned: true,
    comments: [
      { by: "a", internal: true, text: "Confirmed in the billing tool: payment 1 failed, retry went through, original also captured. Refund submitted.", hoursAfter: 1 },
      { by: "a", text: "Hi Priya, the refund for the duplicate charge is submitted. Banks usually show it within 3 to 5 business days.", hoursAfter: 1.5 },
    ],
  },
  {
    conversation: "e4",
    contact: "liam",
    subject: "AirPods Pro: left earbud quieter than the right",
    description: "Left earbud volume is much lower since last week. Reset and cleaning did not help.",
    status: "resolved",
    priority: "normal",
    daysAgo: 3,
    assigned: true,
    summary: "Left earbud replaced under warranty. Prepaid return label sent.",
    form: { product: "AirPods", serial: "GX7K2LMN0C", applecare: "No" },
    comments: [
      { by: "a", internal: true, text: "Covered by the one-year limited warranty. Replacement of the left earbud approved.", hoursAfter: 2 },
      { by: "a", text: "Your replacement left AirPod is on its way with a prepaid return label for the old one.", hoursAfter: 3 },
      { by: "v", text: "Received it today, works perfectly. Thank you!", hoursAfter: 96 },
    ],
  },
  {
    conversation: "e6",
    contact: "noah",
    subject: "MacBook Pro shuts down at 30% battery",
    description: "Unexpected shutdowns around 30 percent. Two years old, AppleCare+ active.",
    status: "in_progress",
    priority: "normal",
    daysAgo: 5,
    assigned: true,
    form: { product: "Mac", serial: "C02XK3PQMD6T", applecare: "Yes" },
    comments: [
      { by: "a", text: "Your diagnostic is booked for tomorrow at 10:30. Please back up your Mac first.", hoursAfter: 1 },
      { by: "a", internal: true, text: "Battery cycle count 1,100 and capacity at 76 percent. Battery service is covered.", hoursAfter: 28 },
      { by: "a", text: "The diagnosis confirms a worn battery. We replace it under AppleCare+ and keep your Mac for one day.", hoursAfter: 30 },
    ],
  },
  {
    conversation: "e8",
    contact: "david",
    subject: "iPhone 17 cracked screen (accidental damage)",
    description: "Dropped the phone, front glass cracked. AppleCare+ active.",
    status: "in_progress",
    priority: "high",
    daysAgo: 1,
    assigned: true,
    form: { product: "iPhone", serial: "DQ4X9H2PLM", applecare: "Yes" },
    comments: [
      { by: "a", text: "Appointment confirmed tomorrow at 10:30. Please bring a photo ID.", hoursAfter: 1 },
    ],
  },
  {
    conversation: "e19",
    contact: "sophie",
    subject: "Unrecognized subscription charges",
    description: "Three charges for subscriptions that she did not start.",
    status: "in_progress",
    priority: "urgent",
    daysAgo: 20,
    assigned: true,
    comments: [
      { by: "a", internal: true, text: "Account secured, unknown device signed out. Waiting on the three refund decisions.", hoursAfter: 2 },
      { by: "a", text: "Two of the three refunds are approved. The last decision is expected within 48 hours.", hoursAfter: 50 },
      { by: "v", text: "Thank you, I received two emails already.", hoursAfter: 55 },
    ],
  },
  {
    conversation: "d2",
    contact: "lena",
    subject: "iPhone 14 does not charge after water exposure",
    description: "The phone fell into water and no longer charges after drying for a day.",
    status: "resolved",
    priority: "low",
    daysAgo: 6,
    assigned: true,
    summary: "Liquid damage is not covered. Diagnosis done, paid battery and connector repair accepted.",
    form: { product: "iPhone", applecare: "No" },
    comments: [
      { by: "a", text: "Your diagnosis is booked. A repair would cost a fixed price, which we confirm before we start.", hoursAfter: 2 },
      { by: "a", internal: true, text: "Quote accepted by phone. Repair done, tested OK.", hoursAfter: 52 },
    ],
  },
  {
    conversation: "s4",
    contact: "valentina",
    subject: "MacBook Pro does not start after an update",
    description: "Black screen after a macOS update. Fixed with First Aid in recovery.",
    status: "waiting_on_customer",
    priority: "normal",
    daysAgo: 19,
    assigned: true,
    form: { product: "Mac", applecare: "Yes" },
    comments: [
      { by: "a", text: "Could you send us the result of a Time Machine check so we know your files are safe?", hoursAfter: 3 },
    ],
  },
  {
    conversation: "j6",
    contact: "kenji",
    subject: "Unrecognized charge, refund request",
    description: "Customer does not recognize a charge and asks for a refund.",
    status: "submitted",
    priority: "high",
    daysAgo: 0,
    assigned: false,
    comments: [],
  },
  {
    conversation: "f2",
    contact: "thomas",
    subject: "Double charge for iCloud+",
    description: "Two charges for the same month.",
    status: "resolved",
    priority: "normal",
    daysAgo: 4,
    assigned: true,
    summary: "Duplicate charge refunded.",
    comments: [
      { by: "a", internal: true, text: "Duplicate confirmed. Refund approved.", hoursAfter: 1 },
      { by: "a", text: "Your refund is approved and on its way to your card.", hoursAfter: 26 },
    ],
  },
  {
    conversation: "f4",
    contact: "nicolas",
    subject: "MacBook Air screen repair under AppleCare+",
    description: "Cracked screen after a fall. AppleCare+ active.",
    status: "in_progress",
    priority: "normal",
    daysAgo: 10,
    assigned: true,
    form: { product: "Mac", applecare: "Yes" },
    comments: [
      { by: "a", text: "Your repair is in progress. We will message you when it is ready for pickup.", hoursAfter: 52 },
    ],
  },
  {
    conversation: "j4",
    contact: "ren",
    subject: "AirPods Pro earbud replacement",
    description: "One earbud has no sound after a reset.",
    status: "resolved",
    priority: "normal",
    daysAgo: 14,
    assigned: true,
    summary: "Earbud replaced and shipped.",
    form: { product: "AirPods", applecare: "No" },
    comments: [
      { by: "a", text: "We shipped your replacement earbud. The tracking number is in your email.", hoursAfter: 24 },
      { by: "v", text: "届きました。ありがとうございます。", hoursAfter: 120 },
    ],
  },
  {
    conversation: "e23",
    contact: "tom",
    subject: "MacBook repair status",
    description: "No update for three days after the repair was started.",
    status: "submitted",
    priority: "normal",
    daysAgo: 0,
    assigned: false,
    comments: [],
  },
  {
    contact: "emma",
    subject: "Photos stop uploading to iCloud",
    description: "iCloud Photos has been stuck on Uploading 3,412 items for days.",
    status: "waiting_on_customer",
    priority: "normal",
    daysAgo: 2,
    assigned: true,
    comments: [
      { by: "a", text: "Could you keep the iPhone on Wi-Fi and charging overnight, and tell us if the count goes down tomorrow?", hoursAfter: 2 },
    ],
  },
  {
    conversation: "e10",
    contact: "mark",
    subject: "iMac will not turn on",
    description: "Black screen, no sound, no light. Basic steps did not help.",
    status: "resolved",
    priority: "high",
    daysAgo: 8,
    assigned: true,
    summary: "Power supply replaced during the diagnosis visit.",
    form: { product: "Mac", applecare: "No" },
    comments: [
      { by: "a", internal: true, text: "Faulty internal power supply. Replaced on site, quote accepted.", hoursAfter: 50 },
    ],
  },
  {
    conversation: "s5",
    contact: "carlos",
    subject: "Account recovery after a lost phone",
    description: "Customer lost the only trusted device and cannot sign in.",
    status: "waiting_on_customer",
    priority: "urgent",
    daysAgo: 0,
    assigned: true,
    comments: [
      { by: "a", text: "Account recovery is started. We will message you on your new number when it is ready.", hoursAfter: 1 },
    ],
  },
  {
    conversation: "e9",
    contact: "aisha",
    subject: "Family Sharing: Ask to Buy requests not received",
    description: "Son sees that approval is needed but the organizer gets no notification.",
    status: "in_progress",
    priority: "low",
    daysAgo: 7,
    assigned: true,
    comments: [
      { by: "a", internal: true, text: "Check that notifications are on for Family Sharing on the organizer's iPhone.", hoursAfter: 1 },
    ],
  },
];

/** A few contact events so profiles have a timeline. */
export const DEMO_CONTACT_EVENTS: Array<{ contact: string; name: string; daysAgo: number }> = [
  { contact: "emma", name: "device_registered", daysAgo: 28 },
  { contact: "emma", name: "icloud_storage_full", daysAgo: 2 },
  { contact: "david", name: "device_registered", daysAgo: 20 },
  { contact: "david", name: "applecare_purchased", daysAgo: 20 },
  { contact: "noah", name: "repair_booked", daysAgo: 5 },
  { contact: "priya", name: "subscription_started", daysAgo: 24 },
  { contact: "priya", name: "payment_failed", daysAgo: 1 },
  { contact: "kenji", name: "device_registered", daysAgo: 26 },
  { contact: "yuki", name: "support_article_viewed", daysAgo: 1 },
  { contact: "jonas", name: "device_registered", daysAgo: 12 },
  { contact: "thomas", name: "subscription_started", daysAgo: 29 },
  { contact: "tom", name: "repair_booked", daysAgo: 6 },
];
