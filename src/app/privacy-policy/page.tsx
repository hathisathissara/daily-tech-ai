import type { Metadata } from "next";
import { LegalPage } from "@/components/layout/LegalPage";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How Daily Tech AI collects, uses, and protects data for its private Facebook Page automation system.",
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Privacy Policy"
      description="How Daily Tech AI handles data for its private content automation console and Facebook Page publishing workflow."
      updatedAt="March 11, 2026"
    >
      <p>
        Daily Tech AI (&quot;we&quot;, &quot;our&quot;, or &quot;us&quot;) operates a
        private content automation console used to generate, review, schedule,
        and publish technology-focused posts to a Facebook Page. This policy
        explains what data we handle, why we handle it, and how we protect it.
      </p>

      <h2>1. What this system does</h2>
      <p>
        Daily Tech AI is an administrator-only tool. It is not a public social
        network, and it does not offer public user accounts. The system uses AI
        services to draft post content and generate images, stores the resulting
        content in a database, and publishes approved posts to a connected
        Facebook Page using the Meta/Facebook Graph API.
      </p>

      <h2>2. Information we process</h2>
      <ul>
        <li>
          <strong>Administrator account data:</strong> an administrator email
          address and a securely hashed password for sign-in.
        </li>
        <li>
          <strong>Facebook connection data:</strong> Facebook Page details and
          access tokens required to publish posts on your behalf. Tokens are
          stored encrypted at rest.
        </li>
        <li>
          <strong>Content and media data:</strong> post titles, topics,
          captions, hashtags, prompts, generated images, image URLs, scheduling
          information, and publish results.
        </li>
        <li>
          <strong>Operational logs:</strong> activity and error logs used to
          troubleshoot generation, scheduling, and publishing.
        </li>
        <li>
          <strong>Technical data:</strong> standard server and hosting logs
          (such as IP address, browser, and timestamps) may be processed by our
          hosting and infrastructure providers.
        </li>
      </ul>

      <h2>3. How we use information</h2>
      <ul>
        <li>Authenticate the administrator and secure the console.</li>
        <li>Generate, store, schedule, and publish Facebook Page content.</li>
        <li>Connect to and manage the authorized Facebook Page.</li>
        <li>Monitor reliability, prevent abuse, and debug failures.</li>
      </ul>

      <h2>4. AI and third-party services</h2>
      <p>
        To provide its features, Daily Tech AI relies on trusted third-party
        services. Data is shared with them only as needed to operate the
        system:
      </p>
      <ul>
        <li>
          <strong>Meta / Facebook (Graph API):</strong> to connect your Page and
          publish posts and images.
        </li>
        <li>
          <strong>TokenRouter:</strong> for AI text generation (captions,
          hashtags, prompts).
        </li>
        <li>
          <strong>Cloudflare Workers AI:</strong> for image generation.
        </li>
        <li>
          <strong>Cloudinary:</strong> for image storage and optimization.
        </li>
        <li>
          <strong>MongoDB Atlas (or your configured database host):</strong> for
          data storage.
        </li>
        <li>
          <strong>Hosting provider (e.g. Vercel):</strong> to host and run the
          application.
        </li>
      </ul>
      <p>
        These providers process data under their own terms and privacy policies.
        We do not sell personal data.
      </p>

      <h2>5. Data storage and security</h2>
      <p>
        We take reasonable technical measures to protect data, including
        encrypted Facebook access tokens at rest, hashed administrator
        passwords, authenticated access to the dashboard, and HTTPS in
        production. No method of transmission or storage is completely secure,
        but we work to keep data protected.
      </p>

      <h2>6. Data retention</h2>
      <p>
        Content, logs, and connection data are kept for as long as needed to
        operate the system and maintain publishing history, unless you delete
        them or request deletion. You can disconnect your Facebook Page from
        the dashboard at any time, which removes the stored Facebook connection
        data from the system.
      </p>

      <h2>7. Your choices and rights</h2>
      <p>
        Because this is a private administrator tool, access to personal data is
        limited. You may request access to, correction of, or deletion of data
        associated with the system by contacting the administrator using the
        details below. You can also request deletion through our{" "}
        <a href="/data-deletion">Data Deletion instructions</a>.
      </p>

      <h2>8. Children&apos;s privacy</h2>
      <p>
        Daily Tech AI is not directed to children and is intended for use by an
        adult administrator managing a Facebook Page.
      </p>

      <h2>9. Changes to this policy</h2>
      <p>
        We may update this policy from time to time. The &quot;Last updated&quot; date
        at the top of this page reflects the latest revision.
      </p>

      <h2>10. Contact</h2>
      <p>
        For privacy questions or requests, contact:{" "}
        <a href="mailto:admin@dailytechai.com">admin@dailytechai.com</a>.
      </p>
    </LegalPage>
  );
}
