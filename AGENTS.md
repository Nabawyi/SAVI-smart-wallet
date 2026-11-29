# Working on SAVI

- Read `PROJECT_SPEC.md`, `PROGRESS.md`, and the relevant source before editing. Treat the approved specification as the product and architecture reference.
- Work on one approved roadmap phase at a time. Share a short plan first. Run relevant checks, update `PROGRESS.md`, and summarize the implementation and limitations before stopping at the phase boundary.
- Keep the smart wallet platform independent of EasyOrders. Use the approved single-repository stack and seek founder approval before adding infrastructure or enabling billing.
- Keep interface copy in both locale dictionaries. Preserve mobile usability, keyboard access, and RTL layout. Use the supplied SAVI assets and approved brand language.
- Clearly label fixtures and incomplete workflows. Keep credentials, real PINs, and personal information out of fixtures, source control, URLs, exports, and logs.
- Enforce authorization and wallet security in the Worker as the relevant phases are approved. Use explicit response field allowlists and atomic operations where the specification requires them.
- Keep Firebase public web settings in `.env.local` and Worker secrets in `.dev.vars`. Test authorization and Firestore changes with the emulator suite and disposable records.
- Run `npm run typecheck`, `npm test`, and `npm run build` for frontend changes. On Windows use `npm.cmd` if PowerShell blocks `npm.ps1`.
