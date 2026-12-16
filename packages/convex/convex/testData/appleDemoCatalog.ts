/**
 * Content of the product demo workspace (#417): the fictional support desk of "Apple Support".
 * Pure data, no Convex function. Everything here is invented for demonstrations: no Apple logo,
 * no claim that Apple is an answel customer. Names and slugs below are also what the cleanup
 * recognizes on a re-run, so keep them stable (and free of the words "demo" or "démo", which
 * the cleanup treats as QA leftovers).
 */

export type DemoLanguage = "en" | "fr" | "es" | "de" | "ja";

export const DEMO_WORKSPACE_NAME = "Apple Support";
export const DEMO_VISITOR_SESSION_PREFIX = "apple-support:";

export const DEMO_TAGS: Array<{ name: string; color: string }> = [
  { name: "iPhone", color: "#3b82f6" },
  { name: "Mac", color: "#64748b" },
  { name: "iPad", color: "#0ea5e9" },
  { name: "Apple Watch", color: "#f97316" },
  { name: "AirPods", color: "#14b8a6" },
  { name: "iCloud", color: "#6366f1" },
  { name: "Apple Account", color: "#8b5cf6" },
  { name: "Billing", color: "#eab308" },
  { name: "Repair", color: "#ef4444" },
  { name: "Escalated", color: "#dc2626" },
  { name: "Feature request", color: "#22c55e" },
];

export type DemoCollection = { key: string; name: string; description: string };

export const DEMO_COLLECTIONS: DemoCollection[] = [
  {
    key: "account",
    name: "Apple Account and sign-in",
    description: "Passwords, two-factor authentication, Family Sharing and account recovery.",
  },
  {
    key: "iphone",
    name: "iPhone and iPad",
    description: "Setup, storage, charging, restarting and finding a lost device.",
  },
  {
    key: "mac",
    name: "Mac",
    description: "Moving to a new Mac, backups, updates and startup problems.",
  },
  {
    key: "icloud",
    name: "iCloud and storage",
    description: "Storage plans, photos, backups and what to do when iCloud is full.",
  },
  {
    key: "accessories",
    name: "AirPods and Apple Watch",
    description: "Pairing, resetting and fixing common accessory problems.",
  },
  {
    key: "billing",
    name: "Billing and subscriptions",
    description: "Manage subscriptions, understand a charge and request a refund.",
  },
  {
    key: "repairs",
    name: "Repairs and coverage",
    description: "Check your coverage, book a repair and prepare your device.",
  },
];

export type DemoArticle = {
  key: string;
  collection: string;
  title: string;
  slug: string;
  status?: "published" | "draft";
  content: string;
};

