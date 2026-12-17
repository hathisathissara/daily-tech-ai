import { LegalPage } from "@/components/layout/LegalPage";

export default function DataDeletionPage() {
    return (
        <LegalPage title="User Data Deletion Instructions">
            <p>
                Daily Tech AI only stores Facebook Page connection details (Page ID,
                Page Name, permissions, and an encrypted Page Access Token) when an
                administrator connects a Page.
            </p>

            <div className="space-y-4 rounded-xl bg-surface-2/50 p-5 ring-1 ring-line">
                <h2 className="text-sm font-semibold text-ink">
                    How to delete your data
                </h2>
                <ol className="list-inside list-decimal space-y-3 text-[13px] leading-relaxed text-ink-3 marker:font-medium marker:text-brand">
                    <li>
                        Log in to the Daily Tech AI dashboard, open{" "}
                        <strong className="font-medium text-ink-2">
                            Facebook Integration
                        </strong>
                        , and click{" "}
                        <strong className="font-medium text-ink-2">Disconnect</strong>.
                        This immediately deletes your stored Page record and encrypted
                        token from our database.
                    </li>
                    <li>
                        You can also remove the Daily Tech AI app from your Facebook
                        account under{" "}
                        <strong className="font-medium text-ink-2">
                            Facebook Settings &amp; Privacy → Settings → Business
                            Integrations
                        </strong>
                        .
                    </li>
                </ol>
            </div>
        </LegalPage>
    );
}
