// Future PACS integrations must supply an authorized DICOMweb transport per site.
export interface ImagingArchive {
  listSeries(
    studyUid: string,
    site: string,
  ): Promise<{ uid: string; modality: string }[]>;
  retrieveInstance(
    studyUid: string,
    seriesUid: string,
    instanceUid: string,
    site: string,
  ): Promise<Uint8Array>;
}
