import type { Metadata } from "next";
import { LegalPage } from "@/components/layout/LegalPage";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "Terms governing use of the Daily Tech AI private content automation console.",
};

export default function TermsOfServicePage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Terms of Service"
      description="The rules for using the Daily Tech AI private administration console."
      updatedAt="March 11, 2026"
    >
      <p>
        These Terms of Service (&quot;Terms&quot;) govern access to and use of the
        Daily Tech AI administration console (the &quot;Service&quot;). The Service is a
        private tool used to generate, review, schedule, and publish content to
        a Facebook Page. By accessing the Service, you agree to these Terms.
      </p>

      <h2>1. Authorized use only</h2>
      <p>
        The Service is for use by the authorized administrator only. You must
        not share access credentials or allow unauthorized persons to access the
        dashboard.
      </p>

      <h2>2. Your responsibilities</h2>
      <ul>
        <li>
          You are responsible for reviewing AI-generated content before it is
          published and for ensuring it is accurate, lawful, and appropriate.
        </li>
        <li>
          You must comply with Meta&apos;s terms and policies, including Facebook
          Page and Platform policies, when connecting and publishing.
        </li>
        <li>
          You must not use the Service to publish misleading, infringing,
          harmful, or unlawful content, or to violate any third-party rights.
        </li>
      </ul>

      <h2>3. AI-generated content</h2>
      <p>
        The Service uses AI to generate drafts, captions, and images. AI output
        may be inaccurate, incomplete, or inappropriate. All content should be
        reviewed by a human before publishing. You are solely responsible for
        any content published through the Service.
      </p>

      <h2>4. Third-party services</h2>
      <p>
        The Service depends on third-party providers (including Meta/Facebook,
        TokenRouter for text generation, Cloudflare Workers AI,
        Cloudinary, database and hosting providers). Their availability and
        terms are outside our control, and we are not responsible for outages or
        changes caused by those providers.
      </p>

      <h2>5. Intellectual property</h2>
      <p>
        The Service and its software are owned by Daily Tech AI. You retain
        responsibility for the content you create and publish, subject to the
        rights of any third-party services and materials you use.
      </p>

      <h2>6. Availability and changes</h2>
      <p>
        The Service is provided on an &quot;as is&quot; and &quot;as available&quot; basis. We may
        modify, suspend, or discontinue any part of the Service at any time
        without notice.
      </p>

      <h2>7. Disclaimer and limitation of liability</h2>
      <p>
        To the fullest extent permitted by law, the Service is provided without
        warranties of any kind. We are not liable for any indirect, incidental,
        special, consequential, or punitive damages, or for any loss of data,
        profits, or goodwill arising from your use of the Service.
      </p>

      <h2>8. Termination</h2>
      <p>
        We may suspend or terminate access to the Service at any time. You may
        stop using the Service at any time.
      </p>

      <h2>9. Changes to these Terms</h2>
      <p>
        We may update these Terms from time to time. The &quot;Last updated&quot; date at
        the top of this page reflects the latest revision. Continued use of the
        Service after changes means you accept the updated Terms.
      </p>

      <h2>10. Contact</h2>
      <p>
        For questions about these Terms, contact:{" "}
        <a href="mailto:admin@dailytechai.com">admin@dailytechai.com</a>.
      </p>
    </LegalPage>
  );
}
