import { LegalPage, LegalSection } from "@/components/layout/LegalPage";

export default function TermsOfServicePage() {
    return (
        <LegalPage
            title="Terms of Service"
            lastUpdated="Last updated: December 2026"
        >
            <LegalSection title="1. Acceptance of Terms">
                By accessing or using Daily Tech AI, you agree to comply with these Terms
                of Service, applicable laws, and Meta Platform Terms when connecting and
                publishing to a Facebook Page.
            </LegalSection>

            <LegalSection title="2. Authorized Use">
                This platform is restricted to authorized Page administrators for
                generating and publishing original technology content. Users are
                responsible for reviewing automation settings and ensuring compliance
                with Meta Community Standards.
            </LegalSection>

            <LegalSection title="3. Third-Party Services">
                Daily Tech AI integrates with Google Gemini, Cloudflare Workers AI,
                Cloudinary, and the Meta Graph API. Service availability is subject to
                the respective providers&apos; terms and quotas.
            </LegalSection>
        </LegalPage>
    );
}
