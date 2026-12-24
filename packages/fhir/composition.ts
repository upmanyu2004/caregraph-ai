import type { OpenEhrAdapter } from "./connectors.ts";
import { observation } from "./index.ts";
// Local template mapping only. No claim of a validated operational template or CDR commit.
export const trainingTemplate: OpenEhrAdapter = {
  async toComposition(resource) {
    const r = observation.parse(resource);
    return {
      templateId: "caregraph_training_measurement.v1",
      composition: {
        "measurement/context/start_time": r.effectiveDateTime,
        "measurement/observation:0/name": r.code.text,
        "measurement/observation:0/loinc": r.code.coding[0].code,
        "measurement/observation:0/value|magnitude": r.valueQuantity.value,
        "measurement/observation:0/value|unit": r.valueQuantity.code,
        "measurement/observation:0/source": r.id,
        "measurement/observation:0/encounter": r.encounter.reference,
        "measurement/subject": r.subject.reference,
      },
    };
  },
};
