export const branched = [0, 3, 4];
export const maps: [string, string, [string, string][]][] = [
  [
    "Product mind map",
    "CareGraph AI",
    [
      ["Interoperability", "R4 clinical resources and queued HAPI delivery."],
      ["Clinical workflow", "Registration, consultation and clinician review."],
      [
        "Data platform",
        "Relational operations and append-only clinical revisions.",
      ],
      [
        "Clinical intelligence",
        "Versioned rule simulations and reviewer queues.",
      ],
      [
        "AI engine",
        "Offline evidence selection and clinician-approved drafts.",
      ],
      [
        "Security",
        "Session permissions, site policies and care relationships.",
      ],
      ["Engineering", "Automated checks, Compose and repeatable fixtures."],
      [
        "Pod leadership and delivery",
        "Acceptance checks, risk ownership and release evidence.",
      ],
    ],
  ],
  [
    "Organization",
    "Platform",
    [
      ["Organization", "Delegated hospital membership."],
      ["Hospital", "Tenant boundary for services and departments."],
      ["Department", "Clinical assignment and reporting unit."],
      ["Ward", "General nursing unit or ICU."],
      ["Room", "Physical grouping within one ward."],
      ["Bed", "Individual capacity and state."],
    ],
  ],
  [
    "System context",
    "Care team",
    [
      ["Browser", "Role-specific web workspace."],
      ["CareGraph API", "One origin with audited access."],
      ["PostgreSQL", "Authoritative operational rows and FHIR documents."],
      ["Publisher", "Site-scoped, retryable publication."],
      ["Private HAPI", "Derived R4 repository with no host port."],
    ],
  ],
  [
    "Application",
    "Application",
    [
      ["Web", "React, local Inter font and Recharts."],
      ["Identity", "Server sessions, roles and grant checks."],
      ["Reporting", "Grouped facility and service measures."],
      ["Clinical", "Booking, encounter and document transactions."],
      ["FHIR", "R4 transformations and quantity checks."],
      ["Worker", "Transaction Bundle, acknowledgement and read-back."],
    ],
  ],
  [
    "Database",
    "Hospital key",
    [
      ["Directory", "Composite keys link staff, departments and facilities."],
      ["Registration", "Local patient number and assigned clinician."],
      ["Visits", "The appointment identifies at most one encounter."],
      ["Resource", "Patient, encounter, local resource ID and revision."],
      ["Finance", "Charge and payment amounts use minor units."],
      ["Audit", "Actor, action, site, decision and event time."],
    ],
  ],
  [
    "Interoperability workflow",
    "External hospital",
    [
      ["Connector", "Validated FHIR, ORU, CSV and JSON input."],
      [
        "Validation",
        "Supported observation shapes and units only. Other profiles require validation.",
      ],
      ["Transformation", "Map local fields to R4 resources."],
      [
        "Identity matching",
        "Site-scoped duplicate review and external identity queue.",
      ],
      ["FHIR repository", "Versioned resources and publication queue."],
      ["Clinical applications", "Timeline and authorized record access."],
    ],
  ],
  [
    "Patient journey",
    "Reception",
    [
      ["Registration", "Assigned doctor and department."],
      ["Check-in", "Walk-in or booked appointment."],
      ["Consultation", "Assigned clinician enters structured data."],
      ["Signature", "Human-reviewed SOAP note closes visit."],
      ["Follow-up", "Reserve the next available slot."],
    ],
  ],
  [
    "Appointments",
    "Reservation",
    [
      ["Booked", "Unique active clinician and patient slots."],
      ["Checked in", "Arrival recorded by staff."],
      ["Consultation", "Only one visit per appointment."],
      ["Completed", "Signed note and tariff charge."],
    ],
  ],
  [
    "Admission workflow",
    "Request",
    [
      ["Allocate", "Select ward and reserve a free bed."],
      ["Nursing", "Assign responsibility and record observations."],
      ["Discharge planning", "Review documentation and follow-up."],
      ["Discharge", "Complete summary and release bed to cleaning."],
    ],
  ],
  [
    "Referral workflow",
    "Origin",
    [
      ["Consent", "Select authorized clinical information."],
      ["Referral", "Send minimum necessary context."],
      ["Acceptance", "Assign a receiving specialist."],
      ["Visit", "Schedule and document specialist evaluation."],
      ["Feedback", "Complete referral and report back."],
    ],
  ],
  [
    "Laboratory workflow",
    "Ordered",
    [
      ["Collected", "Identify the sample."],
      ["Processing", "Record analytical work."],
      ["Pending verification", "Technician enters result."],
      ["Verified", "Authorized person verifies the result."],
      ["Published", "Release report to the chart."],
    ],
  ],
  [
    "AI workflow",
    "Patient context",
    [
      ["Authorization", "Enforce hospital and care relationship."],
      ["Evidence", "Select records with stable references."],
      ["Draft", "Generated text must distinguish facts from gaps."],
      ["Checks", "Validate schema and grounding."],
      ["Clinician review", "No autonomous signature or treatment."],
    ],
  ],
  [
    "Security boundaries",
    "Request",
    [
      ["Session", "Check opaque token, account status and expiry."],
      ["Capability", "Match server-side action with role."],
      ["Site", "Select an active grant within the organization."],
      ["Relationship", "Restrict patient context to permitted assignments."],
      ["Audit", "Record decisions and resource references."],
    ],
  ],
  [
    "Deployment",
    "Loopback",
    [
      ["Web and API", "Port 4430 serves one application origin."],
      ["PostgreSQL", "Compose volume on the database service."],
      ["Worker", "Separate login with access to delivery routines."],
      ["HAPI R4", "Isolated internal network with synthetic records."],
    ],
  ],
];
