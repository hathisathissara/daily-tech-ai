import type { Metadata } from "next";
import { LegalPage, LegalSection } from "@/components/layout/LegalPage";

export const metadata: Metadata = {
  title: "Data Deletion | Daily Tech AI",
  description:
    "Instructions for requesting deletion of Daily Tech AI account and integration data.",
  alternates: {
    canonical: "/data-deletion",
  },
};

export default function DataDeletionPage() {
  return (
    <LegalPage title="Data Deletion" lastUpdated="March 14, 2026">
      <LegalSection title="A clear process for removing account data">
        <p>
          If you want Daily Tech AI data removed, use the process below. We handle
          deletion requests in a way that supports both security and operational
          verification.
        </p>
      </LegalSection>

      <LegalSection title="1. How to request deletion">
        <p>
          Send an email to{" "}
          <a
            href="mailto:admin@dtechai.com?subject=Data%20Deletion%20Request"
            className="font-medium text-ink underline decoration-line underline-offset-4 transition hover:text-brand"
          >
            admin@dtechai.com
          </a>{" "}
          with the subject line <span className="font-medium text-ink">Data Deletion Request</span>.
        </p>
        <p>
          Include the email address associated with your account, the connected
          Facebook Page (if applicable), and enough detail for us to locate the
          relevant records.
        </p>
      </LegalSection>

      <LegalSection title="2. What may be deleted">
        <p>
          Depending on the request, we may delete account records, stored
          integration credentials, scheduled content, publishing logs, and other
          platform data associated with your workspace.
        </p>
        <p>
          Some records may be retained temporarily when required for security,
          fraud prevention, legal compliance, or backup integrity.
        </p>
      </LegalSection>

      <LegalSection title="3. Facebook integration data">
        <p>
          If you connected a Facebook Page, we can remove stored Page access
          tokens and related integration metadata from Daily Tech AI. This does
          not automatically remove content already published to Facebook.
        </p>
      </LegalSection>

      <LegalSection title="4. Verification and timing">
        <p>
          We may request additional verification before completing a deletion
          request to protect the account owner and connected assets. Once
          verified, we aim to process eligible deletion requests within a
          reasonable timeframe.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
