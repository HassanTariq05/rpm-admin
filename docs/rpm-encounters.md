# RPM encounters

Open **Encounter** from the patient’s Actions menu. The encounter page lists saved notes and supports opening a note directly with the `noteId` query parameter. The frontend uses patient read access for viewing and patient update access for creating and changing notes. It also checks organization scope. Browsing source readings and generating their summary use the existing Interactive Report access.

## API coverage

The frontend uses the supplied EMR OpenAPI contract for patient note lists, aggregate note retrieval, draft creation and deletion, SOAP section saves, reading attachments, ICD-10 search, timer summary, completion, electronic signature, and amendments. Unsigned drafts can be deleted from the encounter list after confirmation. Print Note generates a paginated PDF with patient and encounter details, SOAP sections, available attached readings, and signature status. The signing request follows an explicit confirmation and the signed note stays read-only until the amendment API succeeds.

The aggregate schema leaves the nested record shapes open. The UI reads recognized reading, time, diagnosis, follow-up, treatment-plan, and signature fields when present. The ICD-10 proxy is described as forwarding the existing patient-service catalog response, which the UI expects to include `codes` and `total`.

## Signed encounter emails

Use **After Visit Summary** or **Physician summary** in the signed note header, then select **Generate draft with AI**. Use **Preview email** and **Edit email** to review the draft, verify the recipient, and select **Send email**. The AVS starts with the subject **Visit summary from RPM** and the patient’s email when available. The physician letter uses **RPM Summary for PatientName - MRN** as its default subject. Both drafts include the patient name, MRN, encounter date, and the note provider’s sign-off when the provider name is available. Resend receives the formatted email and a plain-text version. Sending leaves the signed note intact.

Each composer loads its saved draft from the EMR by patient, clinical note, and summary type. Select **Save draft** at any point, then **Update draft** after edits. A valid recipient, subject, and body are required for sending. **Send email** submits the saved version to Resend. Once Resend accepts it, the server marks the record `EMAIL_SENT`. The composer shows **Email Sent** in the header and displays the saved message as read-only.

Set the server-only `OPENAI_API_KEY` and `RESEND_API_KEY` in `.env.local` for development or in the hosting environment. Restart Vite after changing local settings. The sender defaults to `RPM <onboarding@resend.dev>` for testing. Set `RPM_EMAIL_FROM` to a sender on your verified domain when you need delivery to other inboxes. Use synthetic notes for test delivery. The AI request includes saved SOAP text with known identifiers removed, and Resend receives the final edited message and recipient. Free text can still contain sensitive information. [Resend test recipients](https://resend.com/changelog/sending-test-emails)

## Backend integration gaps

- Diagnosis, treatment-plan, and follow-up create endpoints lack request schemas. Diagnosis updates and deletes, treatment-plan updates, and follow-up updates are absent. Editable diagnoses, treatment, and follow-up data are saved as readable text in the Assessment and Plan SOAP sections. Existing structured records are displayed when their fields are available.
- Timer pause, resume, stop, and manual entry are absent from the contract. Encounter drafts use a browser-tab stopwatch that supports stop and reset. Providers can add measured time or validated manual minutes to the Plan and save it with the note. Existing backend timer entries remain visible and signing closes open backend timers. Plan time entries do not affect EMR time totals or billing.
- The readings API documents attaching existing integer reading IDs and omits a detach endpoint. Saved attachments are read-only.
- No encounter AI endpoints are documented. Objective uses the existing readings summary. Assessment and Plan send only normalized attached readings and selected ICD-10 codes to the app’s AI endpoint. Assessment appends a separate assessment and suggested treatment plan. Plan appends short bullets to its four editable narrative fields and keeps the manually entered follow-up date and interval. Providers review both fields against the attached readings before saving. [FDA guidance on clinician review](https://www.fda.gov/medical-devices/digital-health-center-excellence/step-6-software-function-intended-provide-clinical-decision-support).
- Dictation uses browser on-device speech recognition when available and appends finalized speech directly to the connected narrative or follow-up field. Other browsers require a real speech-to-text integration. The page never falls back to cloud or simulated dictation.
- The application relies on the authenticated EMR service for organization enforcement and transition validation. The signing, amendments, nested response fields, and timer state should be confirmed against a nonproduction deployment with the updated service.
