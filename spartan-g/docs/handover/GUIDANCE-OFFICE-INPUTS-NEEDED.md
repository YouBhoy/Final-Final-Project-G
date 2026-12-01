# Guidance Office and Client Inputs Needed

This checklist is for client handover and release approval. Items marked **TODO — CLIENT APPROVAL REQUIRED** must not be replaced with invented contact details, legal claims, or institutional commitments.

## Privacy policy and Play listing

The login privacy link displays bundled `DEFAULT_PRIVACY_POLICY` copy. After sign-in, `PrivacyConsentGate` loads `platform_settings/privacy_policy`; if that document is absent, it falls back to the bundled version 0 text. The gate fails closed if the policy cannot be checked. The current acknowledgment receipt is stored locally on the device, not in Firestore. See [LoginLegalDocument](../../apps/mobile/src/screens/auth/LoginLegalDocument.tsx), [portal-policy](../../apps/mobile/src/security/portal-policy.ts), and [PrivacyConsentGate](../../apps/mobile/src/security/PrivacyConsentGate.tsx).

Main's rules permit active users to read `platform_settings/privacy_policy` and restrict writes to super-admins. A valid document has exactly `title`, `body`, `version`, `updatedBy`, and `updatedAt`; each approved update increments `version`. See [firestore.rules](../../firebase/firestore.rules). The student resource reader queries only published entries with `isActive == true` and `audience` in `all` or `students`, which main's rules permit; this content does not need to be bundled to work under the current rules. See [resources-reader](../../apps/mobile/src/screens/student/resources-reader.ts) and [ResourcesScreen](../../apps/mobile/src/screens/student/ResourcesScreen.tsx).

- [ ] **TODO — CLIENT APPROVAL REQUIRED:** Supply the final privacy-policy title and exact text, approved by the university's authorized privacy/legal office.
- [ ] **TODO — CLIENT APPROVAL REQUIRED:** Confirm the data controller and institutional authority; purposes; lawful basis and conditions for sensitive personal information; data categories; authorized recipients and access roles; processors, hosting locations and any cross-border transfers; retention, deletion, archive and backup periods; data-subject request and complaint procedures; and breach/privacy inquiry process.
- [ ] **TODO — CLIENT APPROVAL REQUIRED:** Supply the approved version number, issue/effective date, approver, and policy-change/notice process. Confirm whether local-only acknowledgment is sufficient or whether the institution requires a server-side consent receipt before release.
- [ ] **TODO — CLIENT APPROVAL REQUIRED:** Publish the approved policy at a stable, publicly accessible HTTPS URL for the Google Play listing, and confirm the URL remains available without sign-in.
- [ ] **TODO — CLIENT APPROVAL REQUIRED:** Have the authorized super-admin provision the exact approved policy in `platform_settings/privacy_policy` using the rules-required fields. Verify the login copy and post-sign-in policy are consistent before release.

## Guidance services and urgent support information

The current Resources screen contains bundled general educational guides, generic Guidance Office service descriptions, and an external WHO stress-management link. It also reads the published Firestore `resources` library. The mobile app has no dedicated crisis-contacts screen or verified emergency phone number at this time. The page expressly says it is not live counseling or emergency response; do not present generic service copy as a confirmed campus service.

- [ ] **TODO — CLIENT APPROVAL REQUIRED:** Confirm which listed services are actually offered at each campus, their current availability, referral process, languages, and whether students may access them confidentially.
- [ ] **TODO — CLIENT APPROVAL REQUIRED:** Supply verified urgent/crisis support wording and contact details, including provider/service name, phone or URL, operating hours, geographic coverage, language, and what students should do outside operating hours. The Guidance Office must verify every detail and its ongoing owner.
- [ ] **TODO — CLIENT APPROVAL REQUIRED:** Confirm whether local emergency-service information should appear in the app, and provide approved wording and verified details. Do not ship a placeholder as a real hotline.
- [ ] **TODO — CLIENT APPROVAL REQUIRED:** Review the bundled self-care, stress, mental-wellbeing, study, and support-seeking guides and the external WHO link for institutional suitability and approval.
- [ ] **TODO — CLIENT APPROVAL REQUIRED:** Identify who will publish, review, and retire `resources` library entries, and provide approved student-facing entries with accurate titles, descriptions, categories, audience, active status, and safe HTTPS links/files.

## Sign-off

- Guidance Office content owner: **TODO — CLIENT APPROVAL REQUIRED**
- University privacy/data-protection approver: **TODO — CLIENT APPROVAL REQUIRED**
- Client release approver and date: **TODO — CLIENT APPROVAL REQUIRED**
- Play listing privacy-policy URL verified by: **TODO — CLIENT APPROVAL REQUIRED**