export const DEMO_ARTICLES: DemoArticle[] = [
  {
    key: "reset-password",
    collection: "account",
    title: "Reset your Apple Account password",
    slug: "reset-your-apple-account-password",
    content: `# Reset your Apple Account password

If you forgot your password or it no longer works, you can reset it from a trusted device or from the web.

## On an iPhone or iPad you already use

1. Open **Settings** and tap your name.
2. Tap **Sign-In & Security**, then **Change Password**.
3. Enter your device passcode and follow the steps.

## On the web

1. Go to the account recovery page and enter your Apple Account email address.
2. Confirm your phone number, then follow the instructions sent to your trusted devices.
3. If you have no trusted device, start **account recovery**. It can take a few days for security reasons, and we will tell you when it is ready.

## Good to know

- Choose a password you do not use anywhere else.
- After a reset, you are signed out of your other devices and asked to sign in again.`,
  },
  {
    key: "two-factor",
    collection: "account",
    title: "Turn on two-factor authentication",
    slug: "turn-on-two-factor-authentication",
    content: `# Turn on two-factor authentication

Two-factor authentication keeps your account safe even if someone learns your password. When you sign in on a new device, you confirm with a six-digit code shown on a device you already trust.

## Turn it on

1. Open **Settings** and tap your name.
2. Tap **Sign-In & Security**.
3. Tap **Two-Factor Authentication**, then **Continue**.
4. Enter and verify a trusted phone number.

## Keep your recovery options current

- Add a second trusted phone number, for example a family member's.
- Set up a **Recovery Contact** and keep your recovery key somewhere safe if you create one.

Once turned on, two-factor authentication cannot be switched off for most accounts.`,
  },
  {
    key: "change-email",
    collection: "account",
    title: "Change the email address of your Apple Account",
    slug: "change-the-email-address-of-your-apple-account",
    content: `# Change the email address of your Apple Account

You can use a different email address to sign in, as long as it is not already used by another account.

## Steps

1. Sign out of the Apple Account on your devices if asked to.
2. On your account page, choose **Sign-In and Security**, then **Email & Phone Numbers**.
3. Enter the new address and confirm it with the code we send you.
4. Sign in again on your devices with the new address.

## If the change is not available

- Addresses that end in an Apple domain can only be changed by us. Contact support from the chat.
- If the address is already linked to another account, you need to remove it there first.`,
  },
  {
    key: "family-sharing",
    collection: "account",
    title: "Set up Family Sharing",
    slug: "set-up-family-sharing",
    content: `# Set up Family Sharing

Family Sharing lets up to six people share purchases, subscriptions and an iCloud+ storage plan without sharing accounts.

## Create a family group

1. Open **Settings**, tap your name, then **Family Sharing**.
2. Tap **Set Up Your Family** and invite people by message, email or in person.
3. Choose which features to share: purchases, subscriptions, iCloud+ and location sharing.

## Children's accounts

- Create a child account for anyone under 13. A parent or guardian organizes the family and approves requests.
- With **Ask to Buy**, a parent gets a notification each time a child wants to download or buy something.

## Leaving or removing someone

The organizer can remove a member at any time from the Family Sharing settings. Shared subscriptions stop for that person right away.`,
  },
  {
    key: "set-up-iphone",
    collection: "iphone",
    title: "Set up your new iPhone",
    slug: "set-up-your-new-iphone",
    content: `# Set up your new iPhone

You can start from scratch or bring everything from your previous iPhone.

## Before you start

- Charge both devices and connect them to Wi-Fi.
- Update your previous iPhone and make a fresh backup.
- Keep your Apple Account email and password at hand.

## Transfer from your previous iPhone

1. Turn on the new iPhone and place it near the old one.
2. When **Quick Start** appears, tap **Continue** and scan the animation with the camera of the new iPhone.
3. Enter the passcode of the old iPhone, then choose **Transfer from iPhone**.
4. Keep both devices close and plugged in until the transfer ends.

## Restore from an iCloud backup instead

Choose **Restore from iCloud Backup** when asked, sign in, and pick the most recent backup. Apps and photos continue to download in the background for a while after the first screen appears.`,
  },
  {
    key: "force-restart",
    collection: "iphone",
    title: "Force restart an iPhone that is frozen",
    slug: "force-restart-an-iphone-that-is-frozen",
    content: `# Force restart an iPhone that is frozen

If the screen does not respond or the iPhone is stuck, a force restart usually fixes it. It does not erase anything.

## iPhone 8 and later

1. Press and quickly release the **volume up** button.
2. Press and quickly release the **volume down** button.
3. Press and hold the **side button** until the Apple logo appears, then let go.

## If it still does not start

- Charge the iPhone for at least an hour with a cable and an adapter you trust, then try again.
- Connect it to a computer and use the recovery options to reinstall the system without erasing your data first.
- If nothing works, book a diagnosis. See "Book a repair".`,
  },
  {
    key: "free-storage",
    collection: "iphone",
    title: "Free up storage on your iPhone or iPad",
    slug: "free-up-storage-on-your-iphone-or-ipad",
    content: `# Free up storage on your iPhone or iPad

When storage is almost full, photos, videos and updates can fail. These steps usually recover several gigabytes.

## See what takes space

Open **Settings > General > iPhone Storage** (or iPad Storage). The list shows each app and a few suggestions.

## Quick wins

- **Offload Unused Apps** removes the app but keeps its documents and data.
- Delete large videos you already backed up. Photos you delete stay in **Recently Deleted** for 30 days, so empty it to get the space back.
- In Messages, review large attachments from **Settings > General > iPhone Storage > Messages**.
- Turn on **Optimize iPhone Storage** in Photos once your photos are in iCloud.

If you run out of space often, an iCloud+ plan or a device with more storage may fit you better.`,
  },
  {
    key: "wont-charge",
    collection: "iphone",
    title: "If your iPhone or iPad will not charge",
    slug: "if-your-iphone-or-ipad-will-not-charge",
    content: `# If your iPhone or iPad will not charge

Most charging problems come from the cable, the adapter or lint in the port.

## Try these in order

1. Try another cable and another power adapter. Use a certified accessory.
2. Plug the adapter into a different outlet.
3. Look inside the charging port with a light. If you see lint, gently remove it with a clean, dry, soft brush. Never use metal tools or liquids.
4. Force restart the device.
5. Let it charge for 30 minutes. A very low battery can take time to show the charging screen.

## Still not charging

If you see a message about liquid detection, unplug the cable and let the device dry before trying again. If the problem remains, book a diagnosis. Battery service may also be covered by your plan.`,
  },
  {
    key: "find-my",
    collection: "iphone",
    title: "Find a lost or stolen iPhone with Find My",
    slug: "find-a-lost-or-stolen-iphone-with-find-my",
    content: `# Find a lost or stolen iPhone with Find My

Find My shows your device on a map, even offline if it is close to other devices, and lets you protect your data remotely.

## Locate it

1. Open the Find My app on another device you own, or sign in to the Find My page on the web.
2. Select your iPhone in the list. If it is nearby, tap **Play Sound**.

## Mark as lost

Choose **Mark as Lost** to lock the device with a passcode and show a message and phone number on the screen. Apple Pay is suspended for that device until you find it.

## If it was stolen

Do not try to recover it yourself. Share the location with local authorities. As a last resort, you can erase the device, but you will no longer be able to locate it afterwards.`,
  },
  {
    key: "migration-assistant",
    collection: "mac",
    title: "Move your data to a new Mac with Migration Assistant",
    slug: "move-your-data-to-a-new-mac-with-migration-assistant",
    content: `# Move your data to a new Mac with Migration Assistant

Migration Assistant copies your apps, documents and settings from another Mac, a Time Machine backup or a Windows PC.

## Before you start

- Update both Macs to the latest macOS available for them.
- Connect both to power. Use a cable between them or the same Wi-Fi network.

## Transfer

1. On the new Mac, open **Migration Assistant** from Utilities. It also opens during first setup.
2. Choose **From a Mac, Time Machine backup, or startup disk** and continue.
3. Select the source, enter the code shown if asked, and choose what to transfer.
4. Wait for the transfer. A large library can take several hours. Keep both Macs awake.

Afterwards, sign in to iCloud and your accounts again if you are asked to.`,
  },
  {
    key: "mac-wont-start",
    collection: "mac",
    title: "If your Mac will not turn on",
    slug: "if-your-mac-will-not-turn-on",
    content: `# If your Mac will not turn on

A Mac that seems dead often only needs power or a restart of its startup process.

## Check the basics

1. Connect the power adapter and cable you know work, and wait 10 minutes.
2. Disconnect every accessory, including displays and drives.
3. Look at the screen for a faint light or listen for fan noise.

## Restart the startup process

- On a Mac with Apple silicon, press and hold the power button for about 10 seconds until startup options appear, then choose **Options**.
- On an Intel Mac, hold the power button for 10 seconds, wait a few seconds, then press it again.

## Use recovery

From the options screen, you can run **Disk Utility** and use **First Aid** on the startup disk. If your Mac still does not start, book a diagnosis from the chat.`,
  },
  {
    key: "time-machine",
    collection: "mac",
    title: "Back up your Mac with Time Machine",
    slug: "back-up-your-mac-with-time-machine",
    content: `# Back up your Mac with Time Machine

Time Machine keeps hourly, daily and weekly copies of your files on an external drive.

## Set it up

1. Connect an external drive. Use one that is at least twice the size of your Mac storage.
2. Open **System Settings > General > Time Machine**.
3. Click **Add Backup Disk**, choose the drive and confirm.

## Restore a file

Open the folder where the file was, open Time Machine from the menu bar and scroll back in time. Select the file and click **Restore**.

## Tips

- Keep the drive connected, or reconnect it regularly, so backups stay recent.
- Encrypt the backup if the drive can be lost or stolen.`,
  },
  {
    key: "update-macos",
    collection: "mac",
    title: "Update macOS",
    slug: "update-macos",
    content: `# Update macOS

Updates bring new features and security fixes. Install them as soon as they are available.

## Steps

1. Open **System Settings > General > Software Update**.
2. If an update is available, click **Update Now** and keep your Mac plugged in.
3. Your Mac restarts several times. Do not close the lid before it finishes.

## If you are short on space

Delete large files or move them to an external drive, then try again. An update needs several gigabytes of free space.

## If the update fails

Restart and try again. If the error continues, start in recovery and reinstall macOS. This keeps your files.`,
  },
  {
    key: "icloud-plans",
    collection: "icloud",
    title: "Choose an iCloud+ storage plan",
    slug: "choose-an-icloud-plus-storage-plan",
    content: `# Choose an iCloud+ storage plan

Every Apple Account includes 5 GB of free iCloud storage. iCloud+ adds more space and extra features such as private relay and custom email domains.

## Plans

- **50 GB**: photos for one person and a few backups.
- **200 GB**: a good choice for a family using Family Sharing.
- **2 TB**: large photo libraries and several devices.
- **6 TB and 12 TB**: professional libraries and heavy video use.

Prices depend on your country and are shown in your settings before you confirm.

## Change your plan

Open **Settings > your name > iCloud > Manage Account Storage > Change Storage Plan**. You can upgrade at any time. When you downgrade, the change applies at the end of the billing period.`,
  },
  {
    key: "icloud-full",
    collection: "icloud",
    title: "What to do when your iCloud storage is full",
    slug: "what-to-do-when-your-icloud-storage-is-full",
    content: `# What to do when your iCloud storage is full

When iCloud is full, backups stop, new photos do not upload and email can bounce.

## Find what is using space

Open **Settings > your name > iCloud**. The bar shows photos, backups, Messages and more. Tap **Manage Account Storage** for details.

## Free up space

- Delete backups of devices you no longer use.
- Remove large attachments in Messages and old videos in Photos, then empty **Recently Deleted**.
- Turn off iCloud backup for apps that do not need it.

## Or get more space

Upgrade to an iCloud+ plan. The new space is available immediately, and paused backups resume on their own.`,
  },
  {
    key: "icloud-photos",
    collection: "icloud",
    title: "Turn on iCloud Photos",
    slug: "turn-on-icloud-photos",
    content: `# Turn on iCloud Photos

iCloud Photos keeps your photos and videos up to date on all your devices and in your account on the web.

## On iPhone or iPad

Open **Settings > your name > iCloud > Photos** and turn on **Sync this iPhone**.

## On Mac

Open **Photos > Settings > iCloud** and turn on **iCloud Photos**.

## Good to know

- The first upload can take days if your library is large. Keep the device on Wi-Fi and charging.
- Deleting a photo on one device deletes it everywhere.
- Choose **Optimize Storage** to keep smaller versions on your device and full versions in iCloud.`,
  },
  {
    key: "pair-airpods",
    collection: "accessories",
    title: "Pair your AirPods with your iPhone",
    slug: "pair-your-airpods-with-your-iphone",
    content: `# Pair your AirPods with your iPhone

AirPods pair with your iPhone in a few seconds, and then work with your other devices signed in to the same account.

## First connection

1. Unlock your iPhone and put it near the AirPods case.
2. Open the lid of the case with the AirPods inside.
3. Tap **Connect** on the screen of your iPhone and follow the steps.

## If the setup screen does not appear

- Make sure Bluetooth is on in Control Center.
- Close the lid, wait 15 seconds, open it again.
- Press and hold the button on the back of the case until the light flashes white.

## Use them with other devices

Your AirPods switch automatically between devices signed in to your account. You can also pick them from the sound controls.`,
  },
  {
    key: "reset-airpods",
    collection: "accessories",
    title: "Reset your AirPods",
    slug: "reset-your-airpods",
    content: `# Reset your AirPods

A reset fixes most problems such as one side that is quieter, an earbud that does not connect, or a case that does not charge.

## Reset

1. Put both AirPods in the case and close the lid for 30 seconds.
2. Open **Settings > Bluetooth**, tap the info button next to your AirPods and choose **Forget This Device**.
3. With the lid open, press and hold the setup button on the back of the case for about 15 seconds, until the light flashes amber then white.
4. Bring the case close to your iPhone and connect again.

## Clean the earbuds

Wipe the mesh with a dry cotton swab and keep the charging contacts clean. If one side stays quiet after a reset, book a diagnosis.`,
  },
  {
    key: "apple-watch-pair",
    collection: "accessories",
    title: "Pair or unpair an Apple Watch",
    slug: "pair-or-unpair-an-apple-watch",
    content: `# Pair or unpair an Apple Watch

An Apple Watch needs an iPhone to be set up.

## Pair

1. Turn on the watch and hold it near your iPhone.
2. When the pairing screen appears, tap **Continue** and point the iPhone camera at the animation on the watch.
3. Choose **Set Up as New Apple Watch** or **Restore from Backup**, then follow the steps.

## Unpair

Open the Watch app on the iPhone, go to **My Watch**, tap the info button next to the watch and choose **Unpair**. Your iPhone makes a backup first, and this also turns off Activation Lock.

## Before a repair or a sale

Always unpair the watch so it is removed from your account.`,
  },
  {
    key: "manage-subscriptions",
    collection: "billing",
    title: "See, change or cancel your subscriptions",
    slug: "see-change-or-cancel-your-subscriptions",
    content: `# See, change or cancel your subscriptions

All your subscriptions are in one place, whatever device you used to start them.

## On iPhone or iPad

1. Open **Settings** and tap your name.
2. Tap **Subscriptions**.
3. Choose a subscription to change the plan or tap **Cancel Subscription**.

## On Mac

Open the App Store, click your name at the bottom of the sidebar, then **Account Settings** and **Subscriptions**.

## When it stops

If you cancel, you keep access until the end of the current billing period. A subscription started by a free trial is canceled right away only if you cancel before the trial ends. Check the date shown on the subscription.`,
  },
  {
    key: "request-refund",
    collection: "billing",
    title: "Request a refund for an app or a subscription",
    slug: "request-a-refund-for-an-app-or-a-subscription",
    content: `# Request a refund for an app or a subscription

If you were charged by mistake, or an app did not work as described, you can ask for a refund.

## How to ask

1. Go to the "Report a Problem" page and sign in.
2. Choose **I'd like to**, then **Request a refund**.
3. Pick the reason and select the purchase.

## What happens next

- You get an email within 48 hours with the decision.
- If it is approved, the refund goes back to your original payment method. Your bank may take a few days to show it.
- Subscriptions bought through another company are not handled here. Ask them directly.

If something looks like fraud, tell us in the chat so we can secure your account.`,
  },
  {
    key: "understand-charge",
    collection: "billing",
    title: "Understand a charge on your statement",
    slug: "understand-a-charge-on-your-statement",
    content: `# Understand a charge on your statement

Charges usually appear with the name of the seller or with "APPLE.COM/BILL".

## Find the source

1. Open **Settings > your name > Subscriptions** and check active subscriptions.
2. Open your purchase history from your account page and look for the date and amount.
3. Ask people in your Family Sharing group, because shared subscriptions are billed to the organizer.

## Common causes

- A free trial that turned into a paid subscription.
- A purchase made by a family member or by a child account without Ask to Buy.
- A temporary authorization that disappears from your statement after a few days. It is not a real charge.

If you still do not recognize it, contact us from the chat with the date and amount.`,
  },
  {
    key: "check-coverage",
    collection: "repairs",
    title: "Check your coverage",
    slug: "check-your-coverage",
    content: `# Check your coverage

Your device comes with limited hardware coverage and free technical support for a period that depends on your country. AppleCare+ extends it.

## Check on the device

Open **Settings > General > About > Coverage**. You see the plan and the end date.

## Check on the web

Enter your serial number on the coverage page. You can find it in **Settings > General > About**, on the back of the device or on the original box.

## What is not covered

Accidental damage is covered only with AppleCare+, with a service fee. Normal wear and tear, and damage from unauthorized repairs, are not covered.`,
  },
  {
    key: "book-repair",
    collection: "repairs",
    title: "Book a repair",
    slug: "book-a-repair",
    content: `# Book a repair

You can repair at a store, at an authorized service provider or by mail.

## Before you go

- Make a backup. A repair can erase the device.
- Turn off **Find My** for the device and sign out of your account.
- Remove cases, SIM cards and screen protectors.

## Book

1. Open the support page for your product and choose **Repairs**.
2. Describe the problem and choose the closest location, or request a prepaid shipping box.
3. Bring a photo ID. We will confirm the date by message.

## During the repair

Most screen and battery repairs are done the same day. We will send you updates, and you can follow the status in the chat or in your account.`,
  },
  {
    key: "applecare",
    collection: "repairs",
    title: "What AppleCare+ covers",
    slug: "what-applecare-plus-covers",
    content: `# What AppleCare+ covers

AppleCare+ extends the hardware coverage of your device and adds priority access to support.

## Included

- Repairs for defects in hardware.
- Battery service if the capacity falls below 80 percent.
- Accidental damage, with a service fee per incident that depends on the damage and the product.
- Priority access to technical support by chat and phone.

## Good to know

- You can buy it when you purchase the device, or later within a limited period.
- Coverage is attached to the serial number and can be canceled for a prorated refund.
- It does not cover loss or theft, unless you have a plan that includes it.`,
  },
  {
    key: "prepare-device",
    collection: "repairs",
    title: "Prepare your device before you send it or sell it",
    slug: "prepare-your-device-before-you-send-it-or-sell-it",
    content: `# Prepare your device before you send it or sell it

Follow these steps so no personal data leaves with the device.

1. **Back up** to iCloud or to your computer.
2. **Unpair** the Apple Watch from the iPhone if you have one.
3. **Sign out** of your account: Settings, your name, then Sign Out. This turns off Find My and Activation Lock.
4. **Erase**: Settings > General > Transfer or Reset iPhone > Erase All Content and Settings.
5. Remove your SIM card and any accessories.

On a Mac, sign out of iCloud, then use **Erase All Content and Settings** in System Settings > General > Transfer or Reset.`,
  },
  {
    key: "live-translation-draft",
    collection: "iphone",
    title: "Use live translation in calls and messages",
    slug: "use-live-translation-in-calls-and-messages",
    status: "draft",
    content: `# Use live translation in calls and messages

Draft: describe the supported languages and how to download them for offline use.`,
  },
];

