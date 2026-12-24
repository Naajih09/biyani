# Biyani KYB / NDPA compliance checklist (internal, 2026-12-24)

Not legal advice. No CAC or NDPC registration is claimed in product copy
until verified. Get a Nigerian tech/data-protection lawyer to review
Terms/Privacy and this checklist before scaling KYB.

## Done in product
- [x] Explicit, unchecked-by-default KYB consent checkbox, server-required,
      consent time + version (`kyb-consent-2026-12-24-v1`) recorded.
- [x] Data minimisation: never ask BVN; seller may mask unrelated numbers,
      ID name/photo/number must stay readable; only own documents.
- [x] Documents DB-private, admin-only endpoint, no public URLs,
      view/approve/reject/freeze/report/purge audit-logged.
- [x] Auto-delete document images 30 days after FINAL approve/reject.
      Pending / request-clearer-docs not purged. Frozen or open-report
      sellers held until resolved/unfrozen, then 30 days runs.
      Metadata kept: status, dates, reviewer, document kinds, consent,
      reason, audit log.
- [x] Purge runs opportunistically on admin/seller KYB API access,
      `POST /api/admin/verifications/purge-documents` (admin), and
      `npm run purge:kyb` for a scheduler. Still 1 Vercel function.
- [x] Privacy/Terms: purpose, lawful basis, processors, retention,
      rights/contact, breach handling, lawful-request disclosure, no sale.
- [x] Export excludes document images; account deletion cascades documents.

## Naajih / manual next steps
- [ ] CAC: confirm whether Biyani/NaajihBiz is CAC-registered; if not,
      register business name/company before collecting documents at scale.
      Keep certificate + TIN records; update Terms/Privacy with the
      registered operator name/address only once true.
- [ ] NDPC: track data-subject volume. Processing personal data of
      >200 people in 6 months can make Biyani a data controller of major
      importance (sellers + their customers count) — then NDPC
      registration, DPO designation and possibly annual Compliance Audit
      Return apply. Diarise a monthly count; register before crossing.
- [ ] Admin security: strong unique password + 2FA on biznaajih Gmail,
      Biyani admin, Supabase, Vercel, Zoho, Resend, GitHub. Only named
      admins review KYB; revoke promptly.
- [ ] Breach plan (72h): who decides, NDPC notification template,
      affected-user notice, preserve logs, freeze compromised admins,
      rotate secrets. Test once with a tabletop exercise.
- [ ] Processor agreements: keep Supabase/Vercel/Resend/Zoho DPAs/terms
      on file; note data regions and cross-border transfer basis.
- [ ] Lawyer review: KYB consent/retention, Terms/Privacy, report/freeze
      process, lawful police/court request handling (verify request,
      disclose minimum necessary, log it, notify seller unless prohibited).
- [ ] Retention review quarterly: confirm purge audit entries appear;
      move documents from Postgres dataUrls to private object storage
      before large volume; consider deleting metadata after a defined
      fraud/legal period on lawyer advice.
