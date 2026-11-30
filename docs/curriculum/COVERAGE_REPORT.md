# Curriculum coverage report

> This report describes structural coverage of curriculum definitions only. It does **not** mean the 288 lessons meet the complete-content requirement. The current content completeness check is [CONTENT_QC_REPORT.md](./CONTENT_QC_REPORT.md); all 288 items are currently marked incomplete there.

## Structural coverage

| Measure | Prepared | Requirement | Result |
|---|---:|---:|---|
| Phases | 7 | 7 | Complete |
| Months | 24 | 24 | Complete |
| Weekly plans | 96 | 96 | Complete |
| Weeks per month | 4 each | 4 each | Complete |
| Learning items | 288 | 3 per week | Complete |
| Theory items | 96 | Every week | Complete |
| Practical items | 96 | Every week | Complete |
| Documentation items | 96 | Every week | Complete |
| Competency mappings | 288 | Every item mapped | Complete |
| Future evidence requirement definitions | 96 | Expected artifacts, not uploaded Evidence | Complete |
| Monthly milestone targets | 24 | No completion status | Complete |

The JSON has been generated with a static Node script and contains no learner IDs, DB IDs, dates of completion, completed statuses, actual labs, Evidence files, Reviews, Study Sessions, or Skill Assessments.

## Phase and month coverage

| Phase | Months | Focus |
|---|---|---|
| 1 | 1–3 | IT & Networking |
| 2 | 4–6 | Cybersecurity |
| 3 | 7–9 | Industrial Systems |
| 4 | 10–12 | OT Cybersecurity |
| 5 | 13–15 | IEC 62443 & Security Engineering |
| 6 | 16–18 | Portfolio & Engineering Practice |
| 7 | 19–24 | Specialization & Job Entry |

Month titles match the requested sequence in the JSON. Each month includes an objective, four knowledge themes, four expected outcomes, deliverables, reference IDs, and a planned milestone target.

## Week 01 self-study readiness

Week 01 (Month 01) now includes:

- Three measurable objectives covering host/guest architecture, isolated VM preparation, and sanitized inventory collection.
- A 153-minute theory sequence with reading, a required architecture diagram, and five self-check questions.
- A 255-minute practical plan with host prerequisites, official Ubuntu Server installation, explicit Hyper-V/VirtualBox setup choices, disconnected networking, read-only inventory commands, expected checks, and a reversible checkpoint test.
- A 102-minute documentation task that requires `workstation-inventory.md` and `lab-safety-sheet.md`, with field-level templates and privacy/redaction criteria.
- Completion checks for resource settings, absence of a guest default route, checkpoint restore, output files, and honest fallback reporting.

Self-study readiness assessment: **Ready with the stated prerequisites.** A learner who cannot safely provision a VM can complete a host-only inventory/diagram fallback, but must mark VM isolation and snapshot checks as deferred. The fallback does not claim equivalent VM evidence.

## Required practical outputs

| Requested output | Curriculum location |
|---|---|
| Host/guest inventory and lab safety sheet | Month 1, week 1 |
| Windows/Linux administration report | Month 1, week 4 |
| Network analysis report | Months 2–3, weeks 4 |
| Firewall and security monitoring lab | Month 5, week 4 |
| Incident report | Month 6, week 4; revisited in month 20 |
| PLC/SCADA and Modbus lab | Months 7–9, weeks 3–4 |
| Purdue/ISA-95 architecture diagram | Month 10, week 2 |
| OT asset inventory | Month 11, week 4 |
| IT/OT DMZ architecture | Month 12, weeks 2 and 4 |
| OT risk assessment | Month 15, week 4 |
| IEC 62443 zones/conduits assessment | Month 14, week 4 |
| Industrial network architecture project | Month 16, week 4 |
| OT network monitoring project | Month 17, week 4 |
| IEC 62443 assessment project | Month 18, week 4 |

## Workload validation

Every week has 153 theory + 255 practical + 102 documentation minutes = 510 minutes (8.5 hours). The distribution is exactly 30% / 50% / 20%, within the requested 8–9 hours/week.

## Competency framework

Every learning item maps to a domain and target level 1–4. The six domains and exact labels are in the JSON. Coverage is designed to progress from Understand in foundational topics toward Analyze/Engineer in later project work. These are curriculum targets only; the file does not state that a learner has achieved any level.

Prepared item-target mappings (not learner levels):

| Domain | Learning-item mappings |
|---|---:|
| Networking & Infrastructure | 20 |
| Cybersecurity Fundamentals | 12 |
| Industrial Control Systems | 16 |
| OT Cybersecurity | 40 |
| Security Engineering & IEC 62443 | 48 |
| Professional Engineering Practice | 152 |

Target-level distribution across all 288 mappings: L1 27, L2 84, L3 90, L4 87.

## Review caveats

- IEC normative requirements are not reproduced. Some standards are paid; access/licensing details are listed in [`REFERENCES.md`](./REFERENCES.md). Catalog pages and public guidance are not substitutes for licensed standards.
- This is an educational plan, not a certification course, formal conformity assessment, or authorization to test operational systems.
- Weekly deliverables are future evidence expectations only. An expected artifact does not prove acceptance criteria are met.
