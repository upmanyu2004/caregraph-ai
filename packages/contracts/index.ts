export type Site = {
  id: string;
  name: string;
  city: string;
  specialty: string;
};
export type User = {
  identities?: { id: string; organization: string; role: string }[];
  id: string;
  name: string;
  role: string;
  organization: string;
  permissions: string[];
  sites: Site[];
  departments: { site: string; name: string; id: number }[];
};
export type Unit = Site & {
  department: string;
  dept: number;
  visits: number;
  previous_visits: number;
  patients: number;
  previous_patients: number;
  staff: number;
  doctors: number;
  beds: number;
  occupied: number;
  revenue: number;
  previous_revenue: number;
};
export type Day = {
  day: string;
  visits: number;
  opd: number;
  ipd: number;
  emergency: number;
  patients: number;
  revenue: number;
  discharges: number;
};
export type Report = {
  units: Unit[];
  trend: Day[];
  capacity: Record<string, number>;
  icu: number;
  icuUsed: number;
  wait: number | null;
  stay: number | null;
  turnaround: number | null;
  alerts: number | null;
  outstanding: number;
  claims: Record<string, number>;
  audit: number;
};
export const labels: Record<string, string> = {
  platform: "Platform Super Admin",
  organization: "Organization Admin",
  hospital: "Hospital Administrator",
  director: "Medical Director",
  doctor: "Doctor",
  specialist: "Specialist",
  surgeon: "Surgeon",
  nurse: "Nurse",
  reception: "Receptionist",
  laboratory: "Laboratory Technician",
  radiology: "Radiologist",
  pharmacy: "Pharmacist",
  billing: "Billing Executive",
  insurance: "Insurance Coordinator",
  inventory: "Inventory Manager",
  hr: "HR Manager",
  emergency: "Emergency Staff",
  coordinator: "Care Coordinator",
  engineer: "Integration Engineer",
  auditor: "Security Auditor",
  patient: "Patient",
};
export const siteCodes = ["central", "heart", "community"];
export const csv = (rows: (string | number)[][]) =>
  rows
    .map((row) =>
      row
        .map(
          (x) =>
            '"' +
            String(x)
              .replace(/^[=+@-]/, "'$&")
              .replaceAll('"', '""') +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