export type DemoTranslation = {
  article: string;
  language: "fr" | "es" | "de";
  title: string;
  slug: string;
  content: string;
};

export const DEMO_TRANSLATIONS: DemoTranslation[] = [
  {
    article: "icloud-full",
    language: "fr",
    title: "Que faire quand votre stockage iCloud est plein",
    slug: "que-faire-quand-votre-stockage-icloud-est-plein",
    content: `# Que faire quand votre stockage iCloud est plein

Quand iCloud est plein, les sauvegardes s'arrêtent, les nouvelles photos ne sont plus envoyées et les e-mails peuvent être rejetés.

## Voir ce qui prend de la place

Ouvrez **Réglages > votre nom > iCloud**. La barre indique les photos, les sauvegardes, Messages et le reste. Touchez **Gérer le stockage du compte** pour le détail.

## Libérer de l'espace

- Supprimez les sauvegardes des appareils que vous n'utilisez plus.
- Retirez les grosses pièces jointes dans Messages et les anciennes vidéos dans Photos, puis videz **Supprimés récemment**.

## Ou prendre plus d'espace

Passez à une formule iCloud+. L'espace est disponible tout de suite et les sauvegardes en pause reprennent toutes seules.`,
  },
  {
    article: "icloud-full",
    language: "es",
    title: "Qué hacer cuando tu almacenamiento de iCloud está lleno",
    slug: "que-hacer-cuando-tu-almacenamiento-de-icloud-esta-lleno",
    content: `# Qué hacer cuando tu almacenamiento de iCloud está lleno

Cuando iCloud está lleno, las copias de seguridad se detienen, las fotos nuevas no se suben y el correo puede rebotar.

## Ver qué ocupa espacio

Abre **Ajustes > tu nombre > iCloud**. La barra muestra fotos, copias, Mensajes y más. Toca **Gestionar almacenamiento de la cuenta** para ver el detalle.

## Liberar espacio

- Elimina las copias de dispositivos que ya no usas.
- Quita los archivos adjuntos grandes de Mensajes y los vídeos antiguos de Fotos, y vacía **Eliminado recientemente**.

## O conseguir más espacio

Pasa a un plan de iCloud+. El espacio está disponible al instante y las copias en pausa se reanudan solas.`,
  },
  {
    article: "icloud-full",
    language: "de",
    title: "Was tun, wenn Ihr iCloud-Speicher voll ist",
    slug: "was-tun-wenn-ihr-icloud-speicher-voll-ist",
    content: `# Was tun, wenn Ihr iCloud-Speicher voll ist

Ist iCloud voll, werden Backups angehalten, neue Fotos nicht mehr hochgeladen und E-Mails können abgewiesen werden.

## Sehen, was Speicher belegt

Öffnen Sie **Einstellungen > Ihr Name > iCloud**. Die Anzeige zeigt Fotos, Backups, Nachrichten und mehr. Tippen Sie auf **Accountspeicher verwalten** für Details.

## Speicher freigeben

- Löschen Sie Backups von Geräten, die Sie nicht mehr nutzen.
- Entfernen Sie große Anhänge in Nachrichten und alte Videos in Fotos und leeren Sie **Zuletzt gelöscht**.

## Oder mehr Speicher holen

Wechseln Sie zu einem iCloud+-Tarif. Der Speicher steht sofort bereit und pausierte Backups laufen von selbst weiter.`,
  },
  {
    article: "reset-password",
    language: "fr",
    title: "Réinitialiser le mot de passe de votre compte Apple",
    slug: "reinitialiser-le-mot-de-passe-de-votre-compte-apple",
    content: `# Réinitialiser le mot de passe de votre compte Apple

Si vous avez oublié votre mot de passe ou s'il ne fonctionne plus, vous pouvez le réinitialiser depuis un appareil de confiance ou sur le Web.

## Sur un iPhone ou un iPad que vous utilisez déjà

1. Ouvrez **Réglages** et touchez votre nom.
2. Touchez **Connexion et sécurité**, puis **Changer le mot de passe**.
3. Saisissez le code de l'appareil et suivez les étapes.

## Sur le Web

Indiquez l'adresse e-mail de votre compte, confirmez votre numéro de téléphone et suivez les instructions envoyées à vos appareils de confiance. Sans appareil de confiance, lancez la **récupération de compte**.`,
  },
  {
    article: "reset-password",
    language: "es",
    title: "Restablecer la contraseña de tu cuenta de Apple",
    slug: "restablecer-la-contrasena-de-tu-cuenta-de-apple",
    content: `# Restablecer la contraseña de tu cuenta de Apple

Si olvidaste tu contraseña o ya no funciona, puedes restablecerla desde un dispositivo de confianza o desde la web.

## En un iPhone o iPad que ya usas

1. Abre **Ajustes** y toca tu nombre.
2. Toca **Inicio de sesión y seguridad** y luego **Cambiar contraseña**.
3. Introduce el código del dispositivo y sigue los pasos.

## En la web

Indica el correo de tu cuenta, confirma tu número de teléfono y sigue las instrucciones que llegan a tus dispositivos de confianza. Si no tienes ninguno, inicia la **recuperación de cuenta**.`,
  },
  {
    article: "reset-password",
    language: "de",
    title: "Passwort Ihres Apple-Accounts zurücksetzen",
    slug: "passwort-ihres-apple-accounts-zuruecksetzen",
    content: `# Passwort Ihres Apple-Accounts zurücksetzen

Wenn Sie Ihr Passwort vergessen haben oder es nicht mehr funktioniert, können Sie es auf einem vertrauenswürdigen Gerät oder im Web zurücksetzen.

## Auf einem iPhone oder iPad, das Sie bereits nutzen

1. Öffnen Sie **Einstellungen** und tippen Sie auf Ihren Namen.
2. Tippen Sie auf **Anmeldung und Sicherheit** und dann auf **Passwort ändern**.
3. Geben Sie den Gerätecode ein und folgen Sie den Schritten.

## Im Web

Geben Sie die E-Mail-Adresse Ihres Accounts ein, bestätigen Sie Ihre Telefonnummer und folgen Sie den Hinweisen auf Ihren vertrauenswürdigen Geräten. Ohne ein solches Gerät starten Sie die **Account-Wiederherstellung**.`,
  },
  {
    article: "pair-airpods",
    language: "fr",
    title: "Associer vos AirPods à votre iPhone",
    slug: "associer-vos-airpods-a-votre-iphone",
    content: `# Associer vos AirPods à votre iPhone

Vos AirPods s'associent à votre iPhone en quelques secondes, puis fonctionnent avec vos autres appareils connectés au même compte.

## Première connexion

1. Déverrouillez votre iPhone et approchez-le du boîtier.
2. Ouvrez le couvercle du boîtier avec les AirPods à l'intérieur.
3. Touchez **Se connecter** sur l'écran de l'iPhone et suivez les étapes.

## Si l'écran de configuration n'apparaît pas

Vérifiez que le Bluetooth est activé, fermez le couvercle, attendez 15 secondes et rouvrez-le. Maintenez ensuite le bouton au dos du boîtier jusqu'à ce que le voyant clignote en blanc.`,
  },
  {
    article: "pair-airpods",
    language: "es",
    title: "Empareja tus AirPods con tu iPhone",
    slug: "empareja-tus-airpods-con-tu-iphone",
    content: `# Empareja tus AirPods con tu iPhone

Los AirPods se emparejan con tu iPhone en unos segundos y luego funcionan con tus otros dispositivos con la misma cuenta.

## Primera conexión

1. Desbloquea tu iPhone y acércalo al estuche.
2. Abre la tapa del estuche con los AirPods dentro.
3. Toca **Conectar** en la pantalla del iPhone y sigue los pasos.

## Si no aparece la pantalla de configuración

Comprueba que el Bluetooth esté activado, cierra la tapa, espera 15 segundos y ábrela de nuevo. Después mantén pulsado el botón de la parte trasera del estuche hasta que la luz parpadee en blanco.`,
  },
  {
    article: "pair-airpods",
    language: "de",
    title: "AirPods mit dem iPhone koppeln",
    slug: "airpods-mit-dem-iphone-koppeln",
    content: `# AirPods mit dem iPhone koppeln

Ihre AirPods lassen sich in wenigen Sekunden mit dem iPhone koppeln und funktionieren dann mit Ihren anderen Geräten im selben Account.

## Erste Verbindung

1. Entsperren Sie das iPhone und halten Sie es nah an das Ladecase.
2. Öffnen Sie den Deckel des Ladecases mit den AirPods darin.
3. Tippen Sie auf dem iPhone auf **Verbinden** und folgen Sie den Schritten.

## Wenn der Einrichtungsbildschirm nicht erscheint

Prüfen Sie, ob Bluetooth aktiv ist, schließen Sie den Deckel, warten Sie 15 Sekunden und öffnen Sie ihn erneut. Halten Sie dann die Taste auf der Rückseite des Cases gedrückt, bis die Leuchte weiß blinkt.`,
  },
  {
    article: "manage-subscriptions",
    language: "fr",
    title: "Consulter, modifier ou résilier vos abonnements",
    slug: "consulter-modifier-ou-resilier-vos-abonnements",
    content: `# Consulter, modifier ou résilier vos abonnements

Tous vos abonnements sont au même endroit, quel que soit l'appareil utilisé pour les souscrire.

## Sur iPhone ou iPad

1. Ouvrez **Réglages** et touchez votre nom.
2. Touchez **Abonnements**.
3. Choisissez un abonnement pour changer de formule ou touchez **Résilier l'abonnement**.

Si vous résiliez, vous gardez l'accès jusqu'à la fin de la période de facturation en cours.`,
  },
  {
    article: "manage-subscriptions",
    language: "es",
    title: "Consulta, cambia o cancela tus suscripciones",
    slug: "consulta-cambia-o-cancela-tus-suscripciones",
    content: `# Consulta, cambia o cancela tus suscripciones

Todas tus suscripciones están en un solo lugar, sea cual sea el dispositivo con el que las contrataste.

## En iPhone o iPad

1. Abre **Ajustes** y toca tu nombre.
2. Toca **Suscripciones**.
3. Elige una suscripción para cambiar de plan o toca **Cancelar suscripción**.

Si cancelas, conservas el acceso hasta el final del periodo de facturación actual.`,
  },
  {
    article: "manage-subscriptions",
    language: "de",
    title: "Abos ansehen, ändern oder kündigen",
    slug: "abos-ansehen-aendern-oder-kuendigen",
    content: `# Abos ansehen, ändern oder kündigen

Alle Ihre Abos sind an einem Ort, egal mit welchem Gerät Sie sie abgeschlossen haben.

## Auf dem iPhone oder iPad

1. Öffnen Sie **Einstellungen** und tippen Sie auf Ihren Namen.
2. Tippen Sie auf **Abonnements**.
3. Wählen Sie ein Abo, um den Tarif zu ändern, oder tippen Sie auf **Abo kündigen**.

Wenn Sie kündigen, behalten Sie den Zugriff bis zum Ende des laufenden Abrechnungszeitraums.`,
  },
];

