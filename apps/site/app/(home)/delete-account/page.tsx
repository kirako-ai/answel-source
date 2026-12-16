import type { Metadata } from "next";
import Link from "next/link";
import { links } from "@/lib/shared";
import { Check, PageHero, Section } from "@/components/site/section";

export const metadata: Metadata = {
  title: "Delete your answel account",
  description:
    "How to delete your answel account and its data, from the web app, the mobile app or by email, and what is kept.",
  alternates: { canonical: "/delete-account" },
};

// Account deletion outside the app, required by Google Play for apps with accounts (#36).
// Mirrors accountDeletion.ts and the privacy policy (A.5, A.6).
const deleted = [
  "Your profile: name, email address and profile picture.",
  "Your sign-in methods and sessions, on every device.",
  "Your devices' notification tokens and your notification settings.",
  "Every workspace you are the only member of, with its conversations, contacts, articles and files. Its subscription is canceled, without refund.",
];

const kept = [
  "In a workspace you share with others, you leave it: the messages and notes you wrote stay with that workspace, which belongs to its owner.",
  "Accounting records of past payments, for 10 years, as French law requires. Invoices are kept by Link, which sells our subscriptions.",
  "Backups, for at most 7 days before they are erased.",
];

export default function DeleteAccountPage() {
  return (
    <>
      <PageHero
        label="Account"
        title="Delete your answel account."
        lead="answel is published by Kirako. You can delete your account and its data at any time, from the app or by email."
      />

      <Section label="01 · In the app" title="From the answel web or mobile app.">
        <p className="max-w-[640px] text-a-muted">
          On the web, at{" "}
          <a href={links.login} className="text-a-accent underline underline-offset-2">
            app.answel.com
          </a>
          :
        </p>
        <ol className="flex max-w-[640px] list-decimal flex-col gap-2 pl-5 text-a-muted">
          <li>Sign in, then open your account menu, top right.</li>
          <li>Choose Edit profile &amp; photo, then Delete account.</li>
          <li>Check what happens to each workspace, type your email address, and confirm.</li>
        </ol>
        <p className="max-w-[640px] text-a-muted">In the mobile app:</p>
        <ol className="flex max-w-[640px] list-decimal flex-col gap-2 pl-5 text-a-muted">
          <li>Open the app and sign in.</li>
          <li>Tap Settings, then Delete Account.</li>
          <li>Check what happens to each workspace, type your email address, and confirm.</li>
        </ol>
        <p className="max-w-[640px] text-sm text-a-muted">
          If you own a workspace that other members use, the app first asks you to make one of them
          the owner, so that their work is not deleted with your account.
        </p>
      </Section>

      <Section label="02 · Without the app" title="By email.">
        <p className="max-w-[640px] text-a-muted">
          Write to{" "}
          <a
            href={`mailto:${links.privacyEmail}?subject=Delete%20my%20answel%20account`}
            className="text-a-accent underline underline-offset-2"
          >
            {links.privacyEmail}
          </a>{" "}
          from the email address of your account, with the subject &quot;Delete my answel
          account&quot;. We confirm the request and delete the account within one month.
        </p>
      </Section>

      <Section label="03 · What happens" title="What is deleted, and what is kept.">
        <div className="grid gap-5 md:grid-cols-2">
          {[
            { title: "Deleted", items: deleted },
            { title: "Kept", items: kept },
          ].map((group) => (
            <article
              key={group.title}
              className="flex flex-col gap-4 rounded-2xl border border-a-line p-6"
            >
              <h3 className="text-xl font-medium tracking-[-0.02em]">{group.title}</h3>
              <ul className="flex flex-col gap-2 text-sm">
                {group.items.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <Check />
                    <span className="text-a-muted">{item}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
        <p className="text-sm text-a-muted">
          Details in our{" "}
          <Link href="/privacy" className="text-a-accent underline underline-offset-2">
            privacy policy
          </Link>
          .
        </p>
      </Section>
    </>
  );
}
