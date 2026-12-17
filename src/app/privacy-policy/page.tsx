import { LegalPage, LegalSection } from "@/components/layout/LegalPage";

export default function PrivacyPolicyPage() {
    return (
        <LegalPage
            title="Privacy Policy"
            lastUpdated="Last updated: December 2026"
        >
            <LegalSection title="1. Information We Collect">
                Daily Tech AI is an administrative content automation platform used to
                publish technology articles and visuals to authorized Facebook Pages.
                When an administrator connects a Facebook Page via Meta OAuth, we store
                only the connected Page ID, Page Name, granted permissions, and an
                encrypted Page Access Token.
            </LegalSection>

            <LegalSection title="2. How We Use Information">
                Connected Facebook Page data and tokens are used solely to verify Page
                connection status and publish scheduled technology posts via the Meta
                Graph API on behalf of the Page administrator. We do not sell, rent, or
                share user data with third parties.
            </LegalSection>

            <LegalSection title="3. Data Security & Retention">
                All Page Access Tokens are encrypted at rest using AES-256-GCM and stored
                in MongoDB Atlas. Administrators can disconnect their Facebook Page at
                any time from the dashboard, which immediately removes the stored Page
                record and encrypted token.
            </LegalSection>

            <LegalSection title="4. Data Deletion">
                To request deletion of your data, disconnect the Page in the Daily Tech
                AI dashboard or follow the instructions on our{" "}
                <a
                    href="/data-deletion"
                    className="text-brand underline underline-offset-2 hover:text-ink"
                >
                    User Data Deletion
                </a>{" "}
                page.
            </LegalSection>
        </LegalPage>
    );
}