export const DEMO_SNIPPETS: Array<{ name: string; shortcut: string; content: string }> = [
  {
    name: "Greeting",
    shortcut: "hi",
    content: "Hi, thanks for contacting Apple Support. I'm happy to help. Could you tell me which device you are using and what you see on the screen?",
  },
  {
    name: "Ask for the serial number",
    shortcut: "serial",
    content:
      "To check your coverage, could you send me the serial number? You can find it in Settings > General > About, or on the back of the device.",
  },
  {
    name: "Back up before repair",
    shortcut: "backup",
    content:
      "Before we continue, please make a backup of your device to iCloud or to your computer. A repair can erase the data on the device.",
  },
  {
    name: "Reset password steps",
    shortcut: "pwd",
    content:
      "You can reset your password in Settings > your name > Sign-In & Security > Change Password. If you don't have a trusted device, I can start account recovery for you.",
  },
  {
    name: "Subscription cancelled",
    shortcut: "unsub",
    content:
      "Your subscription is now canceled. You keep access until the end of the current billing period, and you won't be charged again.",
  },
  {
    name: "Refund submitted",
    shortcut: "refund",
    content:
      "I've submitted the refund request. You will receive an email with the decision within 48 hours, and an approved refund goes back to your original payment method.",
  },
  {
    name: "Repair booked",
    shortcut: "repair",
    content:
      "Your repair is booked. Please bring a photo ID, remove the case, and turn off Find My before your appointment. We will confirm the time by message.",
  },
  {
    name: "Need more time",
    shortcut: "wait",
    content:
      "Thanks for your patience. I'm checking this with a specialist and will come back to you within a few hours.",
  },
  {
    name: "Closing",
    shortcut: "close",
    content:
      "Glad we could sort this out. If anything else comes up, just write here and we will pick it up. Have a great day!",
  },
  {
    name: "Salutation (FR)",
    shortcut: "salut",
    content:
      "Bonjour, merci d'avoir contacté le support Apple. Pouvez-vous m'indiquer l'appareil concerné et ce que vous voyez à l'écran ?",
  },
  {
    name: "Saludo (ES)",
    shortcut: "hola",
    content:
      "Hola, gracias por contactar con el soporte de Apple. ¿Puedes decirme qué dispositivo usas y qué ves en la pantalla?",
  },
  {
    name: "Begrüßung (DE)",
    shortcut: "hallo",
    content:
      "Guten Tag, vielen Dank für Ihre Nachricht an den Apple Support. Welches Gerät nutzen Sie und was sehen Sie auf dem Bildschirm?",
  },
];

export const DEMO_SEGMENTS: Array<{
  name: string;
  description: string;
  property: { source: "custom" | "system"; key: string };
  operator: "equals" | "contains" | "greater_than";
  value: string | number | boolean;
}> = [
  {
    name: "AppleCare+ customers",
    description: "Contacts whose device is covered by AppleCare+",
    property: { source: "custom", key: "applecare" },
    operator: "equals",
    value: true,
  },
  {
    name: "iCloud+ 2 TB subscribers",
    description: "Contacts on the 2 TB iCloud+ plan",
    property: { source: "custom", key: "icloud_plan" },
    operator: "equals",
    value: "2 TB",
  },
  {
    name: "iPhone owners",
    description: "Contacts whose main device is an iPhone",
    property: { source: "custom", key: "main_device" },
    operator: "contains",
    value: "iPhone",
  },
  {
    name: "French speakers",
    description: "Contacts who use the French help center",
    property: { source: "custom", key: "language" },
    operator: "equals",
    value: "fr",
  },
  {
    name: "Japan region",
    description: "Contacts in Japan",
    property: { source: "custom", key: "region" },
    operator: "equals",
    value: "JP",
  },
];

export const DEMO_TICKET_FORM = {
  name: "Repair or service request",
  description: "Tell us about your device and the problem so we can book the right service.",
  fields: [
    { id: "product", type: "select" as const, label: "Product", required: true, options: ["iPhone", "iPad", "Mac", "Apple Watch", "AirPods", "Other"] },
    { id: "serial", type: "text" as const, label: "Serial number", placeholder: "For example F2LXXXXXXXX", required: false },
    { id: "issue", type: "textarea" as const, label: "What is happening?", required: true },
    { id: "applecare", type: "select" as const, label: "Do you have AppleCare+?", required: false, options: ["Yes", "No", "I don't know"] },
  ],
};
